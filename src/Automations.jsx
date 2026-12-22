import { useEffect, useState } from 'react';
import { Trash2, Zap } from 'lucide-react';
import { supabase } from './supabase.js';
import { Modal, useApp } from './ui.jsx';
import './styles3.css';

const TRIGGERS = [
  { id: 'status_is', label: 'Cuando el estado sea', needs: 'status' },
  { id: 'priority_is', label: 'Cuando la prioridad sea', needs: 'priority' },
  { id: 'item_created', label: 'Cuando se cree un elemento', needs: null },
];
const ACTIONS = [
  { id: 'move_group', label: 'mover al grupo', needs: 'group' },
  { id: 'set_status', label: 'cambiar el estado a', needs: 'status' },
  { id: 'set_priority', label: 'cambiar la prioridad a', needs: 'priority' },
  { id: 'notify_assignee', label: 'avisar al responsable por correo', needs: null },
];

const RECIPES = [
  { name: 'Al terminar, mover a «Tareas terminadas»', trigger: 'status_is', trigger_value: 'hecho', action: 'move_group', action_value: 'Tareas terminadas' },
  { name: 'Al terminar, avisar al responsable', trigger: 'status_is', trigger_value: 'hecho', action: 'notify_assignee', action_value: 'La tarea se marcó como terminada' },
  { name: 'Si queda bloqueada, avisar al responsable', trigger: 'status_is', trigger_value: 'bloqueado', action: 'notify_assignee', action_value: 'La tarea quedó bloqueada' },
  { name: 'Si la prioridad es Crítica, avisar al responsable', trigger: 'priority_is', trigger_value: 'critica', action: 'notify_assignee', action_value: 'Tarea con prioridad crítica' },
  { name: 'Al crear un elemento, estado «Sin empezar»', trigger: 'item_created', trigger_value: null, action: 'set_status', action_value: 'pendiente' },
];

