import { useEffect, useState } from 'react';
import { supabase } from './supabase.js';
import { Calendar, ExternalLink, Palette, Pencil, Pin, Plus, Trash2, X } from 'lucide-react';
import { Avatar, EditableText, Modal, Popover } from './ui.jsx';
import { PersonCell } from './cells.jsx';
import { askText } from './dialogs.jsx';
import { fmtDate, isOverdue } from './constants.js';
import { CENTER_2, COLUMN_TYPES_2, Cell2, defaultSettings2 } from './columns2.jsx';

export const LABEL_COLORS = [
  '#00c875', '#9cd326', '#cab641', '#ffcb00', '#fdab3d', '#ff642e', '#df2f4a', '#fb275d', '#ff158a',
  '#cd9282', '#bb3354', '#ff5ac4', '#a25ddc', '#784bd1', '#7f5347', '#579bfc', '#66ccff', '#0086c0',
  '#037f4c', '#4eccc6', '#225091', '#175a63', '#9d99ec', '#563e3e', '#c4c4c4', '#757575', '#333333',
];

export const COLUMN_TYPES = [
  { type: 'status', label: 'Estado', color: '#00c875', width: 140 },
  { type: 'dropdown', label: 'Menú desplegable', color: '#00c875', width: 180 },
  { type: 'text', label: 'Texto', color: '#ffcb00', width: 160 },
  { type: 'numbers', label: 'Números', color: '#ffcb00', width: 120 },
  { type: 'date', label: 'Fecha', color: '#a25ddc', width: 130 },
  { type: 'timeline', label: 'Cronograma', color: '#a25ddc', width: 170 },
  { type: 'people', label: 'Personas', color: '#579bfc', width: 120 },
  { type: 'link', label: 'Enlace', color: '#579bfc', width: 150 },
  { type: 'checkbox', label: 'Casilla', color: '#579bfc', width: 100 },
  { type: 'button', label: 'Botón', color: '#df2f4a', width: 170 },
  { type: 'created', label: 'Creado por', color: '#ff158a', width: 150 },
  { type: 'updated', label: 'Última actualización', color: '#ff158a', width: 170 },
  ...COLUMN_TYPES_2,
];

const rid = () => 'l' + Math.random().toString(36).slice(2, 8);

export function defaultSettings(type) {
  if (type === 'status') {
    return { labels: [
      { id: rid(), label: 'En proceso', color: '#fdab3d' },
      { id: rid(), label: 'Listo', color: '#00c875' },
      { id: rid(), label: 'Estancado', color: '#df2f4a' },
    ] };
  }
  if (type === 'dropdown') return { labels: [] };
  if (type === 'button') return { text: '¡Terminar tarea!', color: '#00854d', action: 'move', board: null, target: null, label: null };
  return defaultSettings2(type);
}

// ---- acceso a valores: campos del sistema o items.values[col.id]
const SYS = ['assignee_id', 'status', 'priority', 'tipo', 'amount', 'notes'];
const isSys = (col) => SYS.includes(col.field);
export const getVal = (it, col) => (isSys(col) ? it[col.field] : (it.values || {})[col.id]);
export const patchFor = (it, col, v) => (isSys(col) ? { [col.field]: v } : { values: { ...(it.values || {}), [col.id]: v } });

const rel = new Intl.RelativeTimeFormat('es', { numeric: 'auto' });
function ago(d) {
  const s = (new Date(d).getTime() - Date.now()) / 1000;
  const steps = [['year', 31536000], ['month', 2592000], ['day', 86400], ['hour', 3600], ['minute', 60]];
  for (const [u, sec] of steps) if (Math.abs(s) >= sec) return rel.format(Math.round(s / sec), u);
  return 'ahora';
}
const dshort = new Intl.DateTimeFormat('es', { month: 'short', year: '2-digit' });

