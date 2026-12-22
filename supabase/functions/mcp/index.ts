import { createClient } from 'npm:@supabase/supabase-js@2';

const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
  auth: { persistSession: false },
});

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, content-type, mcp-protocol-version, mcp-session-id, x-client-info, apikey',
  'Access-Control-Allow-Methods': 'POST, GET, DELETE, OPTIONS',
};

const str = (d: string) => ({ type: 'string', description: d });
const FIELDS = {
  estado: str('Sin empezar | En curso | Bloqueado | Listo'),
  prioridad: str('Crítica | Alta | Media | Baja'),
  tipo: str('Texto libre de la columna Tipo'),
  asignado: str('Nombre o correo de un miembro del tablero. Le llega un correo.'),
  inicio: str('Fecha de inicio AAAA-MM-DD'),
  fecha_limite: str('Fecha límite AAAA-MM-DD'),
  notas: str('Notas'),
  monto: { type: 'number', description: 'Presupuesto / número' },
};

const TOOLS = [
  { name: 'listar_tableros', description: 'Lista los tableros de Flowboard a los que tiene acceso el usuario.', inputSchema: { type: 'object', properties: {} } },
  { name: 'ver_tablero', description: 'Devuelve un tablero completo: miembros, grupos, elementos y subelementos con su estado, prioridad, responsable y fechas.', inputSchema: { type: 'object', properties: { board_id: str('ID del tablero') }, required: ['board_id'] } },
  { name: 'buscar_elementos', description: 'Busca elementos por texto en todos los tableros del usuario.', inputSchema: { type: 'object', properties: { texto: str('Texto a buscar en el nombre') }, required: ['texto'] } },
  { name: 'crear_elemento', description: 'Crea un elemento (o un subelemento si se da elemento_padre_id). Si se asigna a alguien, le llega un correo.', inputSchema: { type: 'object', properties: { board_id: str('ID del tablero'), nombre: str('Nombre del elemento'), grupo: str('Nombre o ID del grupo (opcional)'), elemento_padre_id: str('ID del elemento padre para crear un subelemento'), ...FIELDS }, required: ['board_id', 'nombre'] } },
  { name: 'actualizar_elemento', description: 'Cambia campos de un elemento: nombre, estado, prioridad, tipo, asignado (null para quitar), fechas, notas, monto. Asignar o cambiar el estado avisa por correo.', inputSchema: { type: 'object', properties: { item_id: str('ID del elemento'), nombre: str('Nuevo nombre'), ...FIELDS }, required: ['item_id'] } },
  { name: 'comentar', description: 'Agrega una actualización (comentario) a un elemento. Escribe @Nombre Apellido para etiquetar a un miembro; le llega un correo.', inputSchema: { type: 'object', properties: { item_id: str('ID del elemento'), texto: str('Texto del comentario') }, required: ['item_id', 'texto'] } },
  { name: 'crear_grupo', description: 'Crea un grupo nuevo en un tablero.', inputSchema: { type: 'object', properties: { board_id: str('ID del tablero'), nombre: str('Nombre del grupo') }, required: ['board_id', 'nombre'] } },
];

function fieldsOf(a: Record<string, unknown>) {
  const map: Record<string, string> = { estado: 'status', prioridad: 'priority', tipo: 'tipo', asignado: 'assignee', inicio: 'start_date', fecha_limite: 'due_date', notas: 'notes', monto: 'amount', nombre: 'name' };
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(map)) if (k in a) out[v] = a[k] === null ? null : String(a[k]);
  return out;
}

async function rpc(fn: string, args: Record<string, unknown>) {
  const { data, error } = await db.rpc(fn, args);
  if (error) throw new Error(error.message);
  return data;
}

async function callTool(user: string, name: string, a: Record<string, unknown>) {
  switch (name) {
    case 'listar_tableros': return rpc('mcp_list_boards', { p_user: user });
    case 'ver_tablero': return rpc('mcp_get_board', { p_user: user, p_board: a.board_id });
    case 'buscar_elementos': return rpc('mcp_search_items', { p_user: user, p_q: a.texto });
    case 'crear_elemento': {
      const f = fieldsOf(a); delete f.name;
      return rpc('mcp_create_item', { p_user: user, p_board: a.board_id, p_group: a.grupo ?? null, p_name: a.nombre, p_parent: a.elemento_padre_id ?? null, p_fields: f });
    }
    case 'actualizar_elemento': return rpc('mcp_update_item', { p_user: user, p_item: a.item_id, p_fields: fieldsOf(a) });
    case 'comentar': return rpc('mcp_add_comment', { p_user: user, p_item: a.item_id, p_body: a.texto });
    case 'crear_grupo': return rpc('mcp_create_group', { p_user: user, p_board: a.board_id, p_name: a.nombre });
    default: throw new Error('Herramienta desconocida: ' + name);
  }
}

async function sha256(s: string) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });

async function handle(msg: any, user: string) {
  const { id, method, params } = msg;
  if (id === undefined) return null; // notificación
  try {
    if (method === 'initialize') {
      return { jsonrpc: '2.0', id, result: {
        protocolVersion: params?.protocolVersion ?? '2025-03-26',
        capabilities: { tools: {} },
        serverInfo: { name: 'flowboard', version: '1.0.0' },
        instructions: 'Flowboard: tableros de tareas. Usa listar_tableros y ver_tablero antes de modificar. Asignar a alguien o etiquetarlo con @ le envía un correo.',
      } };
    }
    if (method === 'ping') return { jsonrpc: '2.0', id, result: {} };
    if (method === 'tools/list') return { jsonrpc: '2.0', id, result: { tools: TOOLS } };
    if (method === 'tools/call') {
      try {
        const data = await callTool(user, params.name, params.arguments ?? {});
        return { jsonrpc: '2.0', id, result: { content: [{ type: 'text', text: JSON.stringify(data, null, 2) }] } };
      } catch (e) {
        return { jsonrpc: '2.0', id, result: { isError: true, content: [{ type: 'text', text: String((e as Error).message) }] } };
      }
    }
    return { jsonrpc: '2.0', id, error: { code: -32601, message: 'Método no soportado: ' + method } };
  } catch (e) {
    return { jsonrpc: '2.0', id, error: { code: -32603, message: String((e as Error).message) } };
  }
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { headers: CORS });
  const url = new URL(req.url);
  const bearer = (req.headers.get('authorization') ?? '').replace(/^Bearer\s+/i, '').trim();
  const token = url.searchParams.get('key') || bearer;
  if (!token || !token.startsWith('fb_')) return json({ error: 'Falta el token de Flowboard (fb_...)' }, 401);
  const { data: user } = await db.rpc('mcp_user_from_token', { p_hash: await sha256(token) });
  if (!user) return json({ error: 'Token inválido o revocado' }, 401);

  if (req.method === 'GET' || req.method === 'DELETE') return new Response(null, { status: 405, headers: CORS });
  if (req.method !== 'POST') return new Response(null, { status: 405, headers: CORS });

  let body: any;
  try { body = await req.json(); } catch { return json({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'JSON inválido' } }, 400); }

  if (Array.isArray(body)) {
    const out = (await Promise.all(body.map((m) => handle(m, user)))).filter(Boolean);
    return out.length ? json(out) : new Response(null, { status: 202, headers: CORS });
  }
  const res = await handle(body, user);
  return res ? json(res) : new Response(null, { status: 202, headers: CORS });
});
