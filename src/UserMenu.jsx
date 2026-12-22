import { useEffect, useState } from 'react';
import {
  Archive, BellOff, ShieldCheck, ChevronDown, ChevronRight, CircleHelp, Keyboard, LogOut, Moon, Plug, Settings, Smartphone, Sun, Trash2, Undo2, User, UserPlus, Users,
} from 'lucide-react';
import { supabase } from './supabase.js';
import { Avatar, Modal, useApp } from './ui.jsx';
import { askConfirm } from './dialogs.jsx';
import { SupportSection } from './support.jsx';
import './styles4.css';

export const PRESENCE = [
  { id: 'dnd', label: 'No molestar', color: '#df2f4a', hint: 'No recibes correos; los avisos llegan a la campanita.' },
  { id: 'active', label: 'Activo', color: '#00c875', hint: 'Recibes todos los avisos.' },
  { id: 'away', label: 'Ausente', color: '#fdab3d', hint: 'Recibes avisos, pero los demás ven que no estás.' },
];
const presenceOf = (id) => PRESENCE.find((p) => p.id === id) || PRESENCE[1];
const dfmt = new Intl.DateTimeFormat('es', { day: 'numeric', month: 'short', year: 'numeric' });
const daysLeft = (d) => Math.max(0, 30 - Math.floor((Date.now() - new Date(d).getTime()) / 86400000));

function ProfileModal({ me, onMe, onClose }) {
  const { notify } = useApp();
  const [name, setName] = useState(me.full_name || '');
  const [busy, setBusy] = useState(false);
  const save = async () => {
    const n = name.trim();
    if (!n) return notify('Escribe tu nombre', 'error');
    setBusy(true);
    const { error } = await supabase.from('profiles').update({ full_name: n }).eq('id', me.id);
    setBusy(false);
    if (error) return notify(error.message, 'error');
    onMe({ full_name: n });
    notify('Perfil actualizado', 'ok');
    onClose();
  };
  return (
    <Modal title="Mi perfil" onClose={onClose}>
      <div className="um-profile">
        <Avatar person={{ ...me, full_name: name || me.full_name }} size={64} />
        <label className="fld">Nombre
          <input className="le-input" value={name} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && save()} />
        </label>
        <label className="fld">Correo
          <input className="le-input" value={me.email || ''} disabled />
        </label>
        <div className="muted um-note">El nombre se ve en comentarios, menciones y correos que envía Flowboard.</div>
        <div className="le-foot">
          <button className="btn" onClick={onClose}>Cancelar</button>
          <button className="btn primary" disabled={busy} onClick={save}>Guardar</button>
        </div>
      </div>
    </Modal>
  );
}

function TrashModal({ me, boards, onChanged, onClose }) {
  const { notify } = useApp();
  const list = boards.filter((b) => b.deleted_at).sort((a, b) => (a.deleted_at < b.deleted_at ? 1 : -1));
  const restore = async (b) => {
    const { error } = await supabase.from('boards').update({ deleted_at: null }).eq('id', b.id);
    if (error) return notify(error.message, 'error');
    notify(`"${b.name}" restaurado`, 'ok');
    onChanged();
  };
  const purge = async (b) => {
    if (!(await askConfirm(`¿Eliminar "${b.name}" para siempre? No se puede deshacer.`, { ok: 'Eliminar', danger: true }))) return;
    const { error } = await supabase.from('boards').delete().eq('id', b.id);
    if (error) return notify(error.message, 'error');
    onChanged();
  };
  return (
    <Modal title="Papelera" onClose={onClose}>
      <div className="um-list">
        <p className="muted um-note">Los tableros eliminados se guardan 30 días y luego se borran solos. Las tareas sueltas que borras no pasan por aquí: se eliminan al instante.</p>
        {list.length === 0 && <div className="muted um-empty">La papelera está vacía.</div>}
        {list.map((b) => (
          <div key={b.id} className="um-row">
            <div className="um-row-main"><b>{b.name}</b><span>Eliminado el {dfmt.format(new Date(b.deleted_at))} · quedan {daysLeft(b.deleted_at)} días</span></div>
            <button className="btn small" onClick={() => restore(b)}><Undo2 size={14} /> Restaurar</button>
            {b.owner_id === me.id && <button className="btn small danger" onClick={() => purge(b)}>Eliminar ya</button>}
          </div>
        ))}
      </div>
    </Modal>
  );
}

