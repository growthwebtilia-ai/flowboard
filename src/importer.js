import { supabase } from './supabase.js';
import { GROUP_COLORS } from './constants.js';

const norm = (s) => String(s ?? '').trim().toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
const clean = (v) => (v == null ? '' : String(v).trim());

function mapStatus(v) {
  const t = norm(v);
  if (!t) return 'pendiente';
  if (/(done|listo|hecho|complet|termin|^ok)/.test(t)) return 'hecho';
  if (/(stuck|bloque|atasc)/.test(t)) return 'bloqueado';
  if (/(working|curso|proceso|progres)/.test(t)) return 'en_proceso';
  return 'pendiente';
}
function mapPriority(v) {
  const t = norm(v);
  if (/(crit|urgent)/.test(t)) return 'critica';
  if (/(high|alta)/.test(t)) return 'alta';
  if (/(low|baja)/.test(t)) return 'baja';
  return 'media';
}
function dates(v) {
  const m = clean(v).match(/\d{4}-\d{2}-\d{2}/g) || [];
  return { start: m.length > 1 ? m[0] : null, due: m.length ? m[m.length - 1] : null };
}
function kindOf(h) {
  const t = norm(h);
  if (/^(name|nombre|elemento|item|tarea)$/.test(t)) return 'name';
  if (/^(subitems?|subelementos?)$/.test(t)) return 'skip';
  if (/(person|persona|owner|responsable|assign|asignad)/.test(t)) return 'person';
  if (/^(status|estado)$/.test(t)) return 'status';
  if (/(priorid|priority)/.test(t)) return 'priority';
  if (/^(tipo|type)$/.test(t)) return 'tipo';
  if (/(timeline|cronograma|fecha|date|due|venc)/.test(t)) return 'date';
  if (/(notas|notes|text|descrip)/.test(t)) return 'notes';
  if (/(numer|presupuesto|amount|monto|budget)/.test(t)) return 'amount';
  if (/^(group|grupo)$/.test(t)) return 'group';
  return 'extra';
}

function toItem(row, cols) {
  const it = { name: '', status: 'pendiente', priority: 'media', tipo: null, start_date: null, due_date: null, notes: null, amount: null, extra: {}, person: '' };
  cols.forEach((c, i) => {
    const v = clean(row[i]);
    if (!v || !c) return;
    switch (c.kind) {
      case 'name': it.name = v; break;
      case 'person': it.person = v; break;
      case 'status': it.status = mapStatus(v); it.statusRaw = v; break;
      case 'priority': it.priority = mapPriority(v); it.priorityRaw = v; break;
      case 'tipo': it.tipo = v; break;
      case 'date': { const d = dates(v); it.start_date = d.start; it.due_date = d.due; break; }
      case 'notes': it.notes = v; break;
      case 'amount': { const n = Number(v.replace(/[^\d.,-]/g, '').replace(',', '.')); it.amount = Number.isNaN(n) ? null : n; break; }
      case 'group': it.group = v; break;
      case 'extra': it.extra[c.label] = v; break;
      default: break;
    }
  });
  return it;
}

