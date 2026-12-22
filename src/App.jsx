import { useCallback, useEffect, useMemo, useState } from 'react';
import { Activity as ActivityIcon, Archive, Briefcase, Copy, Home as HomeIcon, LayoutDashboard, Menu as MenuIcon, Plug, Plus, Search, Upload, Users, Zap } from 'lucide-react';
import { supabase, ARRIVED_BY_LINK } from './supabase.js';
import SetPassword from './SetPassword.jsx';
import { GROUP_COLORS } from './constants.js';
import { AppCtx, Toasts, useApp } from './ui.jsx';
import Auth from './Auth.jsx';
import Board from './Board.jsx';
import ImportModal from './ImportModal.jsx';
import ConnectModal from './ConnectModal.jsx';
import Automations from './Automations.jsx';
import MyWork from './MyWork.jsx';
import AccountRolesPage from './AccountRolesPage.jsx';
import MembersModal from './MembersModal.jsx';
import Inbox from './Inbox.jsx';
import ActivityModal from './Activity.jsx';
import UserMenu from './UserMenu.jsx';
import Home, { pushRecent } from './Home.jsx';
import { askConfirm, askOption, askText } from './dialogs.jsx';
import './styles11.css';

function readLast() {
  try { return localStorage.getItem('mp_board'); } catch { return null; }
}
function saveLast(id) {
  try { localStorage.setItem('mp_board', id || ''); } catch { /* sin almacenamiento */ }
}