function ArchiveModal({ boards, onChanged, onClose }) {
  const { notify } = useApp();
  const list = boards.filter((b) => b.archived_at && !b.deleted_at);
  const restore = async (b) => {
    const { error } = await supabase.from('boards').update({ archived_at: null }).eq('id', b.id);
    if (error) return notify(error.message, 'error');
    notify(`"${b.name}" vuelve a la lista de tableros`, 'ok');
    onChanged();
  };
  return (
    <Modal title="Archivo" onClose={onClose}>
      <div className="um-list">
        <p className="muted um-note">Los tableros archivados salen del menú lateral pero conservan todo su contenido.</p>
        {list.length === 0 && <div className="muted um-empty">No tienes tableros archivados.</div>}
        {list.map((b) => (
          <div key={b.id} className="um-row">
            <div className="um-row-main"><b>{b.name}</b><span>Archivado el {dfmt.format(new Date(b.archived_at))}</span></div>
            <button className="btn small" onClick={() => restore(b)}><Undo2 size={14} /> Desarchivar</button>
          </div>
        ))}
      </div>
    </Modal>
  );
}

const KEYS = [
  ['/', 'Ir al buscador de tableros'],
  ['?', 'Mostrar esta lista de atajos'],
  ['Esc', 'Cerrar el menú o una ventana'],
  ['Ctrl / ⌘ + Enter', 'Enviar una actualización en el panel de una tarea'],
  ['Enter', 'Guardar un nombre o campo que estás editando'],
];

function ShortcutsModal({ onClose }) {
  return (
    <Modal title="Atajos de teclado" onClose={onClose}>
      <div className="um-keys">
        {KEYS.map(([k, t]) => <div key={k} className="um-key-row"><kbd>{k}</kbd><span>{t}</span></div>)}
        <p className="muted um-note">Los atajos de una sola tecla no funcionan mientras escribes en un campo.</p>
      </div>
    </Modal>
  );
}

function HelpModal({ onClose, onShortcuts }) {
  return (
    <Modal title="Obtener ayuda" onClose={onClose}>
      <div className="um-help">
        <h4>Primeros pasos</h4>
        <ul>
          <li><b>Tableros:</b> crea uno desde el menú lateral o importa un Excel de monday.</li>
          <li><b>Vistas:</b> arriba del tablero, el «+» agrega Kanban, Calendario, Gantt, Reportes o Documento.</li>
          <li><b>Tareas:</b> el globo de cada fila abre el panel con actualizaciones, archivos, plan (checklist, tiempo, repetición) y actividad.</li>
          <li><b>Equipo:</b> «Administración» → Miembros y roles (administrador, editor o solo lectura).</li>
          <li><b>Avisos:</b> te llegan por la campanita y por correo. «No molestar» pausa solo el correo.</li>
          <li><b>Claude:</b> «Apps y conexiones» muestra cómo conectar Claude a tus tableros.</li>
        </ul>
        <button className="btn small" onClick={() => { onClose(); onShortcuts(); }}><Keyboard size={14} /> Ver atajos</button>
        <SupportSection />
      </div>
    </Modal>
  );
}

function MobileModal({ onClose }) {
  return (
    <Modal title="Flowboard en tu celular" onClose={onClose}>
      <div className="um-help">
        <p>Todavía no hay una app en las tiendas, pero puedes tener un acceso directo como si lo fuera:</p>
        <ol>
          <li>Abre <b>{window.location.origin}</b> en el navegador del celular.</li>
          <li><b>iPhone (Safari):</b> Compartir → Agregar a pantalla de inicio.</li>
          <li><b>Android (Chrome):</b> menú ⋮ → Agregar a la pantalla de inicio.</li>
        </ol>
        <p className="muted um-note">La pantalla se adapta al celular, aunque algunas vistas (Gantt, tablas anchas) se usan mejor en computadora.</p>
      </div>
    </Modal>
  );
}


