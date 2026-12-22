import { useEffect, useMemo, useState } from 'react';
import { Plus, Search, Trash2, X } from 'lucide-react';
import { supabase } from './supabase.js';
import { Avatar, useApp } from './ui.jsx';
import { askConfirm } from './dialogs.jsx';
import './styles9.css';

export const ACCT_ROLES = [
  { id: 'admin', label: 'Administrador', hint: 'Gestiona todo y asigna roles' },
  { id: 'supervisor', label: 'Supervisor', hint: 'Ve y gestiona tableros, columnas, vistas y automatizaciones' },
  { id: 'member', label: 'Usuario', hint: 'Solo ve y edita elementos de los tableros' },
  { id: 'viewer', label: 'Espectador', hint: 'Solo lectura' },
];


const genPass = () => {
  const abc = 'abcdefghjkmnpqrstuvwxyzABCDEFGHJKMNPQRSTUVWXYZ23456789';
  const a = new Uint32Array(14);
  crypto.getRandomValues(a);
  return [...a].map((n) => abc[n % abc.length]).join('');
};

function NewUserForm({ onDone }) {
  const { notify } = useApp();
  const [mode, setMode] = useState('invite');
  const [email, setEmail] = useState('');
  const [name, setName] = useState('');
  const [role, setRole] = useState('member');
  const [pass, setPass] = useState('');
  const [busy, setBusy] = useState(false);
  const [created, setCreated] = useState(null);

  const submit = async () => {
    if (!email.trim()) return notify('Escribe el correo', 'error');
    if (mode === 'password' && pass.length < 10) return notify('La contraseña temporal necesita al menos 10 caracteres', 'error');
    setBusy(true);
    const { data, error } = await supabase.functions.invoke('admin-users', {
      body: { mode, email: email.trim(), full_name: name.trim(), role, password: mode === 'password' ? pass : undefined, redirect_to: window.location.origin },
    });
    setBusy(false);
    if (error) {
      let msg = error.message;
      try { const j = await error.context.json(); if (j?.error) msg = j.error; } catch { /* sin detalle */ }
      return notify(msg, 'error');
    }
    if (data?.error) return notify(data.error, 'error');
    setCreated({ email: email.trim(), mode, pass });
    setEmail(''); setName(''); setPass('');
    onDone();
  };

  return (
    <div className="nu-box">
      <div className="nu-tabs">
        <button className={mode === 'invite' ? 'on' : ''} onClick={() => { setMode('invite'); setCreated(null); }}>Invitar por correo</button>
        <button className={mode === 'password' ? 'on' : ''} onClick={() => { setMode('password'); setCreated(null); }}>Crear con contraseña temporal</button>
      </div>
      <div className="nu-grid">
        <input className="le-input" type="email" placeholder="Correo" value={email} onChange={(e) => setEmail(e.target.value)} />
        <input className="le-input" placeholder="Nombre (opcional)" value={name} onChange={(e) => setName(e.target.value)} />
        <select value={role} onChange={(e) => setRole(e.target.value)}>
          {ACCT_ROLES.map((r) => <option key={r.id} value={r.id}>{r.label}</option>)}
        </select>
        {mode === 'password' && (
          <div className="nu-pass">
            <input className="le-input" placeholder="Contraseña temporal (mín. 10)" value={pass} onChange={(e) => setPass(e.target.value)} autoComplete="off" />
            <button className="btn small" type="button" onClick={() => setPass(genPass())}>Generar</button>
          </div>
        )}
      </div>
      <div className="muted nu-note">
        {mode === 'invite'
          ? 'La persona recibe un correo con un enlace para elegir su propia contraseña.'
          : 'Entrega la contraseña por un canal privado y pide que la cambie al entrar. No uses contraseñas reales ni repetidas.'}
      </div>
      <button className="btn primary small" disabled={busy} onClick={submit}>{busy ? 'Creando…' : mode === 'invite' ? 'Enviar invitación' : 'Crear usuario'}</button>
      {created && (
        <div className="nu-ok">
          {created.mode === 'invite' ? <>Invitación enviada a <b>{created.email}</b>. Esa persona debe abrir el correo (revisa también spam) y <b>crear su clave</b>; hasta entonces figura como "Invitación pendiente".</> : (
            <>Usuario creado: <b>{created.email}</b> · contraseña temporal: <code>{created.pass}</code>
              <button className="btn small" onClick={() => navigator.clipboard?.writeText(created.pass)}>Copiar</button></>
          )}
        </div>
      )}
    </div>
  );
}


const PAGE = 25;