// Convierte las filas de una hoja (export de monday o CSV plano) en { groups: [{name, items:[{..., subs:[]}]}] }
export function parseRows(rows, fallbackName) {
  const R = rows.map((r) => (r || []).map((c) => (c == null ? '' : c)));
  let boardName = fallbackName;
  let i = 0;
  const filled = (r) => r.filter((c) => clean(c) !== '').length;
  if (R[0] && filled(R[0]) === 1 && R[1] && filled(R[1]) <= 1 && norm(R[0][0]) !== 'name') {
    boardName = clean(R[0].find((c) => clean(c) !== '')) || fallbackName;
    i = 1;
  }
  const groups = [];
  let cur = null;
  let cols = null;
  let subCols = null;
  let lastItem = null;
  let pendingGroup = null;
  const ensureGroup = (name) => {
    cur = groups.find((g) => g.name === name);
    if (!cur) { cur = { name, items: [] }; groups.push(cur); }
  };
  for (; i < R.length; i++) {
    const r = R[i];
    const n = filled(r);
    if (n === 0) continue;
    const first = norm(r[0]);
    const nextIsHeader = R[i + 1] && norm(R[i + 1][0]) === 'name';
    if (n === 1 && nextIsHeader) { pendingGroup = clean(r.find((c) => clean(c) !== '')); continue; }
    if (first === 'name' || first === 'nombre' || first === 'elemento') {
      cols = r.map((h) => (clean(h) ? { kind: kindOf(h), label: clean(h) } : null));
      ensureGroup(pendingGroup || 'Grupo');
      lastItem = null;
      continue;
    }
    if (first === 'subitems' || first === 'subelementos') {
      subCols = r.map((h) => (clean(h) ? { kind: kindOf(h), label: clean(h) } : null));
      continue;
    }
    if (!cols) {
      // CSV plano sin encabezado reconocido: primera fila = encabezados
      cols = r.map((h) => (clean(h) ? { kind: kindOf(h), label: clean(h) } : null));
      if (!cols.some((c) => c?.kind === 'name')) cols[0] = { kind: 'name', label: 'Name' };
      ensureGroup(pendingGroup || 'Grupo');
      continue;
    }
    if (clean(r[0]) === '' && subCols && lastItem) {
      const sub = toItem(r, subCols);
      if (sub.name) lastItem.subs.push(sub);
      continue;
    }
    const it = toItem(r, cols);
    if (!it.name) continue;
    it.subs = [];
    if (it.group) ensureGroup(it.group);
    cur.items.push(it);
    lastItem = it;
  }
  return { name: boardName, groups: groups.filter((g) => g.items.length) };
}

export async function readFiles(files) {
  const XLSX = await import('xlsx');
  const out = [];
  for (const f of files) {
    const base = f.name.replace(/\.[^.]+$/, '');
    const buf = await f.arrayBuffer();
    const wb = XLSX.read(buf, { type: 'array', cellDates: false, raw: false });
    for (const sn of wb.SheetNames) {
      const rows = XLSX.utils.sheet_to_json(wb.Sheets[sn], { header: 1, raw: false, defval: '' });
      const b = parseRows(rows, wb.SheetNames.length > 1 ? sn : base);
      if (b.groups.length) out.push(b);
    }
  }
  return out;
}

export function countOf(b) {
  const items = b.groups.reduce((s, g) => s + g.items.length, 0);
  const subs = b.groups.reduce((s, g) => s + g.items.reduce((x, i) => x + i.subs.length, 0), 0);
  return { groups: b.groups.length, items, subs };
}

const splitTipo = (v) => String(v || '').split(',').map((x) => x.trim()).filter(Boolean);
const TIPO_COLORS = ['#579bfc', '#a25ddc', '#00c875', '#fdab3d', '#ff158a', '#66ccff', '#cab641', '#df2f4a'];

const PALETTE = ['#579bfc', '#a25ddc', '#00c875', '#fdab3d', '#ff158a', '#66ccff', '#cab641', '#df2f4a', '#037f4c', '#797e93'];
const KNOWN_DEFAULT = { status: /pending|todo|to do|not started|sin empezar|por hacer/, priority: /medium|medio|normal/ };

// Conserva las etiquetas propias de monday: si no existen en el tablero, las crea con el texto original
async function resolveLabels(boardId, field, raws, fallback) {
  const { data: col } = await supabase.from('board_columns').select('id,settings').eq('board_id', boardId).eq('field', field).maybeSingle();
  if (!col) return {};
  const labels = [...(col.settings?.labels || [])];
  const map = {};
  let added = false;
  const base = fallback('');
  for (const raw of [...new Set(raws.filter(Boolean))]) {
    const nr = norm(raw);
    let hit = labels.find((l) => norm(l.label) === nr);
    if (!hit) {
      const m = fallback(raw);
      if ((m !== base || KNOWN_DEFAULT[field]?.test(nr))) hit = labels.find((l) => l.id === m);
    }
    if (!hit) {
      hit = { id: 'c' + Math.random().toString(36).slice(2, 7), label: raw, color: PALETTE[labels.length % PALETTE.length] };
      labels.push(hit);
      added = true;
    }
    map[raw] = hit.id;
  }
  if (added) await supabase.from('board_columns').update({ settings: { ...(col.settings || {}), labels } }).eq('id', col.id);
  return map;
}