function Main({ session }) {
  const { notify } = useApp();
  const [me, setMe] = useState(null);
  const [boards, setBoards] = useState([]);
  const [sel, setSel] = useState(readLast());
  const [search, setSearch] = useState('');
  const [ready, setReady] = useState(false);
  const [importing, setImporting] = useState(false);
  const [connecting, setConnecting] = useState(false);
  const [automating, setAutomating] = useState(false);
  const [view, setView] = useState('home');
  const [members, setMembers] = useState(false);
  const [activity, setActivity] = useState(false);
  const [openReq, setOpenReq] = useState(null);
  const [role, setRole] = useState('editor');
  const [, setThemeTick] = useState(0);
  const [navOpen, setNavOpen] = useState(false);

  const loadBoards = useCallback(async () => {
    const { data, error } = await supabase.from('boards').select('*').order('created_at');
    if (error) return notify(error.message, 'error');
    setBoards(data || []);
  }, [notify]);

  useEffect(() => {
    let alive = true;
    (async () => {
      let profile = null;
      for (let i = 0; i < 3 && !profile; i++) {
        const { data } = await supabase.from('profiles').select('id,email,full_name,presence,account_role').eq('id', session.user.id).maybeSingle();
        profile = data;
        if (!profile) await new Promise((r) => setTimeout(r, 400));
      }
      if (!alive) return;
      setMe(profile || { id: session.user.id, email: session.user.email, full_name: session.user.email, presence: 'active', account_role: 'member' });
      await loadBoards();
      if (alive) setReady(true);
    })();
    const ch = supabase
      .channel('boards-list')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'boards' }, loadBoards)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'board_members' }, loadBoards)
      .subscribe();
    return () => { alive = false; supabase.removeChannel(ch); };
  }, [session.user.id, session.user.email, loadBoards]);

  const visible = useMemo(() => boards.filter((b) => !b.archived_at && !b.deleted_at), [boards]);
  const current = visible.find((b) => b.id === sel) || visible[0] || null;

  useEffect(() => { if (current) saveLast(current.id); }, [current?.id]);
  useEffect(() => { if (current && view === 'board') pushRecent(current.id); }, [current?.id, view]);

  // rol del usuario en el tablero actual (admin / editor / viewer)
  useEffect(() => {
    if (!current || !me) return undefined;
    let alive = true;
    if (current.owner_id === me.id) { setRole('admin'); return undefined; }
    supabase.rpc('board_role', { b: current.id }).then(({ data }) => { if (alive) setRole(typeof data === 'string' ? data : 'editor'); });
    return () => { alive = false; };
  }, [current?.id, current?.owner_id, me?.id]); // eslint-disable-line

  // rol de cuenta (como monday): admin y supervisor gestionan; usuario normal solo ve y edita tableros; espectador solo lee
  const acct = me?.account_role || 'member';
  const canManage = acct === 'admin' || acct === 'supervisor';

  useEffect(() => {
    document.documentElement.dataset.role = view === 'board' ? (acct === 'viewer' ? 'viewer' : role) : 'editor';
    document.documentElement.dataset.acct = canManage ? 'manager' : acct;
    return () => { delete document.documentElement.dataset.role; delete document.documentElement.dataset.acct; };
  }, [role, view, acct, canManage]);

  const createBoard = async () => {
    const name = await askText('Nombre del tablero nuevo', '', { ok: 'Crear tablero' });
    if (!name || !name.trim()) return;
    const { data, error } = await supabase.from('boards').insert({ name: name.trim() }).select().single();
    if (error) return notify(error.message, 'error');
    await supabase.from('groups').insert([
      { board_id: data.id, name: 'Esta semana', color: GROUP_COLORS[0], position: 1 },
      { board_id: data.id, name: 'Próximamente', color: GROUP_COLORS[4], position: 2 },
    ]);
    await loadBoards();
    setSel(data.id);
  };

  const updateBoard = async (id, patch) => {
    setBoards((a) => a.map((b) => (b.id === id ? { ...b, ...patch } : b)));
    const { error } = await supabase.from('boards').update(patch).eq('id', id);
    if (error) { notify(error.message, 'error'); loadBoards(); }
  };

  // el tablero va a la papelera (se puede restaurar 30 días); no se borra de inmediato
  const deleteBoard = async (board) => {
    const { error } = await supabase.from('boards').update({ deleted_at: new Date().toISOString() }).eq('id', board.id);
    if (error) return notify(error.message, 'error');
    notify('Tablero enviado a la papelera. Puedes restaurarlo durante 30 días.', 'ok');
    setSel(null);
    loadBoards();
  };

  const archiveBoard = async (board) => {
    const { error } = await supabase.from('boards').update({ archived_at: new Date().toISOString() }).eq('id', board.id);
    if (error) return notify(error.message, 'error');
    notify('Tablero archivado. Lo encuentras en Archivo, en el menú de tu perfil.', 'ok');
    setSel(null);
    loadBoards();
  };

  const duplicateBoard = async (board) => {
    const r = await askOption('Duplicar tablero', `Se creará «${board.name} (copia)» con sus grupos, columnas y vistas.`, 'Copiar también las tareas (sin responsables, para no enviar correos)', { ok: 'Duplicar' });
    if (!r) return;
    const { data, error } = await supabase.rpc('duplicate_board', { p_board: board.id, p_items: r.checked });
    if (error) return notify(error.message, 'error');
    await loadBoards();
    setSel(data);
    notify('Tablero duplicado', 'ok');
  };

  const toggleTheme = () => {
    const next = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
    document.documentElement.dataset.theme = next;
    try { localStorage.setItem('mp_theme', next); } catch { /* sin almacenamiento */ }
    setThemeTick((n) => n + 1);
  };

  useEffect(() => {
    if (!navOpen) return undefined;
    const onKey = (e) => { if (e.key === 'Escape') setNavOpen(false); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [navOpen]);

  const list = visible.filter((b) => b.name.toLowerCase().includes(search.toLowerCase()));
  const ctx = useMemo(() => ({ notify, me }), [notify, me]);

  if (!ready || !me) return <div className="splash">Cargando…</div>;

  return (
    <AppCtx.Provider value={ctx}>
      <div className="shell">
        {navOpen && <div className="nav-backdrop" onClick={() => setNavOpen(false)} />}
        <nav className={'sidebar' + (navOpen ? ' open' : '')} onClick={(e) => { if (e.target.closest('.nav-item, .board-item, .side-head .icon-btn')) setNavOpen(false); }}>
          <div className="logo-row">
            <span className="logo-mark">✓</span>
            <span className="logo-text">Flowboard</span>
            <button className="icon-btn nav-toggle" aria-label="Menú" onClick={() => setNavOpen((o) => !o)}><MenuIcon size={18} /></button>
            <Inbox me={me} onOpen={(b, i) => { setSel(b); setView('board'); setOpenReq(i); }} />
          </div>
          <div className="side-section">
            <div className="nav-group">
              <button className={'nav-item' + (view === 'home' ? ' on' : '')} onClick={() => setView('home')}><HomeIcon size={16} /> Inicio</button>
              <button className={'nav-item' + (view === 'work' ? ' on' : '')} onClick={() => setView('work')}><Briefcase size={16} /> Mi trabajo</button>
            </div>

            <div className="side-head">
              <span className="side-label"><LayoutDashboard size={14} /> Tableros</span>
              {canManage && <button className="icon-btn" title="Importar tableros" aria-label="Importar tableros" onClick={() => setImporting(true)}><Upload size={16} /></button>}
              {canManage && <button className="icon-btn" title="Agregar tablero" aria-label="Agregar tablero" onClick={createBoard}><Plus size={18} /></button>}
            </div>
            <div className="search side-search">
              <Search size={14} />
              <input placeholder="Buscar tableros" value={search} onChange={(e) => setSearch(e.target.value)} />
            </div>
            <div className="board-list">
              {list.map((b) => (
                <button key={b.id} title={b.name} className={'board-item' + (view === 'board' && current?.id === b.id ? ' active' : '')} onClick={() => { setSel(b.id); setView('board'); setOpenReq(null); }}>
                  <span className="bi-dot" />
                  <span className="bi-name">{b.name}</span>
                </button>
              ))}
              {list.length === 0 && <div className="muted pad">Sin tableros</div>}
            </div>

            {current && view === 'board' && role === 'viewer' && <span className="ro-tag">Solo lectura en este tablero</span>}
            {canManage && current && view === 'board' && (
              <div className="nav-group split-top">
                <div className="side-label">Este tablero</div>
                <button className="nav-item" onClick={() => setMembers(true)}><Users size={16} /> Miembros y roles</button>
                {(role === 'admin' || canManage) && <button className="nav-item" onClick={() => setAutomating(true)}><Zap size={16} /> Automatizar</button>}
                <button className="nav-item" onClick={() => duplicateBoard(current)}><Copy size={16} /> Duplicar tablero</button>
                <button className="nav-item" onClick={() => setActivity(true)}><ActivityIcon size={16} /> Actividad</button>
                <button className="nav-item" onClick={async () => { if (await askConfirm(`¿Archivar el tablero "${current.name}"?`, { ok: 'Archivar' })) archiveBoard(current); }}><Archive size={16} /> Archivar</button>
              </div>
            )}
            {canManage && (
              <div className="nav-group split-top">
                <button className="nav-item" onClick={() => setConnecting(true)}><Plug size={16} /> Conectar con Claude</button>
              </div>
            )}
          </div>
          <div className="side-foot">
            <UserMenu
              me={me} onMe={(p) => setMe((m) => ({ ...m, ...p }))} current={current} role={role} acct={acct} boards={boards}
              onBoardsChanged={loadBoards} onOpenMembers={() => setMembers(true)} onOpenConnect={() => setConnecting(true)} onOpenRoles={() => setView('roles')}
              dark={document.documentElement.dataset.theme === 'dark'} onToggleTheme={toggleTheme}
            />
          </div>
        </nav>

        <main className="workspace">
          {view === 'home' ? (
            <Home me={me} boards={visible} onOpenBoard={(id) => { setSel(id); setView('board'); setOpenReq(null); }}
              onOpen={(b, i) => { setSel(b); setView('board'); setOpenReq(i); }} onOpenConnect={canManage ? () => setConnecting(true) : undefined} />
          ) : view === 'roles' && acct === 'admin' ? (
            <AccountRolesPage me={me} />
          ) : view === 'work' ? (
            <MyWork me={me} onOpenBoard={(id) => { setSel(id); setView('board'); setOpenReq(null); }} />
          ) : current ? (
            <Board key={current.id + ':' + (openReq || '')} initialOpen={openReq} board={current} me={me} onBoardUpdate={updateBoard} onBoardDelete={deleteBoard} />
          ) : (
            <div className="empty-state">
              <h2>Crea tu primer tablero</h2>
              <p className="muted">Organiza tareas, asígnalas y recibe un correo cuando alguien responda.</p>
              <button className="btn primary big" onClick={createBoard}>Agregar tablero</button>
            </div>
          )}
        </main>
      </div>
      {activity && current && <ActivityModal board={current} onClose={() => setActivity(false)} />}
      {members && current && <MembersModal board={current} isAdmin={role === 'admin'} onClose={() => setMembers(false)} />}
      {automating && current && <Automations board={current} onClose={() => setAutomating(false)} />}
      {connecting && <ConnectModal onClose={() => setConnecting(false)} />}
      {importing && (
        <ImportModal
          me={me}
          onClose={() => setImporting(false)}
          onDone={async (id) => { setImporting(false); await loadBoards(); if (id) setSel(id); }}
        />
      )}
    </AppCtx.Provider>
  );
}

export default function App() {
  const [session, setSession] = useState(undefined);
  const [toasts, setToasts] = useState([]);
  const [needPass, setNeedPass] = useState(ARRIVED_BY_LINK);

  const notify = useCallback((msg, kind = 'ok') => {
    const id = Math.random().toString(36).slice(2);
    if (/row-level security/i.test(String(msg))) msg = 'Tu rol en este tablero no permite hacer ese cambio.';
    setToasts((t) => [...t, { id, msg, kind }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 4500);
  }, []);

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => setSession(data.session));
    const { data } = supabase.auth.onAuthStateChange((e, s) => { if (e === 'PASSWORD_RECOVERY') setNeedPass(true); setSession(s); });
    return () => data.subscription.unsubscribe();
  }, []);

  const ctx = useMemo(() => ({ notify, me: null }), [notify]);

  return (
    <AppCtx.Provider value={ctx}>
      {session === undefined ? <div className="splash">Cargando…</div> : session && needPass ? <SetPassword email={session.user.email} onDone={() => { setNeedPass(false); try { history.replaceState(null, '', location.pathname); } catch { /* */ } }} /> : session ? <Main session={session} /> : <Auth />}
      <Toasts toasts={toasts} />
    </AppCtx.Provider>
  );
}
