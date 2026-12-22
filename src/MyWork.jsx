import { useEffect, useMemo, useState } from 'react';
import { supabase } from './supabase.js';
import { useApp } from './ui.jsx';
import { fmtDate, isOverdue } from './constants.js';
import './styles3.css';

const FALLBACK = [
  { id: 'pendiente', label: 'Sin empezar', color: '#c4c4c4' },
  { id: 'en_proceso', label: 'En curso', color: '#fdab3d' },
  { id: 'bloqueado', label: 'Bloqueado', color: '#df2f4a' },
  { id: 'hecho', label: 'Listo', color: '#00c875' },
];

export default function MyWork({ me, onOpenBoard }) {
  const { notify } = useApp();
  const [items, setItems] = useState([]);
  const [labelsBy, setLabelsBy] = useState({});
  const [hideDone, setHideDone] = useState(true);
  const [loading, setLoading] = useState(true);

  const load = async () => {
    const { data, error } = await supabase.from('items')
      .select('id,name,status,due_date,board_id,group_id,boards!inner(name,archived_at,deleted_at),groups(name,color)')
      .eq('assignee_id', me.id).is('parent_id', null).is('boards.deleted_at', null).is('boards.archived_at', null).order('due_date', { ascending: true, nullsFirst: false });
    if (error) { notify(error.message, 'error'); setLoading(false); return; }
    setItems(data || []);
    const ids = [...new Set((data || []).map((i) => i.board_id))];
    if (ids.length) {
      const c = await supabase.from('board_columns').select('board_id,settings').in('board_id', ids).eq('field', 'status');
      const m = {};
      (c.data || []).forEach((x) => { m[x.board_id] = x.settings?.labels; });
      setLabelsBy(m);
    }
    setLoading(false);
  };
  useEffect(() => { load(); }, [me.id]); // eslint-disable-line

  const setStatus = async (it, status) => {
    setItems((a) => a.map((x) => (x.id === it.id ? { ...x, status } : x)));
    const { error } = await supabase.from('items').update({ status }).eq('id', it.id);
    if (error) { notify(error.message, 'error'); load(); } else setTimeout(load, 400);
  };

  const shown = items.filter((i) => !hideDone || i.status !== 'hecho');
  const byBoard = useMemo(() => {
    const m = new Map();
    shown.forEach((i) => { if (!m.has(i.board_id)) m.set(i.board_id, { name: i.boards?.name || 'Tablero', rows: [] }); m.get(i.board_id).rows.push(i); });
    return [...m.entries()];
  }, [shown]);
  const late = shown.filter((i) => i.status !== 'hecho' && isOverdue(i)).length;

  return (
    <div className="board">
      <div className="board-main">
        <div className="board-head">
          <div className="board-title-row"><h1 className="board-title static">Mi trabajo</h1></div>
          <div className="board-desc static">Tareas que tienes asignadas en todos tus tableros.</div>
          <div className="mw-stats">
            <span><b>{loading ? '–' : shown.length}</b> pendientes</span>
            <span className={late ? 'late' : ''}><b>{loading ? '–' : late}</b> atrasadas</span>
            <label className="mw-check"><input type="checkbox" checked={hideDone} onChange={(e) => setHideDone(e.target.checked)} /> Ocultar terminadas</label>
          </div>
        </div>
        {loading ? <div className="empty">Cargando…</div> : byBoard.length === 0 ? (
          <div className="empty">No tienes tareas asignadas. 🎉</div>
        ) : (
          <div className="mw-list">
            {byBoard.map(([bid, b]) => (
              <section key={bid} className="mw-board">
                <button className="mw-bname" onClick={() => onOpenBoard(bid)}>{b.name}</button>
                {b.rows.map((it) => {
                  const labels = labelsBy[bid] || FALLBACK;
                  const cur = labels.find((l) => l.id === it.status);
                  return (
                    <div key={it.id} className="mw-row">
                      <span className="mw-dot" style={{ background: it.groups?.color || '#579bfc' }} />
                      <span className="mw-name" onClick={() => onOpenBoard(bid)}>{it.name}</span>
                      <span className="mw-group">{it.groups?.name}</span>
                      <span className={'mw-due' + (it.status !== 'hecho' && isOverdue(it) ? ' late' : '')}>{it.due_date ? fmtDate(it.due_date) : '—'}</span>
                      <select className="mw-status" style={{ background: cur?.color || '#797e93' }} value={it.status} onChange={(e) => setStatus(it, e.target.value)}>
                        {labels.map((l) => <option key={l.id} value={l.id}>{l.label}</option>)}
                      </select>
                    </div>
                  );
                })}
              </section>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