const NUM = /^-?[\d.,\s]+$/;
function inferColumn(vals) {
  const strip = (v) => String(v).replace(/[^\d.,\s-]/g, '').trim();
  if (vals.every((v) => NUM.test(strip(v)) && strip(v) !== '' && !Number.isNaN(Number(strip(v).replace(/\s/g, '').replace(',', '.'))))) return 'numbers';
  if (vals.every((v) => /\d{4}-\d{2}-\d{2}/.test(v))) return 'date';
  const tokens = [...new Set(vals.flatMap((v) => String(v).split(',').map((x) => x.trim()).filter(Boolean)))];
  const distinct = [...new Set(vals)];
  if (vals.some((v) => String(v).includes(',')) && tokens.length <= 20 && tokens.every((t) => t.length <= 30)) return 'dropdown';
  if (distinct.length <= 8 && distinct.every((v) => String(v).length <= 24) && vals.length >= distinct.length * 1.5) return 'status';
  return 'text';
}
const WIDTH = { numbers: 120, date: 130, dropdown: 180, status: 140, text: 160 };

// Las columnas "raras" de monday pasan a ser columnas reales del tablero (número, fecha, estado, menú o texto)
async function createExtraColumns(boardId, all) {
  const keys = [];
  all.forEach((it) => Object.keys(it.extra || {}).forEach((k) => { if (k !== 'Persona' && !keys.includes(k)) keys.push(k); }));
  if (!keys.length) return {};
  const { data: ex } = await supabase.from('board_columns').select('position,title').eq('board_id', boardId);
  let pos = Math.max(0, ...(ex || []).map((c) => c.position)) + 1;
  const taken = new Set((ex || []).map((c) => norm(c.title)));
  const out = {};
  for (const k of keys) {
    if (taken.has(norm(k))) continue;
    const vals = all.map((it) => it.extra[k]).filter((v) => v != null && v !== '').map(String);
    if (!vals.length) continue;
    const type = inferColumn(vals);
    let settings = {};
    let conv = (v) => String(v);
    if (type === 'numbers') conv = (v) => { const n = Number(String(v).replace(/[^\d.,-]/g, '').replace(',', '.')); return Number.isNaN(n) ? undefined : n; };
    else if (type === 'date') conv = (v) => (String(v).match(/\d{4}-\d{2}-\d{2}/) || [])[0];
    else if (type === 'dropdown' || type === 'status') {
      const names = type === 'dropdown'
        ? [...new Set(vals.flatMap((v) => v.split(',').map((x) => x.trim()).filter(Boolean)))]
        : [...new Set(vals)];
      const ids = {};
      const labels = names.map((n, i) => { ids[n] = 'c' + i.toString(36) + Math.random().toString(36).slice(2, 5); return { id: ids[n], label: n, color: PALETTE[i % PALETTE.length] }; });
      settings = { labels };
      conv = type === 'dropdown'
        ? (v) => String(v).split(',').map((x) => ids[x.trim()]).filter(Boolean)
        : (v) => ids[String(v)];
    }
    const { data: col, error } = await supabase.from('board_columns')
      .insert({ board_id: boardId, title: k, type, settings, position: pos++, width: WIDTH[type] || 160 }).select('id').single();
    if (error) continue;
    out[k] = { col: col.id, conv };
  }
  return out;
}