export default function UserMenu({ me, onMe, current, role, acct = 'member', boards, onBoardsChanged, onOpenMembers, onOpenConnect, onOpenRoles, dark, onToggleTheme }) {
  const { notify } = useApp();
  const [open, setOpen] = useState(false);
  const [themeOpen, setThemeOpen] = useState(false);
  const [modal, setModal] = useState(null);
  const pr = presenceOf(me.presence);

  const close = () => { setOpen(false); setThemeOpen(false); };
  const go = (m) => { close(); setModal(m); };

  useEffect(() => {
    const key = (e) => {
      if (e.key === 'Escape') { setOpen(false); setThemeOpen(false); setModal(null); return; }
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const t = e.target;
      if (t && (/^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName) || t.isContentEditable)) return;
      if (e.key === '?') { e.preventDefault(); setOpen(false); setModal('shortcuts'); }
      if (e.key === '/') { const i = document.querySelector('.side-search input'); if (i) { e.preventDefault(); i.focus(); } }
    };
    document.addEventListener('keydown', key);
    return () => document.removeEventListener('keydown', key);
  }, []);

  const setPresence = async (id) => {
    if (id === me.presence) return;
    const prev = me.presence;
    onMe({ presence: id });
    const { error } = await supabase.from('profiles').update({ presence: id }).eq('id', me.id);
    if (error) { onMe({ presence: prev }); notify(error.message, 'error'); }
  };

  const canManage = acct === 'admin' || acct === 'supervisor';
  const isAdmin = (role === 'admin' || canManage) && !!current;
  const setTheme = (wantDark) => { if (wantDark !== dark) onToggleTheme(); setThemeOpen(false); };

  return (
    <>
      <button className="um-trigger" onClick={() => setOpen((o) => !o)} aria-haspopup="menu" aria-expanded={open} title="Menú de usuario">
        <span className="um-av"><Avatar person={me} size={30} /><i className="um-dot" style={{ background: pr.color }} /></span>
        <span className="who"><b>{me.full_name || me.email}</b><span>{me.email}</span></span>
        <ChevronDown size={16} className="um-chev" />
      </button>

      {open && (
        <>
          <div className="um-shade" onMouseDown={close} />
          <div className="um-pop" role="menu">
            <div className="um-top">
              <span className="logo-mark">✓</span><b>Flowboard</b>
              {canManage && <button className="btn primary small um-cta" onClick={() => { close(); onOpenConnect(); }}><Plug size={14} /> Conectar con Claude</button>}
            </div>

            <div className="um-cols">
              <div className="um-col">
                <div className="um-h">Cuenta</div>
                <button className="um-item" onClick={() => go('profile')}><User size={16} /> Mi perfil</button>
                {canManage && <button className="um-item" onClick={() => go('trash')}><Trash2 size={16} /> Papelera</button>}
                {canManage && <button className="um-item" onClick={() => go('archive')}><Archive size={16} /> Archivo</button>}
                {canManage && <button className="um-item" disabled={!isAdmin} title={isAdmin ? '' : 'Abre un tablero para administrarlo'} onClick={() => { close(); onOpenMembers(); }}><Settings size={16} /> Administración</button>}
                {acct === 'admin' && <button className="um-item" onClick={() => { close(); onOpenRoles(); }}><ShieldCheck size={16} /> Roles de cuenta</button>}
                {canManage && <button className="um-item" disabled title="Próximamente"><Users size={16} /> Equipos</button>}
                <button className="um-item" onClick={() => supabase.auth.signOut()}><LogOut size={16} /> Cerrar sesión</button>
              </div>
              <div className="um-col">
                <div className="um-h">Explorar</div>
                {canManage && <button className="um-item" onClick={() => { close(); onOpenConnect(); }}><Plug size={16} /> Apps y conexiones</button>}
                <button className="um-item" onClick={() => go('mobile')}><Smartphone size={16} /> App móvil</button>
                <button className="um-item" onClick={() => go('shortcuts')}><Keyboard size={16} /> Atajos</button>
                {canManage && <div className="um-sep" />}
                {canManage && <button className="um-item" disabled={!isAdmin} title={isAdmin ? '' : 'Abre un tablero para invitar'} onClick={() => { close(); onOpenMembers(); }}><UserPlus size={16} /> Invitar miembros</button>}
                <button className="um-item" onClick={() => go('help')}><CircleHelp size={16} /> Obtener ayuda</button>
                <button className="um-item" onClick={() => setThemeOpen((o) => !o)}>{dark ? <Moon size={16} /> : <Sun size={16} />} Cambiar tema <ChevronRight size={15} className={'um-arrow' + (themeOpen ? ' open' : '')} /></button>
                {themeOpen && (
                  <div className="um-sub">
                    <button className={'um-item' + (!dark ? ' on' : '')} onClick={() => setTheme(false)}><Sun size={15} /> Claro</button>
                    <button className={'um-item' + (dark ? ' on' : '')} onClick={() => setTheme(true)}><Moon size={15} /> Oscuro</button>
                  </div>
                )}
              </div>
            </div>

            <div className="um-status">
              <div className="um-h">Cambiar de estado</div>
              <div className="um-presence">
                {PRESENCE.map((p) => (
                  <button key={p.id} className={'um-pres' + (me.presence === p.id || (!me.presence && p.id === 'active') ? ' on' : '')} onClick={() => setPresence(p.id)} title={p.hint}>
                    {p.id === 'dnd' ? <BellOff size={15} /> : <i style={{ background: p.color }} />} {p.label}
                  </button>
                ))}
              </div>
              <div className="um-hint muted">{pr.hint}</div>
            </div>
          </div>
        </>
      )}

      {modal === 'profile' && <ProfileModal me={me} onMe={onMe} onClose={() => setModal(null)} />}
      {modal === 'trash' && <TrashModal me={me} boards={boards} onChanged={onBoardsChanged} onClose={() => setModal(null)} />}
      {modal === 'archive' && <ArchiveModal boards={boards} onChanged={onBoardsChanged} onClose={() => setModal(null)} />}
      {modal === 'shortcuts' && <ShortcutsModal onClose={() => setModal(null)} />}
      {modal === 'help' && <HelpModal onClose={() => setModal(null)} onShortcuts={() => setModal('shortcuts')} />}
      {modal === 'mobile' && <MobileModal onClose={() => setModal(null)} />}
    </>
  );
}