// ---------- celdas ----------
function StatusCell({ col, item, api }) {
  const labels = col.settings?.labels || [];
  const cur = labels.find((l) => l.id === getVal(item, col));
  const system = isSys(col);
  return (
    <Popover
      width={210}
      className="fill"
      button={<div className="label-cell" style={{ background: cur ? cur.color : '#797e93' }}>{cur ? cur.label : <span className="dash">—</span>}</div>}
    >
      {(close) => (
        <div className="opt-list">
          {labels.map((l) => (
            <div key={l.id} className="opt" style={{ background: l.color }} onClick={() => { api.updateItem(item.id, patchFor(item, col, l.id)); close(); }}>{l.label}</div>
          ))}
          {!system && <div className="opt" style={{ background: '#797e93' }} onClick={() => { api.updateItem(item.id, patchFor(item, col, null)); close(); }}>—</div>}
          <div className="menu-item center" onClick={() => { close(); api.editLabels(col); }}><Pencil size={14} /> Editar etiquetas</div>
        </div>
      )}
    </Popover>
  );
}

function DropdownMenu({ col, item, api, close }) {
  const [q, setQ] = useState('');
  const labels = col.settings?.labels || [];
  const sel = getVal(item, col) || [];
  const shown = labels.filter((l) => l.label.toLowerCase().includes(q.toLowerCase()));
  const toggle = (id) => api.updateItem(item.id, patchFor(item, col, sel.includes(id) ? sel.filter((x) => x !== id) : [...sel, id]));
  const create = async () => {
    const name = q.trim();
    const id = rid();
    await api.updateColumn(col.id, { settings: { ...col.settings, labels: [...labels, { id, label: name, color: LABEL_COLORS[labels.length % LABEL_COLORS.length] }] } });
    api.updateItem(item.id, patchFor(item, col, [...sel, id]));
    setQ('');
  };
  return (
    <div className="menu-list">
      <input className="dd-search" autoFocus placeholder="Crear o encontrar etiquetas" value={q} onChange={(e) => setQ(e.target.value)}
        onKeyDown={(e) => { if (e.key === 'Enter' && q.trim() && !shown.some((l) => l.label.toLowerCase() === q.trim().toLowerCase())) create(); }} />
      {shown.map((l) => (
        <div key={l.id} className={'menu-item' + (sel.includes(l.id) ? ' on' : '')} onClick={() => toggle(l.id)}>
          <span className="dd-dot" style={{ background: l.color }} /> {l.label} {sel.includes(l.id) && <span className="tick">✓</span>}
        </div>
      ))}
      {q.trim() && !labels.some((l) => l.label.toLowerCase() === q.trim().toLowerCase()) && (
        <div className="menu-item" onClick={create}><Plus size={14} /> Crear “{q.trim()}”</div>
      )}
      <div className="menu-item center" onClick={() => { close(); api.editLabels(col); }}><Pencil size={14} /> Editar etiquetas</div>
    </div>
  );
}

function DropdownCell({ col, item, api }) {
  const labels = col.settings?.labels || [];
  const sel = (getVal(item, col) || []).map((id) => labels.find((l) => l.id === id)).filter(Boolean);
  return (
    <Popover width={260} className="fill" button={
      <div className="dd-cell">
        {sel.length === 0 ? <span className="ph">—</span> : sel.slice(0, 2).map((l) => <span key={l.id} className="dd-chip" style={{ background: l.color }}>{l.label}</span>)}
        {sel.length > 2 && <span className="dd-more">+{sel.length - 2}</span>}
      </div>
    }>
      {(close) => <DropdownMenu col={col} item={item} api={api} close={close} />}
    </Popover>
  );
}

function NumberInput({ value, onSave }) {
  const [edit, setEdit] = useState(false);
  const [v, setV] = useState(value ?? '');
  useEffect(() => setV(value ?? ''), [value]);
  const commit = () => {
    setEdit(false);
    const n = v === '' ? null : Number(v);
    if (n !== null && Number.isNaN(n)) { setV(value ?? ''); return; }
    if (n !== (value ?? null)) onSave(n);
  };
  if (!edit) return <div className="et num" onClick={() => setEdit(true)}>{value != null && value !== '' ? Number(value).toLocaleString('es') : <span className="ph">—</span>}</div>;
  return (
    <input autoFocus type="number" className="et-input num" value={v} onChange={(e) => setV(e.target.value)} onBlur={commit}
      onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); if (e.key === 'Escape') { setV(value ?? ''); setEdit(false); } }} />
  );
}

