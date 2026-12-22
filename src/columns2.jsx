import { useState } from 'react';
import { Mail, Phone, Star, ThumbsUp } from 'lucide-react';
import { EditableText, Popover, useApp } from './ui.jsx';
import { getVal, patchFor } from './columns.jsx';

// Tipos de columna adicionales inspirados en monday (valores en items.values[col.id])
export const COLUMN_TYPES_2 = [
  { type: 'rating', label: 'Calificación', color: '#ffcb00', width: 130 },
  { type: 'progress', label: 'Progreso', color: '#00c875', width: 150 },
  { type: 'longtext', label: 'Texto largo', color: '#ffcb00', width: 200 },
  { type: 'email', label: 'Correo', color: '#579bfc', width: 190 },
  { type: 'phone', label: 'Teléfono', color: '#579bfc', width: 150 },
  { type: 'vote', label: 'Votos', color: '#ff158a', width: 110 },
  { type: 'color', label: 'Color', color: '#a25ddc', width: 100 },
  { type: 'formula', label: 'Fórmula', color: '#7f5347', width: 150 },
  { type: 'itemid', label: 'ID del elemento', color: '#757575', width: 120 },
];
export const TYPES_2 = COLUMN_TYPES_2.map((t) => t.type);
export const CENTER_2 = ['rating', 'progress', 'vote', 'color', 'itemid'];

export function defaultSettings2(type) {
  if (type === 'formula') return { formula: '', decimals: 2 };
  return {};
}

// ---------- evaluador de fórmulas seguro (sin eval) ----------
// Soporta: + - * / %, comparaciones, paréntesis, {Nombre de columna}, números, "texto",
// y funciones SUM, MIN, MAX, ROUND, ABS, IF, CONCAT.
function tokenize(src) {
  const out = [];
  const re = /\s*(?:(\d+(?:\.\d+)?)|\{([^}]+)\}|"([^"]*)"|([A-Za-z_]+)|(>=|<=|<>|!=|==|[-+*/%(),<>=]))/gy;
  let m;
  let pos = 0;
  while (pos < src.length) {
    re.lastIndex = pos;
    m = re.exec(src);
    if (!m) { if (/^\s*$/.test(src.slice(pos))) break; throw new Error('Carácter no válido'); }
    pos = re.lastIndex;
    if (m[1] !== undefined) out.push({ t: 'num', v: parseFloat(m[1]) });
    else if (m[2] !== undefined) out.push({ t: 'ref', v: m[2].trim() });
    else if (m[3] !== undefined) out.push({ t: 'str', v: m[3] });
    else if (m[4] !== undefined) out.push({ t: 'fn', v: m[4].toUpperCase() });
    else out.push({ t: 'op', v: m[5] });
  }
  return out;
}

const FNS = {
  SUM: (a) => a.reduce((s, x) => s + (Number(x) || 0), 0),
  MIN: (a) => Math.min(...a.map(Number)),
  MAX: (a) => Math.max(...a.map(Number)),
  ROUND: (a) => { const d = Number(a[1] || 0); const f = 10 ** d; return Math.round(Number(a[0]) * f) / f; },
  ABS: (a) => Math.abs(Number(a[0])),
  IF: (a) => (a[0] ? a[1] : a[2]),
  CONCAT: (a) => a.join(''),
};

