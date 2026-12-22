import { useCallback, useEffect, useState } from 'react';
import { Play, Plus, Square, Trash2 } from 'lucide-react';
import { supabase } from './supabase.js';
import { useApp } from './ui.jsx';
import { askConfirm } from './dialogs.jsx';

export const RECUR = { '': 'No se repite', daily: 'Cada día', weekly: 'Cada semana', biweekly: 'Cada 2 semanas', monthly: 'Cada mes' };

export function Recurrence({ item, api }) {
  return (
    <div className="px-sec">
      <h4>Repetir</h4>
      <select className="sel" value={item.recurrence || ''} onChange={(e) => api.updateItem(item.id, { recurrence: e.target.value || null })}>
        {Object.entries(RECUR).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
      </select>
      <p className="muted auto-note">Al marcarla como «Hecho», se crea sola la siguiente con la fecha movida.</p>
    </div>
  );
}

export function Checklist({ item, api }) {
  const list = Array.isArray(item.checklist) ? item.checklist : [];
  const [t, setT] = useState('');
  const save = (next) => api.updateItem(item.id, { checklist: next });
  const done = list.filter((c) => c.done).length;
  const add = () => {
    const s = t.trim();
    if (!s) return;
    save([...list, { id: Math.random().toString(36).slice(2, 9), text: s, done: false }]);
    setT('');
  };
  return (
    <div className="px-sec">
      <h4>Checklist {list.length > 0 && <span className="muted">{done}/{list.length}</span>}</h4>
      {list.length > 0 && <div className="cl-bar"><span style={{ width: `${(done / list.length) * 100}%` }} /></div>}
      {list.map((c) => (
        <div key={c.id} className={'cl-row' + (c.done ? ' done' : '')}>
          <input type="checkbox" checked={!!c.done} onChange={() => save(list.map((x) => (x.id === c.id ? { ...x, done: !x.done } : x)))} />
          <span>{c.text}</span>
          <button className="icon-btn del" onClick={() => save(list.filter((x) => x.id !== c.id))} aria-label="Quitar"><Trash2 size={14} /></button>
        </div>
      ))}
      <div className="cl-add">
        <input className="le-input" placeholder="Agregar paso…" value={t} onChange={(e) => setT(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && add()} />
        <button className="btn small" onClick={add}><Plus size={14} /></button>
      </div>
    </div>
  );
}

const fmtDur = (s) => {
  s = Math.max(0, Math.round(s));
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), x = s % 60;
  return h ? `${h} h ${String(m).padStart(2, '0')} min` : m ? `${m} min ${String(x).padStart(2, '0')} s` : `${x} s`;
};

export function TimeTracker({ item }) {
  const { me, notify } = useApp();
  const [rows, setRows] = useState([]);
  const [tick, setTick] = useState(0);
  const [mins, setMins] = useState('');

  const load = useCallback(async () => {
    const { data, error } = await supabase.from('time_entries').select('*').eq('item_id', item.id).order('started_at', { ascending: false });
    if (error) notify(error.message, 'error'); else setRows(data || []);
  }, [item.id, notify]);
  useEffect(() => { load(); }, [load]);
  const mine = rows.find((r) => r.user_id === me.id && !r.ended_at);
  useEffect(() => {
    if (!mine) return undefined;
    const t = setInterval(() => setTick((n) => n + 1), 1000);
    return () => clearInterval(t);
  }, [mine?.id]); // eslint-disable-line

  const secs = (r) => ((r.ended_at ? new Date(r.ended_at) : new Date()) - new Date(r.started_at)) / 1000;
  const total = rows.reduce((s, r) => s + secs(r), 0) + 0 * tick;
  const start = async () => { const { error } = await supabase.from('time_entries').insert({ item_id: item.id }); if (error) notify(error.message, 'error'); load(); };
  const stop = async () => { const { error } = await supabase.from('time_entries').update({ ended_at: new Date().toISOString() }).eq('id', mine.id); if (error) notify(error.message, 'error'); load(); };
  const addManual = async () => {
    const m = parseFloat(String(mins).replace(',', '.'));
    if (!m || m <= 0) return;
    const end = new Date();
    const { error } = await supabase.from('time_entries').insert({ item_id: item.id, started_at: new Date(end - m * 60000).toISOString(), ended_at: end.toISOString(), note: 'manual' });
    if (error) notify(error.message, 'error');
    setMins('');
    load();
  };
  const del = async (r) => { if (!(await askConfirm('¿Eliminar este registro de tiempo?', { ok: 'Eliminar', danger: true }))) return; const { error } = await supabase.from('time_entries').delete().eq('id', r.id); if (error) notify(error.message, 'error'); load(); };

  return (
    <div className="px-sec">
      <h4>Tiempo registrado <span className="muted">{fmtDur(total)}</span></h4>
      <div className="cl-add">
        {mine
          ? <button className="btn small" onClick={stop}><Square size={13} /> Detener · {fmtDur(secs(mine))}</button>
          : <button className="btn small primary" onClick={start}><Play size={13} /> Iniciar</button>}
        <input className="le-input" style={{ maxWidth: 110 }} placeholder="minutos" value={mins} onChange={(e) => setMins(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && addManual()} />
        <button className="btn small" onClick={addManual}>Añadir</button>
      </div>
      {rows.filter((r) => r.ended_at).slice(0, 6).map((r) => (
        <div key={r.id} className="cl-row">
          <span>{new Date(r.started_at).toLocaleDateString('es', { day: 'numeric', month: 'short' })} · {fmtDur(secs(r))}{r.note === 'manual' ? ' (manual)' : ''}</span>
          {r.user_id === me.id && <button className="icon-btn del" onClick={() => del(r)} aria-label="Quitar"><Trash2 size={14} /></button>}
        </div>
      ))}
    </div>
  );
}