function DateCell({ col, item, api }) {
  const v = getVal(item, col);
  return (
    <Popover width={200} className="fill" button={<div className="timeline-cell">{v ? <span className="date-text">{fmtDate(v)}</span> : <span className="tl-empty"><Calendar size={14} /></span>}</div>}>
      {(close) => (
        <div className="date-form">
          <input type="date" value={v || ''} onChange={(e) => api.updateItem(item.id, patchFor(item, col, e.target.value || null))} />
          <button className="btn small" onClick={() => { api.updateItem(item.id, patchFor(item, col, null)); close(); }}>Quitar fecha</button>
        </div>
      )}
    </Popover>
  );
}

function TimelineCell({ col, item, api, color }) {
  const sys = col.field === 'timeline';
  const v = sys ? { from: item.start_date, to: item.due_date } : (getVal(item, col) || {});
  const set = (p) => {
    const n = { ...v, ...p };
    api.updateItem(item.id, sys ? { start_date: n.from || null, due_date: n.to || null } : patchFor(item, col, n));
  };
  const has = v.from || v.to;
  const label = v.from && v.to ? `${fmtDate(v.from)} – ${fmtDate(v.to)}` : fmtDate(v.to || v.from);
  const late = sys && isOverdue(item);
  return (
    <Popover width={250} className="fill" button={
      <div className="timeline-cell">
        {has ? <span className={'tl-pill' + (late ? ' late' : '')} style={late ? undefined : { background: color }}>{label}</span> : <span className="tl-empty"><Calendar size={14} /></span>}
      </div>
    }>
      {(close) => (
        <div className="date-form">
          <label>Inicio<input type="date" value={v.from || ''} onChange={(e) => set({ from: e.target.value || null })} /></label>
          <label>Fecha límite<input type="date" value={v.to || ''} onChange={(e) => set({ to: e.target.value || null })} /></label>
          <button className="btn small" onClick={() => { set({ from: null, to: null }); close(); }}>Quitar fechas</button>
        </div>
      )}
    </Popover>
  );
}

function PeopleCell({ col, item, members, api }) {
  const ids = getVal(item, col) || [];
  const sel = ids.map((id) => members.find((m) => m.id === id)).filter(Boolean);
  return (
    <Popover width={250} className="fill" button={
      <div className="person-cell">{sel.length === 0 ? <Avatar person={null} /> : sel.slice(0, 3).map((m) => <Avatar key={m.id} person={m} />)}{sel.length > 3 && <span className="dd-more">+{sel.length - 3}</span>}</div>
    }>
      {() => (
        <div className="menu-list">
          {members.map((m) => (
            <div key={m.id} className={'menu-item' + (ids.includes(m.id) ? ' on' : '')}
              onClick={() => api.updateItem(item.id, patchFor(item, col, ids.includes(m.id) ? ids.filter((x) => x !== m.id) : [...ids, m.id]))}>
              <Avatar person={m} size={22} /><span>{m.full_name || m.email}</span>{ids.includes(m.id) && <span className="tick">✓</span>}
            </div>
          ))}
        </div>
      )}
    </Popover>
  );
}

function LinkCell({ col, item, api }) {
  const v = getVal(item, col) || {};
  return (
    <Popover width={260} className="fill" button={
      <div className="link-cell">{v.url ? <span className="link-text">{v.text || v.url}</span> : <span className="ph">—</span>}</div>
    }>
      {() => (
        <div className="date-form">
          <label>Enlace<input placeholder="https://" value={v.url || ''} onChange={(e) => api.updateItem(item.id, patchFor(item, col, { ...v, url: e.target.value }))} /></label>
          <label>Texto a mostrar<input value={v.text || ''} onChange={(e) => api.updateItem(item.id, patchFor(item, col, { ...v, text: e.target.value }))} /></label>
          {v.url && <a className="btn small" href={/^https?:/i.test(v.url) ? v.url : 'https://' + v.url} target="_blank" rel="noreferrer"><ExternalLink size={13} /> Abrir</a>}
        </div>
      )}
    </Popover>
  );
}

