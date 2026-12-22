import { useEffect, useState } from 'react';
import { Trash2 } from 'lucide-react';
import { supabase } from './supabase.js';
import { Avatar, Modal, useApp } from './ui.jsx';
import { askConfirm } from './dialogs.jsx';
import './styles3.css';

export const ROLES = [
  { id: 'admin', label: 'Administrador', hint: 'Todo, incluido invitar y automatizar' },
  { id: 'editor', label: 'Editor', hint: 'Crea y edita elementos' },
  { id: 'viewer', label: 'Solo ver', hint: 'Puede leer, no cambiar nada' },
];

export default function MembersModal({ board, isAdmin, onClose }) {
  const { notify } = useApp();
  const [owner, setOwner] = useState(null);
  const [rows, setRows] = useState([]);
  const [email, setEmail] = useState('');
  const [role, setRole] = useState('editor');

  const load = async () => {
    const [o, m] = await Promise.all([
      supabase.from('profiles').select('id,email,full_name').eq('id', board.owner_id).maybeSingle(),
      supabase.from('board_members').select('user_id, role, profiles(id,email,full_name)').eq('board_id', board.id),
    ]);
    setOwner(o.data || null);
    if (m.error) notify(m.error.message, 'error');
    setRows(m.data || []);
  };
  useEffect(() => { load(); }, [board.id]); // eslint-disable-line

  const invite = async (e) => {
    e.preventDefault();
    const { error } = await supabase.rpc('add_board_member_by_email', { p_board: board.id, p_email: email, p_role: role });
    if (error) return notify(error.message, 'error');
    notify('Listo: ya tiene acceso al tablero', 'ok');
    setEmail('');
    load();
  };
  const change = async (r, next) => {
    setRows((a) => a.map((x) => (x.user_id === r.user_id ? { ...x, role: next } : x)));
    const { error } = await supabase.from('board_members').update({ role: next }).eq('board_id', board.id).eq('user_id', r.user_id);
    if (error) { notify(error.message, 'error'); load(); }
  };
  const remove = async (r) => {
    if (!(await askConfirm(`¿Quitar a ${r.profiles?.full_name || r.profiles?.email} del tablero?`, { ok: 'Quitar', danger: true }))) return;
    setRows((a) => a.filter((x) => x.user_id !== r.user_id));
    const { error } = await supabase.from('board_members').delete().eq('board_id', board.id).eq('user_id', r.user_id);
    if (error) { notify(error.message, 'error'); load(); }
  };

  return (
    <Modal title={`Miembros · ${board.name}`} onClose={onClose}>
      <div className="auto-wrap">
        {isAdmin && (
          <form className="auto-build" onSubmit={invite}>
            <input className="le-input" type="email" required placeholder="correo@empresa.com" value={email} onChange={(e) => setEmail(e.target.value)} />
            <select className="sel" value={role} onChange={(e) => setRole(e.target.value)}>
              {ROLES.map((r) => <option key={r.id} value={r.id}>{r.label}</option>)}
            </select>
            <button className="btn primary">Invitar</button>
          </form>
        )}
        <div className="mem-list">
          {owner && (
            <div className="mem-row">
              <Avatar person={owner} size={30} />
              <div className="mem-who"><b>{owner.full_name || owner.email}</b><span>{owner.email}</span></div>
              <span className="mem-role fixed">Dueño · Administrador</span>
            </div>
          )}
          {rows.map((r) => (
            <div key={r.user_id} className="mem-row">
              <Avatar person={r.profiles} size={30} />
              <div className="mem-who"><b>{r.profiles?.full_name || r.profiles?.email}</b><span>{r.profiles?.email}</span></div>
              {isAdmin ? (
                <>
                  <select className="sel" value={r.role} onChange={(e) => change(r, e.target.value)}>
                    {ROLES.map((x) => <option key={x.id} value={x.id}>{x.label}</option>)}
                  </select>
                  <button className="icon-btn" onClick={() => remove(r)} aria-label="Quitar"><Trash2 size={15} /></button>
                </>
              ) : <span className="mem-role fixed">{ROLES.find((x) => x.id === r.role)?.label}</span>}
            </div>
          ))}
        </div>
        <p className="muted auto-note">{ROLES.map((r) => `${r.label}: ${r.hint}.`).join(' ')}</p>
      </div>
    </Modal>
  );
}