function rowFor(it, board_id, group_id, position, parent_id, members, tipo, ctx) {
  const p = it.person && members.find((m) => norm(m.full_name) === norm(it.person) || norm(m.email) === norm(it.person));
  const extra = {};
  Object.entries(it.extra || {}).forEach(([k, v]) => { if (!ctx.extra[k]) extra[k] = v; });
  if (it.person && !p) extra.Persona = it.person;
  const values = {};
  if (tipo && it.tipo) values[tipo.col] = splitTipo(it.tipo).map((t) => tipo.ids[t]).filter(Boolean);
  Object.entries(ctx.extra).forEach(([k, c]) => {
    const v = it.extra?.[k];
    if (v == null || v === '') return;
    const cv = c.conv(v);
    if (cv !== undefined && !(Array.isArray(cv) && !cv.length)) values[c.col] = cv;
  });
  return {
    board_id, group_id, position, parent_id,
    name: it.name, status: ctx.maps.status[it.statusRaw] || it.status, priority: ctx.maps.priority[it.priorityRaw] || it.priority, tipo: it.tipo,
    start_date: it.start_date, due_date: it.due_date, notes: it.notes, amount: it.amount,
    assignee_id: p ? p.id : null, extra,
    ...(Object.keys(values).length ? { values } : {}),
  };
}

export async function importBoard(b, members, onStep) {
  const { data: board, error } = await supabase.from('boards').insert({ name: b.name }).select().single();
  if (error) throw error;
  const { data: gs, error: ge } = await supabase.from('groups')
    .insert(b.groups.map((g, i) => ({ board_id: board.id, name: g.name, color: GROUP_COLORS[i % GROUP_COLORS.length], position: i + 1 })))
    .select();
  if (ge) throw ge;
  const byName = new Map(gs.map((g) => [g.name, g.id]));
  // columna "Tipo" (menú desplegable): crear etiquetas con los valores encontrados
  let tipo = null;
  const names = [];
  b.groups.forEach((g) => g.items.forEach((it) => { splitTipo(it.tipo).forEach((t) => names.push(t)); it.subs.forEach((x) => splitTipo(x.tipo).forEach((t) => names.push(t))); }));
  const uniq = [...new Set(names)];
  if (uniq.length) {
    const { data: tc } = await supabase.from('board_columns').select('id').eq('board_id', board.id).eq('title', 'Tipo').is('field', null).maybeSingle();
    if (tc) {
      const ids = {};
      const labels = uniq.map((t, i) => { ids[t] = 't' + i.toString(36) + Math.random().toString(36).slice(2, 5); return { id: ids[t], label: t, color: TIPO_COLORS[i % TIPO_COLORS.length] }; });
      await supabase.from('board_columns').update({ settings: { labels } }).eq('id', tc.id);
      tipo = { col: tc.id, ids };
    }
  }
  const all = [];
  b.groups.forEach((g) => g.items.forEach((it) => { all.push(it); it.subs.forEach((x) => all.push(x)); }));
  const ctx = {
    maps: {
      status: await resolveLabels(board.id, 'status', all.map((i) => i.statusRaw), mapStatus),
      priority: await resolveLabels(board.id, 'priority', all.map((i) => i.priorityRaw), mapPriority),
    },
    extra: await createExtraColumns(board.id, all),
  };
  const tops = [];
  b.groups.forEach((g) => g.items.forEach((it, idx) => tops.push({ it, gid: byName.get(g.name), idx })));
  for (let s = 0; s < tops.length; s += 100) {
    const chunk = tops.slice(s, s + 100);
    const { data, error: ie } = await supabase.from('items')
      .insert(chunk.map((t) => rowFor(t.it, board.id, t.gid, t.idx + 1, null, members, tipo, ctx))).select('id');
    if (ie) throw ie;
    chunk.forEach((t, k) => { t.id = data[k].id; });
    onStep?.();
  }
  const subs = [];
  tops.forEach((t) => t.it.subs.forEach((sub, idx) => subs.push(rowFor(sub, board.id, t.gid, idx + 1, t.id, members, tipo, ctx))));
  for (let s = 0; s < subs.length; s += 100) {
    const { error: se } = await supabase.from('items').insert(subs.slice(s, s + 100));
    if (se) throw se;
  }
  return board;
}