export function evalFormula(src, resolve) {
  const toks = tokenize(src);
  let i = 0;
  const peek = () => toks[i];
  const eat = () => toks[i++];
  const isOp = (v) => peek() && peek().t === 'op' && peek().v === v;
  const num = (x) => (x === null || x === undefined || x === '' ? 0 : Number(x));

  function primary() {
    const t = eat();
    if (!t) throw new Error('Fórmula incompleta');
    if (t.t === 'num') return t.v;
    if (t.t === 'str') return t.v;
    if (t.t === 'ref') return resolve(t.v);
    if (t.t === 'op' && t.v === '(') { const v = cmp(); if (!isOp(')')) throw new Error('Falta )'); eat(); return v; }
    if (t.t === 'op' && t.v === '-') return -num(primary());
    if (t.t === 'fn') {
      if (!FNS[t.v]) throw new Error('Función desconocida: ' + t.v);
      if (!isOp('(')) throw new Error('Falta ( tras ' + t.v);
      eat();
      const args = [];
      if (!isOp(')')) { args.push(cmp()); while (isOp(',')) { eat(); args.push(cmp()); } }
      if (!isOp(')')) throw new Error('Falta )');
      eat();
      return FNS[t.v](args);
    }
    throw new Error('Fórmula no válida');
  }
  function mul() {
    let v = primary();
    while (isOp('*') || isOp('/') || isOp('%')) {
      const o = eat().v; const r = primary();
      v = o === '*' ? num(v) * num(r) : o === '/' ? (num(r) === 0 ? NaN : num(v) / num(r)) : num(v) % num(r);
    }
    return v;
  }
  function add() {
    let v = mul();
    while (isOp('+') || isOp('-')) {
      const o = eat().v; const r = mul();
      v = o === '+' ? (typeof v === 'string' || typeof r === 'string' ? String(v) + String(r) : num(v) + num(r)) : num(v) - num(r);
    }
    return v;
  }
  function cmp() {
    let v = add();
    while (peek() && peek().t === 'op' && ['>', '<', '>=', '<=', '=', '==', '<>', '!='].includes(peek().v)) {
      const o = eat().v; const r = add();
      const a = typeof v === 'string' || typeof r === 'string' ? String(v) : num(v);
      const b = typeof v === 'string' || typeof r === 'string' ? String(r) : num(r);
      v = o === '>' ? a > b : o === '<' ? a < b : o === '>=' ? a >= b : o === '<=' ? a <= b : (o === '=' || o === '==') ? a === b : a !== b;
    }
    return v;
  }
  const res = cmp();
  if (i < toks.length) throw new Error('Sobra texto al final');
  return res;
}

function FormulaCell({ col, item, columns }) {
  const f = col.settings?.formula;
  if (!f) return <span className="muted fx-empty">Sin fórmula</span>;
  try {
    const v = evalFormula(f, (name) => {
      const c = columns.find((x) => x.title.toLowerCase() === name.toLowerCase());
      if (!c) throw new Error('Columna no encontrada: ' + name);
      if (c.type === 'timeline') return item.due_date;
      const raw = getVal(item, c);
      const n = parseFloat(raw);
      return raw !== '' && raw != null && !Number.isNaN(n) && String(n) === String(raw).trim() ? n : (raw ?? '');
    });
    if (typeof v === 'number') {
      if (!Number.isFinite(v)) return <span className="fx-err" title="Resultado no numérico (¿división entre 0?)">—</span>;
      return <span className="fx-val">{Number(v.toFixed(col.settings?.decimals ?? 2))}</span>;
    }
    if (typeof v === 'boolean') return <span className="fx-val">{v ? 'Sí' : 'No'}</span>;
    return <span className="fx-val">{String(v)}</span>;
  } catch (e) {
    return <span className="fx-err" title={e.message}>Error</span>;
  }
}

function RatingCell({ col, item, api }) {
  const v = Number(getVal(item, col)) || 0;
  return (
    <div className="rating-cell">
      {[1, 2, 3, 4, 5].map((n) => (
        <Star key={n} size={17} className={'star' + (n <= v ? ' on' : '')} fill={n <= v ? '#ffcb00' : 'none'} stroke={n <= v ? '#ffcb00' : '#b3b6c3'}
          onClick={() => api.updateItem(item.id, patchFor(item, col, n === v ? null : n))} />
      ))}
    </div>
  );
}

