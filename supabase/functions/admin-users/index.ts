import { createClient } from 'jsr:@supabase/supabase-js@2';

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const ROLES = ['admin', 'supervisor', 'member', 'viewer'];
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  if (req.method !== 'POST') return json({ error: 'Método no permitido' }, 405);

  const url = Deno.env.get('SUPABASE_URL')!;
  const anon = Deno.env.get('SUPABASE_ANON_KEY')!;
  const service = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
  const auth = req.headers.get('Authorization') || '';

  // 1) quién llama
  const caller = createClient(url, anon, { global: { headers: { Authorization: auth } } });
  const { data: u, error: uerr } = await caller.auth.getUser();
  if (uerr || !u?.user) return json({ error: 'Sesión no válida' }, 401);

  // 2) solo administradores de cuenta
  const admin = createClient(url, service, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data: me } = await admin.from('profiles').select('account_role').eq('id', u.user.id).maybeSingle();
  if (me?.account_role !== 'admin') return json({ error: 'Solo un administrador puede gestionar usuarios' }, 403);

  // 3) validar datos
  let b: Record<string, unknown>;
  try { b = await req.json(); } catch { return json({ error: 'Datos no válidos' }, 400); }
  const mode = String(b.mode || 'invite');
  if (!['invite', 'password', 'delete'].includes(mode)) return json({ error: 'Modo no válido' }, 400);

  // ---- eliminar usuario ----
  if (mode === 'delete') {
    const target = String(b.user_id || '');
    if (!UUID.test(target)) return json({ error: 'Usuario no válido' }, 400);
    if (target === u.user.id) return json({ error: 'No puedes eliminar tu propia cuenta' }, 400);
    const { data: t } = await admin.from('profiles').select('id,email,account_role').eq('id', target).maybeSingle();
    if (!t) return json({ error: 'Ese usuario no existe' }, 404);
    if (t.account_role === 'admin') {
      const { count } = await admin.from('profiles').select('id', { count: 'exact', head: true }).eq('account_role', 'admin');
      if ((count ?? 0) <= 1) return json({ error: 'No se puede eliminar al único administrador' }, 400);
    }
    const { data: moved, error: perr } = await admin.rpc('prepare_user_delete', { uid: target, new_owner: u.user.id });
    if (perr) return json({ error: 'No se pudo traspasar sus datos: ' + perr.message }, 500);
    const { error: derr } = await admin.auth.admin.deleteUser(target);
    if (derr) return json({ error: derr.message }, 500);
    return json({ ok: true, deleted: t.email, moved });
  }

  const email = String(b.email || '').trim().toLowerCase();
  const fullName = String(b.full_name || '').trim().slice(0, 120);
  const role = String(b.role || 'member');
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return json({ error: 'Correo no válido' }, 400);
  if (!ROLES.includes(role)) return json({ error: 'Rol no válido' }, 400);

  let newId: string | undefined;
  if (mode === 'invite') {
    const redirectTo = typeof b.redirect_to === 'string' && /^https:\/\//.test(b.redirect_to) ? b.redirect_to : undefined;
    const { data, error } = await admin.auth.admin.inviteUserByEmail(email, { data: { full_name: fullName }, redirectTo });
    if (error) return json({ error: error.message }, 400);
    newId = data.user?.id;
  } else {
    const password = String(b.password || '');
    if (password.length < 10) return json({ error: 'La contraseña temporal debe tener al menos 10 caracteres' }, 400);
    const { data, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true, user_metadata: { full_name: fullName } });
    if (error) return json({ error: error.message }, 400);
    newId = data.user?.id;
  }
  if (!newId) return json({ error: 'No se pudo crear el usuario' }, 500);

  // 4) perfil con su rol (el trigger de alta ya creó la fila)
  const patch: Record<string, unknown> = { account_role: role };
  if (fullName) patch.full_name = fullName;
  let saved = false;
  for (let i = 0; i < 5 && !saved; i++) {
    const { data } = await admin.from('profiles').update(patch).eq('id', newId).select('id');
    saved = !!data?.length;
    if (!saved) await new Promise((r) => setTimeout(r, 300));
  }
  return json({ ok: true, id: newId, mode, role, profile_saved: saved });
});