export default function Automations({ board, onClose }) {
  const { notify } = useApp();
  const [rows, setRows] = useState([]);
  const [labels, setLabels] = useState({ status: [], priority: [] });
  const [groups, setGroups] = useState([]);
  const [t, setT] = useState('status_is');
  const [tv, setTv] = useState('');
  const [a, setA] = useState('move_group');
  const [av, setAv] = useState('');

  const load = async () => {
    const [r, c, g] = await Promise.all([
      supabase.from('automations').select('*').eq('board_id', board.id).order('created_at'),
      supabase.from('board_columns').select('field,settings').eq('board_id', board.id).in('field', ['status', 'priority']),
      supabase.from('groups').select('id,name').eq('board_id', board.id).order('position'),
    ]);
    if (r.error) return notify(r.error.message, 'error');
    setRows(r.data || []);
    const L = { status: [], priority: [] };
    (c.data || []).forEach((x) => { L[x.field] = x.settings?.labels || []; });
    setLabels(L);
    setGroups(g.data || []);
  };
  useEffect(() => { load(); }, [board.id]); // eslint-disable-line

  const tdef = TRIGGERS.find((x) => x.id === t);
  const adef = ACTIONS.find((x) => x.id === a);
  const labelOf = (kind, id) => (labels[kind] || []).find((l) => l.id === id)?.label || id;

  const describe = (r) => {
    const tr = TRIGGERS.find((x) => x.id === r.trigger);
    const ac = ACTIONS.find((x) => x.id === r.action);
    const left = tr.needs ? `${tr.label} «${labelOf(tr.needs, r.trigger_value)}»` : tr.label;
    const right = ac.needs === 'group' ? `${ac.label} «${r.action_value}»` : ac.needs ? `${ac.label} «${labelOf(ac.needs, r.action_value)}»` : ac.label;
    return `${left}, ${right}`;
  };

  const insert = async (rec) => {
    const { error } = await supabase.from('automations').insert({ board_id: board.id, ...rec });
    if (error) return notify(error.message, 'error');
    notify('Automatización activada', 'ok');
    load();
  };
  const add = () => {
    if (tdef.needs && !tv) return notify('Elige el valor del disparador', 'error');
    if (adef.needs && !av.trim()) return notify('Elige qué debe hacer la acción', 'error');
    insert({ name: null, trigger: t, trigger_value: tdef.needs ? tv : null, action: a, action_value: adef.needs || a === 'notify_assignee' ? (av || null) : null });
    setTv(''); setAv('');
  };
  const toggle = async (r) => {
    setRows((x) => x.map((y) => (y.id === r.id ? { ...y, enabled: !y.enabled } : y)));
    const { error } = await supabase.from('automations').update({ enabled: !r.enabled }).eq('id', r.id);
    if (error) { notify(error.message, 'error'); load(); }
  };
  const remove = async (r) => {
    setRows((x) => x.filter((y) => y.id !== r.id));
    const { error } = await supabase.from('automations').delete().eq('id', r.id);
    if (error) { notify(error.message, 'error'); load(); }
  };

  const pick = (kind, v, set) => (
    <select className="sel" value={v} onChange={(e) => set(e.target.value)}>
      <option value="">Elige…</option>
      {(labels[kind] || []).map((l) => <option key={l.id} value={l.id}>{l.label}</option>)}
    </select>
  );

  return (
    <Modal title={`Automatizar · ${board.name}`} onClose={onClose}>
      <div className="auto-wrap">
        <div className="auto-sec">Recetas rápidas</div>
        <div className="auto-recipes">
          {RECIPES.map((r) => (
            <button key={r.name} className="recipe" onClick={() => insert(r)}><Zap size={14} /> {r.name}</button>
          ))}
        </div>

        <div className="auto-sec">Crear la tuya</div>
        <div className="auto-build">
          <select className="sel" value={t} onChange={(e) => { setT(e.target.value); setTv(''); }}>
            {TRIGGERS.map((x) => <option key={x.id} value={x.id}>{x.label}</option>)}
          </select>
          {tdef.needs && pick(tdef.needs, tv, setTv)}
          <span className="auto-then">entonces</span>
          <select className="sel" value={a} onChange={(e) => { setA(e.target.value); setAv(''); }}>
            {ACTIONS.map((x) => <option key={x.id} value={x.id}>{x.label}</option>)}
          </select>
          {adef.needs === 'group' && (
            <>
              <input className="le-input" list="auto-groups" placeholder="Nombre del grupo (se crea si no existe)" value={av} onChange={(e) => setAv(e.target.value)} />
              <datalist id="auto-groups">{groups.map((g) => <option key={g.id} value={g.name} />)}</datalist>
            </>
          )}
          {adef.needs && adef.needs !== 'group' && pick(adef.needs, av, setAv)}
          {a === 'notify_assignee' && <input className="le-input" placeholder="Mensaje del correo (opcional)" value={av} onChange={(e) => setAv(e.target.value)} />}
          <button className="btn primary" onClick={add}>Activar</button>
        </div>

        <div className="auto-sec">Activas en este tablero ({rows.length})</div>
        {rows.length === 0 && <div className="muted">Aún no hay automatizaciones.</div>}
        {rows.map((r) => (
          <div key={r.id} className={'auto-row' + (r.enabled ? '' : ' off')}>
            <input type="checkbox" checked={r.enabled} onChange={() => toggle(r)} aria-label="Activar o pausar" />
            <span className="auto-text">{r.name || describe(r)}</span>
            <button className="icon-btn" onClick={() => remove(r)} aria-label="Eliminar"><Trash2 size={15} /></button>
          </div>
        ))}
        <p className="muted auto-note">Se ejecutan en el servidor: funcionan aunque nadie tenga el tablero abierto, también cuando el cambio lo hace Claude o una importación.</p>
      </div>
    </Modal>
  );
}