function CheckCell({ col, item, api }) {
  const v = !!getVal(item, col);
  return <div className="check-cell"><input type="checkbox" checked={v} onChange={(e) => api.updateItem(item.id, patchFor(item, col, e.target.checked))} /></div>;
}

function ButtonCell({ col, item, api, columns }) {
  const s = col.settings || {};
  const [busy, setBusy] = useState(false);
  const run = async () => {
    if (s.action === 'status') {
      const target = columns.find((c) => c.id === s.target);
      if (!target || !s.label) return api.configButton(col);
      return api.updateItem(item.id, patchFor(item, target, s.label));
    }
    setBusy(true);
    await api.moveItem(item, s.board || null);
    setBusy(false);
  };
  return <div className="btn-cell"><button className="action-btn" disabled={busy} style={{ background: s.color || '#00854d' }} onClick={run}>{busy ? 'Moviendo…' : (s.text || 'Botón')}</button></div>;
}

function WhoWhen({ person, when, mode }) {
  const ok = when && !Number.isNaN(new Date(when).getTime());
  return (
    <div className="who-when">
      <Avatar person={person} size={26} />
      <span>{!ok ? '' : mode === 'created' ? dshort.format(new Date(when)) : ago(when)}</span>
    </div>
  );
}

export function Cell({ col, item, members, api, group, columns }) {
  switch (col.type) {
    case 'person': return <PersonCell assigneeId={item.assignee_id} members={members} onChange={(v) => api.updateItem(item.id, { assignee_id: v })} />;
    case 'status': return <StatusCell col={col} item={item} api={api} />;
    case 'dropdown': return <DropdownCell col={col} item={item} api={api} />;
    case 'text': return <EditableText value={getVal(item, col)} placeholder="" onSave={(v) => api.updateItem(item.id, patchFor(item, col, v || null))} />;
    case 'numbers': return <NumberInput value={getVal(item, col)} onSave={(v) => api.updateItem(item.id, patchFor(item, col, v))} />;
    case 'date': return <DateCell col={col} item={item} api={api} />;
    case 'timeline': return <TimelineCell col={col} item={item} api={api} color={group?.color || '#579bfc'} />;
    case 'people': return <PeopleCell col={col} item={item} members={members} api={api} />;
    case 'link': return <LinkCell col={col} item={item} api={api} />;
    case 'checkbox': return <CheckCell col={col} item={item} api={api} />;
    case 'button': return <ButtonCell col={col} item={item} api={api} columns={columns} />;
    case 'created': return <WhoWhen mode="created" person={members.find((m) => m.id === item.created_by)} when={item.created_at} />;
    case 'updated': return <WhoWhen mode="updated" person={members.find((m) => m.id === (item.updated_by || item.created_by))} when={item.updated_at} />;
    default: return <Cell2 col={col} item={item} api={api} columns={columns} />;
  }
}

export const cellClass = (col) =>
  ['status', 'dropdown', 'timeline', 'date', 'people', 'person', 'link', 'button', 'checkbox', ...CENTER_2].includes(col.type)
    ? (col.type === 'status' || col.type === 'dropdown' ? 'fillcell' : 'center')
    : '';

