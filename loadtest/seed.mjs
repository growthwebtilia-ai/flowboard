// Crea N usuarios de prueba, un tablero con 100 elementos y los agrega como miembros.
// SOLO contra un proyecto de PRUEBA. Nunca contra producción.
// Uso: SUPABASE_URL=... SERVICE_KEY=... TEST_PASSWORD=... N=150 node seed.mjs
import { createClient } from '@supabase/supabase-js';

const { SUPABASE_URL, SERVICE_KEY, TEST_PASSWORD, N = '150', CONFIRM_TEST_PROJECT } = process.env;
if (!SUPABASE_URL || !SERVICE_KEY || !TEST_PASSWORD) throw new Error('Faltan SUPABASE_URL, SERVICE_KEY o TEST_PASSWORD');
if (CONFIRM_TEST_PROJECT !== 'si') throw new Error('Define CONFIRM_TEST_PROJECT=si para confirmar que NO es producción');

const sb = createClient(SUPABASE_URL, SERVICE_KEY, { auth: { persistSession: false } });
const n = parseInt(N, 10);
const ids = [];
for (let i = 1; i <= n; i++) {
  const email = `carga${String(i).padStart(3, '0')}@prueba.invalid`;
  const { data, error } = await sb.auth.admin.createUser({ email, password: TEST_PASSWORD, email_confirm: true, user_metadata: { full_name: `Carga ${i}` } });
  if (error && !/already/i.test(error.message)) { console.error(email, error.message); continue; }
  if (data?.user) ids.push(data.user.id);
}
console.log('usuarios creados:', ids.length);

const { data: board, error: be } = await sb.from('boards').insert({ name: 'Tablero de carga', owner_id: ids[0] }).select().single();
if (be) throw be;
const { data: grp } = await sb.from('groups').insert({ board_id: board.id, name: 'Carga', position: 1 }).select().single();
const rows = Array.from({ length: 100 }, (_, i) => ({ board_id: board.id, group_id: grp.id, name: `Tarea de carga ${i + 1}`, status: 'Sin empezar', position: i + 1, created_by: ids[0] }));
await sb.from('items').insert(rows);
await sb.from('board_members').upsert(ids.slice(1).map((u) => ({ board_id: board.id, user_id: u, role: 'editor' })));
console.log('tablero:', board.id);
