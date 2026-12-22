import { useMemo, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { isOverdue, parseDate } from './constants.js';
import { getVal } from './columns.jsx';

const DAY = 86400000;
const ymd = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const addDays = (s, n) => { const d = parseDate(s); d.setDate(d.getDate() + n); return ymd(d); };
const diff = (a, b) => Math.round((parseDate(a) - parseDate(b)) / DAY);
const todayS = () => ymd(new Date());
const MONTH = new Intl.DateTimeFormat('es', { month: 'long', year: 'numeric' });
const MON = new Intl.DateTimeFormat('es', { month: 'short' });

function statusOf(columns) {
  const c = columns.find((x) => x.field === 'status') || columns.find((x) => x.type === 'status');
  const map = Object.fromEntries((c?.settings?.labels || []).map((l) => [l.id, l]));
  return (it) => map[c ? getVal(it, c) : it.status] || { label: 'Sin estado', color: '#797e93' };
}

export function CalendarView({ items, columns, onOpen, onUpdate }) {
  const [month, setMonth] = useState(() => { const d = new Date(); d.setDate(1); return d; });
  const st = statusOf(columns);
  const first = new Date(month);
  const lead = (first.getDay() + 6) % 7;
  const start = new Date(first); start.setDate(1 - lead);
  const days = Array.from({ length: 42 }, (_, i) => { const d = new Date(start); d.setDate(start.getDate() + i); return d; });
  const dayOf = (it) => it.due_date || it.start_date;
  const byDay = useMemo(() => {
    const m = {};
    items.forEach((it) => { const k = dayOf(it); if (k) (m[k] = m[k] || []).push(it); });
    return m;
  }, [items]);
  const undated = items.filter((it) => !dayOf(it));
  const drop = (e, dayS) => {
    e.preventDefault();
    const it = items.find((x) => x.id === e.dataTransfer.getData('text/plain'));
    if (!it) return;
    const patch = { due_date: dayS };
    if (it.start_date && it.due_date) patch.start_date = addDays(it.start_date, diff(dayS, it.due_date));
    onUpdate(it.id, patch);
  };
  const pill = (it) => (
    <div key={it.id} className={'cal-pill' + (isOverdue(it) ? ' late' : '')} style={{ background: st(it).color }} draggable
      onDragStart={(e) => e.dataTransfer.setData('text/plain', it.id)} onClick={() => onOpen(it.id)} title={it.name}>{it.name}</div>
  );
  return (
    <div className="cal">
      <div className="cal-head">
        <button className="icon-btn" onClick={() => setMonth(new Date(month.getFullYear(), month.getMonth() - 1, 1))} aria-label="Mes anterior"><ChevronLeft size={18} /></button>
        <b className="cal-title">{MONTH.format(month)}</b>
        <button className="icon-btn" onClick={() => setMonth(new Date(month.getFullYear(), month.getMonth() + 1, 1))} aria-label="Mes siguiente"><ChevronRight size={18} /></button>
        <button className="btn small" onClick={() => { const d = new Date(); d.setDate(1); setMonth(d); }}>Hoy</button>
      </div>
      <div className="cal-grid">
        {['lun', 'mar', 'mié', 'jue', 'vie', 'sáb', 'dom'].map((d) => <div key={d} className="cal-dow">{d}</div>)}
        {days.map((d) => {
          const s = ymd(d);
          const list = byDay[s] || [];
          return (
            <div key={s} className={'cal-day' + (d.getMonth() !== month.getMonth() ? ' out' : '') + (s === todayS() ? ' today' : '')}
              onDragOver={(e) => e.preventDefault()} onDrop={(e) => drop(e, s)}>
              <div className="cal-num">{d.getDate()}</div>
              {list.map(pill)}
            </div>
          );
        })}
      </div>
      {undated.length > 0 && (
        <div className="cal-undated"><b>Sin fecha ({undated.length})</b> — arrástralos a un día del calendario
          <div className="cal-un-list">{undated.map(pill)}</div>
        </div>
      )}
    </div>
  );
}

const DW = 30;
export function GanttView({ items, columns, onOpen, onUpdate }) {
  const st = statusOf(columns);
  const dated = items.filter((it) => it.start_date || it.due_date)
    .map((it) => ({ it, s: it.start_date || it.due_date, e: it.due_date || it.start_date }))
    .sort((a, b) => (a.s < b.s ? -1 : 1));
  const undated = items.length - dated.length;
  const [drag, setDrag] = useState(null);
  const startX = useRef(0);
  if (!dated.length) return <div className="empty">Ningún elemento tiene fechas. Agrega una fecha límite o un cronograma para verlos aquí.</div>;
  const t = todayS();
  const min = addDays([t, ...dated.map((x) => x.s)].sort()[0], -3);
  const maxRaw = [t, ...dated.map((x) => x.e)].sort().slice(-1)[0];
  const span = Math.max(30, diff(maxRaw, min) + 10);
  const dayList = Array.from({ length: span }, (_, i) => addDays(min, i));
  const months = [];
  dayList.forEach((d, i) => {
    const key = d.slice(0, 7);
    if (!months.length || months[months.length - 1].key !== key) months.push({ key, from: i, n: 0, label: MON.format(parseDate(d)) });
    months[months.length - 1].n += 1;
  });

  const begin = (e, row, mode) => {
    e.stopPropagation();
    startX.current = e.clientX;
    setDrag({ id: row.it.id, mode, dx: 0 });
    const move = (ev) => setDrag((d) => (d ? { ...d, dx: Math.round((ev.clientX - startX.current) / DW) } : d));
    const up = (ev) => {
      const dd = Math.round((ev.clientX - startX.current) / DW);
      window.removeEventListener('mousemove', move);
      window.removeEventListener('mouseup', up);
      setDrag(null);
      if (!dd) return onOpen(row.it.id);
      if (mode === 'move') {
        const patch = { due_date: addDays(row.e, dd) };
        if (row.it.start_date) patch.start_date = addDays(row.it.start_date, dd);
        onUpdate(row.it.id, patch);
      } else {
        const ne = addDays(row.e, dd);
        onUpdate(row.it.id, { due_date: ne < row.s ? row.s : ne });
      }
    };
    window.addEventListener('mousemove', move);
    window.addEventListener('mouseup', up);
  };

  return (
    <div className="gantt">
      <div className="g-scroll">
        <div className="g-inner" style={{ width: 220 + span * DW }}>
          <div className="g-row g-head">
            <div className="g-name" />
            <div className="g-months">{months.map((m) => <div key={m.key} style={{ left: m.from * DW, width: m.n * DW }}>{m.label}</div>)}</div>
          </div>
          <div className="g-row g-head g-days">
            <div className="g-name" />
            <div className="g-track">{dayList.map((d, i) => <span key={d} className={d === t ? 'today' : ''} style={{ left: i * DW, width: DW }}>{parseDate(d).getDate()}</span>)}</div>
          </div>
          {dated.map((row) => {
            const shift = drag && drag.id === row.it.id ? drag.dx : 0;
            const sIdx = diff(row.s, min) + (drag?.id === row.it.id && drag.mode === 'move' ? shift : 0);
            const len = diff(row.e, row.s) + 1 + (drag?.id === row.it.id && drag.mode === 'resize' ? shift : 0);
            return (
              <div key={row.it.id} className="g-row">
                <div className="g-name" title={row.it.name} onClick={() => onOpen(row.it.id)}>{row.it.name}</div>
                <div className="g-track">
                  <i className="g-today" style={{ left: diff(t, min) * DW + DW / 2 }} />
                  <div className={'g-bar' + (isOverdue(row.it) ? ' late' : '')} style={{ left: sIdx * DW, width: Math.max(1, len) * DW - 4, background: st(row.it).color }}
                    onMouseDown={(e) => begin(e, row, 'move')}>
                    <span>{st(row.it).label}</span>
                    <b className="g-grip" onMouseDown={(e) => begin(e, row, 'resize')} />
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>
      {undated > 0 && <div className="muted g-foot">{undated} elemento(s) sin fechas no se muestran.</div>}
    </div>
  );
}

const Bars = ({ data, total }) => (
  <div className="rp-bars">
    {data.map((d) => (
      <div key={d.label} className="rp-bar-row">
        <span className="rp-l" title={d.label}>{d.label}</span>
        <div className="rp-b"><span style={{ width: `${total ? (d.n / total) * 100 : 0}%`, background: d.color || '#579bfc' }} /></div>
        <span className="rp-n">{d.n}</span>
      </div>
    ))}
    {data.length === 0 && <div className="muted">Sin datos</div>}
  </div>
);

export function ReportView({ items, columns, members, groups }) {
  const st = statusOf(columns);
  const total = items.length;
  const done = items.filter((i) => i.status === 'hecho' || /hecho|listo|terminad/i.test(st(i).label)).length;
  const late = items.filter((i) => isOverdue(i)).length;
  const noOwner = items.filter((i) => !i.assignee_id && !(i.status === 'hecho')).length;
  const t = todayS();
  const soon = items.filter((i) => i.due_date && i.due_date >= t && i.due_date <= addDays(t, 7) && i.status !== 'hecho').length;

  const byStatus = useMemo(() => {
    const m = {};
    items.forEach((i) => { const s = st(i); m[s.label] = m[s.label] || { label: s.label, color: s.color, n: 0 }; m[s.label].n += 1; });
    return Object.values(m).sort((a, b) => b.n - a.n);
  }, [items]); // eslint-disable-line
  const byPerson = useMemo(() => {
    const m = {};
    items.forEach((i) => {
      const p = members.find((x) => x.id === i.assignee_id);
      const k = p ? p.full_name || p.email : 'Sin asignar';
      m[k] = m[k] || { label: k, done: 0, open: 0, late: 0 };
      if (i.status === 'hecho') m[k].done += 1; else if (isOverdue(i)) m[k].late += 1; else m[k].open += 1;
    });
    return Object.values(m).sort((a, b) => b.done + b.open + b.late - (a.done + a.open + a.late));
  }, [items, members]);
  const byGroup = groups.map((g) => ({ label: g.name, color: g.color, n: items.filter((i) => i.group_id === g.id).length })).filter((g) => g.n);
  const weeks = Array.from({ length: 6 }, (_, w) => {
    const from = addDays(t, w * 7), to = addDays(t, w * 7 + 6);
    return { label: w === 0 ? 'Esta semana' : `Semana +${w}`, color: '#a25ddc', n: items.filter((i) => i.due_date && i.due_date >= from && i.due_date <= to && i.status !== 'hecho').length };
  });
  const maxP = Math.max(1, ...byPerson.map((p) => p.done + p.open + p.late));

  return (
    <div className="report">
      <div className="rp-kpis">
        <div className="rp-kpi"><b>{total}</b><span>Elementos</span></div>
        <div className="rp-kpi ok"><b>{done}</b><span>Terminados{total ? ` · ${Math.round((done / total) * 100)}%` : ''}</span></div>
        <div className="rp-kpi bad"><b>{late}</b><span>Atrasados</span></div>
        <div className="rp-kpi"><b>{soon}</b><span>Vencen en 7 días</span></div>
        <div className="rp-kpi"><b>{noOwner}</b><span>Sin responsable</span></div>
      </div>
      <div className="rp-grid">
        <section><h4>Por estado</h4><Bars data={byStatus} total={total} /></section>
        <section><h4>Por persona</h4>
          <div className="rp-bars">
            {byPerson.map((p) => (
              <div key={p.label} className="rp-bar-row">
                <span className="rp-l" title={p.label}>{p.label}</span>
                <div className="rp-b stack" style={{ width: `${((p.done + p.open + p.late) / maxP) * 100}%` }}>
                  <span style={{ flex: p.done, background: '#00c875' }} title="Terminadas" />
                  <span style={{ flex: p.open, background: '#579bfc' }} title="En curso" />
                  <span style={{ flex: p.late, background: '#df2f4a' }} title="Atrasadas" />
                </div>
                <span className="rp-n">{p.done + p.open + p.late}</span>
              </div>
            ))}
          </div>
          <div className="rp-legend"><i style={{ background: '#00c875' }} />Terminadas <i style={{ background: '#579bfc' }} />En curso <i style={{ background: '#df2f4a' }} />Atrasadas</div>
        </section>
        <section><h4>Por grupo</h4><Bars data={byGroup} total={total} /></section>
        <section><h4>Vencimientos próximas semanas</h4><Bars data={weeks} total={Math.max(1, ...weeks.map((w) => w.n))} /></section>
      </div>
    </div>
  );
}
