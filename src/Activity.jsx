import { useEffect, useMemo, useState } from 'react';
import { CalendarDays, ChevronDown, CircleDot, Columns3, Flag, FolderInput, MessageSquare, Pencil, Plus, UserPlus } from 'lucide-react';
import { supabase } from './supabase.js';
import { fmtDate } from './constants.js';
import { Avatar, Modal } from './ui.jsx';

const hm = new Intl.DateTimeFormat('es', { hour: '2-digit', minute: '2-digit' });
const dm = new Intl.DateTimeFormat('es', { day: 'numeric', month: 'short' });
const full = new Intl.DateTimeFormat('es', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit' });

// tipo de acción → filtro, icono y color
const KIND = {
  status: { f: 'status', icon: CircleDot, color: '#fdab3d' },
  priority: { f: 'priority', icon: Flag, color: '#e2445c' },
  assignee: { f: 'people', icon: UserPlus, color: '#579bfc' },
  due_date: { f: 'dates', icon: CalendarDays, color: '#a25ddc' },
  comment: { f: 'comments', icon: MessageSquare, color: '#0086c0' },
  created: { f: 'other', icon: Plus, color: '#00c875' },
  name: { f: 'other', icon: Pencil, color: '#7f8ba8' },
  group: { f: 'other', icon: FolderInput, color: '#037f4c' },
  values: { f: 'other', icon: Columns3, color: '#9aadbd' },
};
const FALLBACK = { f: 'other', icon: Columns3, color: '#9aadbd' };
const FILTERS = [
  { id: 'all', label: 'Todo', color: '#676879' },
  { id: 'status', label: 'Estado', color: KIND.status.color },
  { id: 'priority', label: 'Prioridad', color: KIND.priority.color },
  { id: 'people', label: 'Personas', color: KIND.assignee.color },
  { id: 'dates', label: 'Fechas', color: KIND.due_date.color },
  { id: 'comments', label: 'Comentarios', color: KIND.comment.color },
  { id: 'other', label: 'Otros', color: '#9aadbd' },
];
const RANGES = [
  { id: 'today', label: 'Hoy' },
  { id: 'yesterday', label: 'Ayer' },
  { id: 'week', label: 'Últimos 7 días' },
  { id: 'month', label: 'Este mes' },
  { id: 'older', label: 'Anteriores' },
];
const PAGE = 8;

function rangeOf(date, now) {
  const sod = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const t = date.getTime();
  if (t >= sod) return 'today';
  if (t >= sod - 864e5) return 'yesterday';
  if (t >= sod - 6 * 864e5) return 'week';
  if (t >= new Date(now.getFullYear(), now.getMonth(), 1).getTime()) return 'month';
  return 'older';
}

function Pill({ l }) {
  return <span className="av-pill" style={{ background: l.color || '#797e93' }}>{l.label}</span>;
}

export function ActivityList({ boardId, itemId, scroll = false }) {
  const [rows, setRows] = useState(null);
  const [ctx, setCtx] = useState({ people: {}, labels: {}, groups: {} });
  const [filter, setFilter] = useState('all');
  const [who, setWho] = useState('');
  const [closed, setClosed] = useState({});
  const [more, setMore] = useState({});

  useEffect(() => {
    let alive = true;
    const load = async () => {
      let q = supabase.from('activity_log').select('*').eq('board_id', boardId).order('created_at', { ascending: false }).limit(200);
      if (itemId) q = q.eq('item_id', itemId);
      const [{ data }, cols, grs] = await Promise.all([
        q,
        supabase.from('board_columns').select('field,settings').eq('board_id', boardId),
        supabase.from('groups').select('id,name').eq('board_id', boardId),
      ]);
      const log = data || [];
      const ids = [...new Set(log.flatMap((r) => [r.user_id, r.detail?.to, r.detail?.from].filter((x) => typeof x === 'string' && /^[0-9a-f-]{36}$/.test(x))))];
      const { data: profs } = ids.length ? await supabase.from('profiles').select('id,email,full_name').in('id', ids) : { data: [] };
      if (!alive) return;
      const labels = {};
      (cols.data || []).forEach((c) => { if (c.field) labels[c.field] = Object.fromEntries((c.settings?.labels || []).map((l) => [l.id, { label: l.label, color: l.color }])); });
      setCtx({ people: Object.fromEntries((profs || []).map((p) => [p.id, p])), labels, groups: Object.fromEntries((grs.data || []).map((g) => [g.id, g.name])) });
      setRows(log);
    };
    load();
    const ch = supabase.channel('act-' + boardId + (itemId || ''))
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'activity_log', filter: `board_id=eq.${boardId}` }, load)
      .subscribe();
    return () => { alive = false; supabase.removeChannel(ch); };
  }, [boardId, itemId]);

  const nm = (id) => (ctx.people[id]?.full_name || ctx.people[id]?.email || 'alguien');
  const lab = (f, v) => ctx.labels[f]?.[v] || { label: v || 'sin valor', color: '#797e93' };

  const body = (a) => {
    const d = a.detail || {};
    switch (a.action) {
      case 'created': return <>{d.sub ? 'creó la subtarea' : 'creó el elemento'}</>;
      case 'name': return <>renombró «{d.from}» a «{d.to}»</>;
      case 'status':
      case 'priority': {
        const f = a.action;
        return <>cambió {f === 'status' ? 'el estado' : 'la prioridad'}{d.from ? <> de <Pill l={lab(f, d.from)} /></> : null} a <Pill l={lab(f, d.to)} /></>;
      }
      case 'assignee': return d.to ? <>asignó a <b>{nm(d.to)}</b></> : <>quitó la asignación</>;
      case 'due_date': return d.to ? <>cambió la fecha límite a <span className="av-chip-date">{fmtDate(d.to)}</span></> : <>quitó la fecha límite</>;
      case 'group': return <>lo movió al grupo «{ctx.groups[d.to] || '…'}»</>;
      case 'values': return <>editó una columna</>;
      case 'comment': return <>comentó: <span className="av-quote">{d.body || ''}</span></>;
      default: return <>{a.action}</>;
    }
  };

  const people = useMemo(() => {
    const ids = [...new Set((rows || []).map((r) => r.user_id).filter(Boolean))];
    return ids;
  }, [rows]);

  const counts = useMemo(() => {
    const c = { all: 0 };
    (rows || []).filter((r) => !who || r.user_id === who).forEach((r) => {
      const k = (KIND[r.action] || FALLBACK).f;
      c[k] = (c[k] || 0) + 1;
      c.all += 1;
    });
    return c;
  }, [rows, who]);

  const groups = useMemo(() => {
    const now = new Date();
    const by = {};
    (rows || []).forEach((r) => {
      if (who && r.user_id !== who) return;
      if (filter !== 'all' && (KIND[r.action] || FALLBACK).f !== filter) return;
      const id = rangeOf(new Date(r.created_at), now);
      (by[id] = by[id] || []).push(r);
    });
    return RANGES.filter((r) => by[r.id]).map((r) => ({ ...r, items: by[r.id] }));
  }, [rows, filter, who]);

  if (rows === null) return <div className="empty small">Cargando…</div>;
  if (!rows.length) return <div className="empty small">Aún no hay actividad registrada.</div>;

  const total = counts.all || 0;
  const segs = FILTERS.filter((f) => f.id !== 'all' && counts[f.id]);

  return (
    <div className={'av' + (scroll ? ' av-scroll' : '')}>
      <div className="av-sum">
        <div className="av-total"><b>{total}</b> {total === 1 ? 'evento' : 'eventos'}</div>
        {people.length > 1 && (
          <select className="av-who" value={who} onChange={(e) => setWho(e.target.value)} aria-label="Filtrar por persona">
            <option value="">Todas las personas</option>
            {people.map((id) => <option key={id} value={id}>{nm(id)}</option>)}
          </select>
        )}
      </div>
      {total > 0 && (
        <div className="av-bar" aria-hidden="true">
          {segs.map((s) => <span key={s.id} style={{ flex: counts[s.id], background: s.color }} title={`${s.label}: ${counts[s.id]}`} />)}
        </div>
      )}
      <div className="av-chips" role="tablist">
        {FILTERS.filter((f) => f.id === 'all' || counts[f.id]).map((f) => (
          <button key={f.id} role="tab" aria-selected={filter === f.id} className={'av-chip' + (filter === f.id ? ' on' : '')} onClick={() => setFilter(f.id)}>
            {f.id !== 'all' && <i style={{ background: f.color }} />}
            {f.label}<em>{counts[f.id] || 0}</em>
          </button>
        ))}
      </div>

      {groups.length === 0 && <div className="empty small">No hay actividad con este filtro.</div>}
      {groups.map((g) => {
        const isClosed = closed[g.id];
        const shown = more[g.id] ? g.items : g.items.slice(0, PAGE);
        return (
          <section key={g.id} className="av-range">
            <button className="av-rh" onClick={() => setClosed((c) => ({ ...c, [g.id]: !c[g.id] }))} aria-expanded={!isClosed}>
              <ChevronDown size={15} className={isClosed ? 'rot' : ''} />
              <span>{g.label}</span>
              <em>{g.items.length}</em>
            </button>
            {!isClosed && (
              <ol className="av-tl">
                {shown.map((a) => {
                  const k = KIND[a.action] || FALLBACK;
                  const Ico = k.icon;
                  const when = new Date(a.created_at);
                  const showDate = g.id === 'week' || g.id === 'month' || g.id === 'older';
                  const itemName = !itemId && a.detail?.name && a.action !== 'name' ? a.detail.name : null;
                  return (
                    <li key={a.id} className="av-ev">
                      <span className="av-dot" style={{ background: k.color }}><Ico size={13} /></span>
                      <div className="av-main">
                        <div className="av-line">
                          <Avatar person={ctx.people[a.user_id] || { email: '?' }} size={20} />
                          <span className="av-text"><b>{nm(a.user_id)}</b> {body(a)}</span>
                        </div>
                        {itemName && <div className="av-item">{itemName}</div>}
                      </div>
                      <time className="av-time" dateTime={a.created_at} title={full.format(when)}>
                        {showDate && <span>{dm.format(when)}</span>}{hm.format(when)}
                      </time>
                    </li>
                  );
                })}
                {g.items.length > PAGE && (
                  <li className="av-more-row">
                    <button className="av-more" onClick={() => setMore((m) => ({ ...m, [g.id]: !m[g.id] }))}>
                      {more[g.id] ? 'Ver menos' : `Ver ${g.items.length - PAGE} más`}
                    </button>
                  </li>
                )}
              </ol>
            )}
          </section>
        );
      })}
    </div>
  );
}

export default function ActivityModal({ board, onClose }) {
  return (
    <Modal title={`Actividad · ${board.name}`} onClose={onClose}>
      <div className="auto-wrap"><ActivityList boardId={board.id} scroll /></div>
    </Modal>
  );
}