export default function AccountRolesPage({ me }) {
  const { notify } = useApp();
  const [rows, setRows] = useState(null);
  const [q, setQ] = useState('');
  const [rf, setRf] = useState('all');
  const [page, setPage] = useState(0);
  const [adding, setAdding] = useState(false);

  const load = async () => {
    const { data, error } = await supabase.rpc('list_account_users');
    if (error) notify(error.message, 'error');
    setRows(data || []);
  };
  useEffect(() => { load(); }, []); // eslint-disable-line

  const call = async (body) => {
    const { data, error } = await supabase.functions.invoke('admin-users', { body });
    let msg = error?.message || data?.error;
    if (error) { try { const j = await error.context.json(); if (j?.error) msg = j.error; } catch { /* sin detalle */ } }
    return msg;
  };
  const resend = async (p) => {
    const msg = await call({ mode: 'invite', email: p.email, full_name: p.full_name || '', role: p.account_role || 'member', redirect_to: window.location.origin });
    if (msg) return notify(msg, 'error');
    notify('Invitación reenviada a ' + p.email, 'ok');
  };
  const remove = async (p) => {
    const ok = await askConfirm(
      `¿Eliminar a ${p.full_name || p.email} (${p.email})?\n\n` +
      '• Pierde el acceso de inmediato y no se puede deshacer.\n' +
      '• Sus tableros pasan a ser tuyos, sus tareas asignadas quedan sin responsable.\n' +
      '• Sus comentarios y tareas creadas se conservan, pero figurarán a tu nombre.', { ok: 'Eliminar', danger: true });
    if (!ok) return;
    const msg = await call({ mode: 'delete', user_id: p.id });
    if (msg) return notify(msg, 'error');
    notify(`Usuario ${p.email} eliminado`, 'ok');
    load();
  };
  const change = async (p, r) => {
    const { error } = await supabase.rpc('set_account_role', { uid: p.id, r });
    if (error) return notify(error.message, 'error');
    notify('Rol actualizado', 'ok');
    load();
  };

  const counts = useMemo(() => {
    const c = { all: (rows || []).length };
    (rows || []).forEach((p) => { const k = p.account_role || 'member'; c[k] = (c[k] || 0) + 1; });
    return c;
  }, [rows]);
  const filtered = useMemo(() => {
    const s = q.trim().toLowerCase();
    return (rows || []).filter((p) => (rf === 'all' || (p.account_role || 'member') === rf)
      && (!s || (p.full_name || '').toLowerCase().includes(s) || (p.email || '').toLowerCase().includes(s)));
  }, [rows, q, rf]);
  useEffect(() => { setPage(0); }, [q, rf]);
  const pages = Math.max(1, Math.ceil(filtered.length / PAGE));
  const shown = filtered.slice(page * PAGE, page * PAGE + PAGE);

  return (
    <div className="rp">
      <header className="rp-head">
        <div>
          <h1>Roles de cuenta</h1>
          <p className="muted">Como en monday: el administrador asigna el rol de cada persona en toda la cuenta.</p>
        </div>
        <button className={'btn small ' + (adding ? '' : 'primary')} onClick={() => setAdding((v) => !v)}>
          {adding ? <><X size={14} /> Cerrar</> : <><Plus size={14} /> Agregar persona</>}
        </button>
      </header>

      {adding && (
        <section className="rp-add">
          <NewUserForm onDone={load} />
        </section>
      )}

      <ul className="rp-legend">
        {ACCT_ROLES.map((r) => <li key={r.id}><b>{r.label}</b><span>{r.hint}</span></li>)}
      </ul>

      <div className="rp-grid">
        <section className="rp-main">
          <div className="rp-bar">
            <div className="rp-search"><Search size={15} /><input placeholder="Buscar por nombre o correo" value={q} onChange={(e) => setQ(e.target.value)} /></div>
            <div className="rp-chips">
              <button className={rf === 'all' ? 'on' : ''} onClick={() => setRf('all')}>Todos ({counts.all || 0})</button>
              {ACCT_ROLES.map((r) => <button key={r.id} className={rf === r.id ? 'on' : ''} onClick={() => setRf(r.id)}>{r.label} ({counts[r.id] || 0})</button>)}
            </div>
          </div>

          <div className="rp-table">
            <div className="rp-th"><span>Persona</span><span>Rol</span><span /></div>
            {rows === null && <div className="empty small">Cargando…</div>}
            {rows && shown.length === 0 && <div className="empty small">Nadie coincide con la búsqueda.</div>}
            {shown.map((p) => (
              <div key={p.id} className="rp-tr">
                <div className="rp-who">
                  <Avatar person={p} size={30} />
                  <div className="roles-who">
                    <b>{p.full_name || p.email}</b>
                    <span className="muted">{p.email}</span>
                    {p.pending_invite && <span className="roles-pend">Invitación pendiente: falta que cree su clave.</span>}
                  </div>
                </div>
                <select value={p.account_role || 'member'} onChange={(e) => change(p, e.target.value)} disabled={p.id === me.id} title={p.id === me.id ? 'No puedes cambiar tu propio rol' : ''}>
                  {ACCT_ROLES.map((r) => <option key={r.id} value={r.id}>{r.label}</option>)}
                </select>
                <div className="rp-act">
                  {p.pending_invite && <button className="btn small" onClick={() => resend(p)}>Reenviar</button>}
                  <button className="icon-btn" disabled={p.id === me.id} title={p.id === me.id ? 'No puedes eliminarte a ti mismo' : 'Eliminar usuario'} aria-label="Eliminar usuario" onClick={() => remove(p)}><Trash2 size={16} /></button>
                </div>
              </div>
            ))}
          </div>

          {filtered.length > PAGE && (
            <div className="rp-pager">
              <button className="btn small" disabled={page === 0} onClick={() => setPage(page - 1)}>Anterior</button>
              <span className="muted">Página {page + 1} de {pages} · {filtered.length} personas</span>
              <button className="btn small" disabled={page >= pages - 1} onClick={() => setPage(page + 1)}>Siguiente</button>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