// ---------- editores ----------
export function LabelsModal({ col, onSave, onClose }) {
  const [labels, setLabels] = useState(col.settings?.labels || []);
  const upd = (id, patch) => setLabels((a) => a.map((l) => (l.id === id ? { ...l, ...patch } : l)));
  return (
    <Modal title={`Editar etiquetas · ${col.title}`} onClose={onClose}>
      <div className="label-editor">
        {labels.map((l) => (
          <div key={l.id} className="le-row">
            <Popover width={230} button={<span className="le-color" style={{ background: l.color }} />}>
              {(close) => (
                <div className="swatches">
                  {LABEL_COLORS.map((c) => <span key={c} className="swatch" style={{ background: c }} onClick={() => { upd(l.id, { color: c }); close(); }} />)}
                </div>
              )}
            </Popover>
            <input className="le-input" value={l.label} placeholder="Etiqueta (puedes añadir un emoji)" onChange={(e) => upd(l.id, { label: e.target.value })} />
            <button className="icon-btn" onClick={() => setLabels((a) => a.filter((x) => x.id !== l.id))} aria-label="Quitar"><X size={16} /></button>
          </div>
        ))}
        <button className="btn small" onClick={() => setLabels((a) => [...a, { id: rid(), label: '', color: LABEL_COLORS[a.length % LABEL_COLORS.length] }])}><Plus size={14} /> Nueva etiqueta</button>
        <div className="le-foot">
          <button className="btn" onClick={onClose}>Cancelar</button>
          <button className="btn primary" onClick={() => onSave(labels.filter((l) => l.label.trim()).map((l) => ({ ...l, label: l.label.trim() })))}>Guardar</button>
        </div>
      </div>
    </Modal>
  );
}

export function ButtonModal({ col, columns, boardId, onSave, onClose }) {
  const s = col.settings || {};
  const [text, setText] = useState(s.text || '¡Terminar tarea!');
  const [color, setColor] = useState(s.color || '#00854d');
  const [action, setAction] = useState(s.action || 'move');
  const [board, setBoard] = useState(s.board || '');
  const [target, setTarget] = useState(s.target || '');
  const [label, setLabel] = useState(s.label || '');
  const [boards, setBoards] = useState([]);
  useEffect(() => {
    supabase.from('boards').select('id,name').order('created_at').then(({ data }) => setBoards((data || []).filter((b) => b.id !== boardId)));
  }, [boardId]);
  const statusCols = columns.filter((c) => c.type === 'status');
  const labels = statusCols.find((c) => c.id === target)?.settings?.labels || [];
  return (
    <Modal title="Configurar botón" onClose={onClose}>
      <div className="label-editor">
        <label className="fld">Texto del botón<input className="le-input" value={text} onChange={(e) => setText(e.target.value)} /></label>
        <div className="swatches">{LABEL_COLORS.map((c) => <span key={c} className="swatch" style={{ background: c, outline: c === color ? '2px solid #fff' : 'none' }} onClick={() => setColor(c)} />)}</div>
        <div className="seg">
          <button className={action === 'move' ? 'on' : ''} onClick={() => setAction('move')}>Mover a «Tareas terminadas»</button>
          <button className={action === 'status' ? 'on' : ''} onClick={() => setAction('status')}>Cambiar un estado</button>
        </div>
        {action === 'move' ? (
          <label className="fld">Al hacer clic, mover el elemento a
            <select className="sel" value={board} onChange={(e) => setBoard(e.target.value)}>
              <option value="">Grupo «Tareas terminadas» de este tablero (se crea solo)</option>
              {boards.map((b) => <option key={b.id} value={b.id}>Otro tablero: {b.name}</option>)}
            </select>
          </label>
        ) : (
          <>
            <label className="fld">Al hacer clic, cambiar la columna
              <select className="sel" value={target} onChange={(e) => { setTarget(e.target.value); setLabel(''); }}>
                <option value="">Elige una columna de estado</option>
                {statusCols.map((c) => <option key={c.id} value={c.id}>{c.title}</option>)}
              </select>
            </label>
            <label className="fld">a la etiqueta
              <select className="sel" value={label} onChange={(e) => setLabel(e.target.value)} disabled={!target}>
                <option value="">Elige una etiqueta</option>
                {labels.map((l) => <option key={l.id} value={l.id}>{l.label}</option>)}
              </select>
            </label>
          </>
        )}
        <div className="le-foot">
          <button className="btn" onClick={onClose}>Cancelar</button>
          <button className="btn primary" onClick={() => onSave({ text, color, action, board: board || null, target: target || null, label: label || null })}>Guardar</button>
        </div>
      </div>
    </Modal>
  );
}