function ProgressCell({ col, item, api }) {
  const v = Math.max(0, Math.min(100, Number(getVal(item, col)) || 0));
  const [open, setOpen] = useState(false);
  return (
    <div className="prog-cell" title="Clic para cambiar" onClick={() => setOpen(true)}>
      {open ? (
        <input type="range" min="0" max="100" step="5" autoFocus value={v} onBlur={() => setOpen(false)}
          onChange={(e) => api.updateItem(item.id, patchFor(item, col, Number(e.target.value)))} />
      ) : (
        <div className="prog-bar"><div className="prog-fill" style={{ width: v + '%' }} /><span>{v}%</span></div>
      )}
    </div>
  );
}

function LongTextCell({ col, item, api }) {
  const v = getVal(item, col) || '';
  return (
    <Popover width={320} button={<div className="lt-cell" title={v}>{v || <span className="muted">Escribir…</span>}</div>}>
      {(close) => (
        <div className="lt-edit">
          <textarea autoFocus rows={6} defaultValue={v} onBlur={(e) => { if (e.target.value !== v) api.updateItem(item.id, patchFor(item, col, e.target.value || null)); }} />
          <button className="btn small" onClick={close}>Listo</button>
        </div>
      )}
    </Popover>
  );
}

function ContactCell({ col, item, api, kind }) {
  const v = getVal(item, col) || '';
  const ok = kind === 'email' ? /^\S+@\S+\.\S+$/.test(v) : /^[+\d][\d\s().-]{5,}$/.test(v);
  const Icon = kind === 'email' ? Mail : Phone;
  const href = kind === 'email' ? 'mailto:' + v : 'tel:' + v.replace(/[^\d+]/g, '');
  return (
    <div className="contact-cell">
      <EditableText value={v} placeholder="" onSave={(x) => api.updateItem(item.id, patchFor(item, col, (x || '').trim() || null))} />
      {v && ok && <a href={href} className="contact-ico" title={kind === 'email' ? 'Escribir correo' : 'Llamar'}><Icon size={14} /></a>}
    </div>
  );
}

function VoteCell({ col, item, api }) {
  const { me } = useApp();
  const votes = Array.isArray(getVal(item, col)) ? getVal(item, col) : [];
  const mine = me && votes.includes(me.id);
  const toggle = () => {
    if (!me) return;
    api.updateItem(item.id, patchFor(item, col, mine ? votes.filter((x) => x !== me.id) : [...votes, me.id]));
  };
  return <button className={'vote-btn' + (mine ? ' on' : '')} onClick={toggle}><ThumbsUp size={15} /> {votes.length}</button>;
}

const SWATCH = ['#00c875', '#fdab3d', '#df2f4a', '#579bfc', '#a25ddc', '#ff158a', '#7f5347', '#333333'];
function ColorCell({ col, item, api }) {
  const v = getVal(item, col);
  return (
    <Popover width={170} button={<span className="color-dot" style={{ background: v || 'transparent', borderStyle: v ? 'solid' : 'dashed' }} />}>
      {(close) => (
        <div className="swatches">
          {SWATCH.map((c) => <span key={c} className="swatch" style={{ background: c }} onClick={() => { api.updateItem(item.id, patchFor(item, col, c)); close(); }} />)}
          <span className="swatch none" onClick={() => { api.updateItem(item.id, patchFor(item, col, null)); close(); }}>×</span>
        </div>
      )}
    </Popover>
  );
}

export function Cell2({ col, item, api, columns }) {
  switch (col.type) {
    case 'rating': return <RatingCell col={col} item={item} api={api} />;
    case 'progress': return <ProgressCell col={col} item={item} api={api} />;
    case 'longtext': return <LongTextCell col={col} item={item} api={api} />;
    case 'email': return <ContactCell col={col} item={item} api={api} kind="email" />;
    case 'phone': return <ContactCell col={col} item={item} api={api} kind="phone" />;
    case 'vote': return <VoteCell col={col} item={item} api={api} />;
    case 'color': return <ColorCell col={col} item={item} api={api} />;
    case 'formula': return <FormulaCell col={col} item={item} columns={columns || []} />;
    case 'itemid': return <span className="itemid">{String(item.id).slice(0, 6).toUpperCase()}</span>;
    default: return null;
  }
}