export function AddColumn({ api }) {
  return (
    <Popover width={230} button={<span className="add-col-btn" title="Agregar columna"><Plus size={16} /></span>}>
      {(close) => (
        <div className="menu-list">
          <div className="menu-title">Agregar columna</div>
          {COLUMN_TYPES.map((t) => (
            <div key={t.type} className="menu-item" onClick={() => { close(); api.addColumn(t.type); }}>
              <span className="dd-dot" style={{ background: t.color }} /> {t.label}
            </div>
          ))}
        </div>
      )}
    </Popover>
  );
}

export function ruleStyle(col, item) {
  const rules = col.settings?.rules;
  if (!rules || !rules.length) return undefined;
  const raw = col.field === 'timeline' ? (item.due_date || item.start_date) : getVal(item, col);
  const empty = raw === null || raw === undefined || raw === '' || (Array.isArray(raw) && !raw.length);
  const num = parseFloat(raw);
  const today = new Date().toISOString().slice(0, 10);
  const dateStr = typeof raw === 'string' && /^\d{4}-\d{2}-\d{2}/.test(raw) ? raw.slice(0, 10) : (col.field === 'due_date' || col.field === 'timeline' ? item.due_date : null);
  for (const r of rules) {
    const v = parseFloat(r.value);
    let ok = false;
    if (r.op === 'empty') ok = empty;
    else if (r.op === 'notempty') ok = !empty;
    else if (r.op === 'gt') ok = !isNaN(num) && !isNaN(v) && num > v;
    else if (r.op === 'lt') ok = !isNaN(num) && !isNaN(v) && num < v;
    else if (r.op === 'eq') ok = !empty && (String(raw).toLowerCase() === String(r.value).toLowerCase() || (!isNaN(num) && num === v));
    else if (r.op === 'contains') ok = !empty && String(raw).toLowerCase().includes(String(r.value || '').toLowerCase());
    else if (r.op === 'overdue') ok = !!dateStr && dateStr < today && item.status !== 'hecho';
    else if (r.op === 'today') ok = dateStr === today;
    if (ok) return { background: r.color, color: '#fff', borderRadius: 4 };
  }
  return undefined;
}

export function ColumnHead({ col, api }) {
  const canDelete = !['status', 'assignee_id'].includes(col.field);
  return (
    <div className="col-head">
      <Popover width={210} className="ch-pop" button={<span className="ch-title" title="Opciones de columna">{col.settings?.pinned && <span className="pin-ico">📌</span>}{col.title}</span>}>
        {(close) => (
          <div className="menu-list">
            <div className="menu-item" onClick={async () => { close(); const t = await askText('Nuevo nombre de la columna', col.title); if (t && t.trim()) api.updateColumn(col.id, { title: t.trim() }); }}><Pencil size={14} /> Cambiar nombre</div>
            <div className="menu-item" onClick={() => { close(); api.pinColumn(col); }}><Pin size={14} /> {col.settings?.pinned ? 'Desanclar columna' : 'Anclar al inicio'}</div>
            {!['status', 'dropdown', 'button', 'person', 'people', 'checkbox', 'created', 'updated'].includes(col.type) && <div className="menu-item" onClick={() => { close(); api.configRules(col); }}><Palette size={14} /> Color condicional…</div>}
            {['status', 'dropdown'].includes(col.type) && <div className="menu-item" onClick={() => { close(); api.editLabels(col); }}><Pencil size={14} /> Editar etiquetas</div>}
            {col.type === 'formula' && <div className="menu-item" onClick={async () => { close(); const f = await askText('Editar fórmula', col.settings?.formula || '', { multiline: true, hint: 'Usa {Nombre de columna}. Ejemplos: {Presupuesto} * 1.18 · SUM({A}, {B}) · IF({Avance} >= 100, "Listo", "Pendiente")' }); if (f !== null) api.updateColumn(col.id, { settings: { ...(col.settings || {}), formula: f.trim() } }); }}><Pencil size={14} /> Editar fórmula</div>}
            {col.type === 'button' && <div className="menu-item" onClick={() => { close(); api.configButton(col); }}><Pencil size={14} /> Configurar botón</div>}
            {canDelete && <div className="menu-item danger" onClick={() => { close(); api.deleteColumn(col); }}><Trash2 size={14} /> Eliminar columna</div>}
          </div>
        )}
      </Popover>
    </div>
  );
}
