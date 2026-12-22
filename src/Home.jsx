import { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronDown, ChevronRight, Clock, HelpCircle, LayoutList, MessageSquare, Rocket, Search, Zap } from 'lucide-react';
import { supabase } from './supabase.js';
import { Avatar, Modal, useApp } from './ui.jsx';
import './styles5.css';

const RECENT_KEY = 'mp_recent';
export function readRecent() {
  try { return JSON.parse(localStorage.getItem(RECENT_KEY) || '[]'); } catch { return []; }
}
export function pushRecent(id) {
  if (!id) return;
  try {
    const list = [id, ...readRecent().filter((x) => x !== id)].slice(0, 8);
    localStorage.setItem(RECENT_KEY, JSON.stringify(list));
  } catch { /* sin almacenamiento */ }
}

const greet = () => {
  const h = new Date().getHours();
  return h < 12 ? '¡Buenos días' : h < 19 ? '¡Buenas tardes' : '¡Buenas noches';
};

function short(d) {
  const s = Math.max(0, (Date.now() - new Date(d).getTime()) / 1000);
  if (s < 3600) return Math.max(1, Math.round(s / 60)) + ' min';
  if (s < 86400) return Math.round(s / 3600) + ' h';
  return Math.round(s / 86400) + ' d';
}

function Body({ text }) {
  const parts = [];
  const re = /@\[([^|\]]*)\|[0-9a-fA-F-]{36}\]/g;
  let last = 0;
  let m;
  while ((m = re.exec(text))) {
    if (m.index > last) parts.push(text.slice(last, m.index));
    parts.push(<span key={m.index} className="mention">@{m[1]}</span>);
    last = m.index + m[0].length;
  }
  if (last < text.length) parts.push(text.slice(last));
  return <>{parts}</>;
}

function Art() {
  return (
    <svg className="hm-art" viewBox="0 0 520 90" preserveAspectRatio="xMaxYMax slice" aria-hidden="true">
      <circle cx="430" cy="22" r="9" fill="#fdab3d" opacity=".9" />
      <path d="M0 90 L60 40 L110 90Z" fill="#a25ddc" opacity=".55" />
      <path d="M70 90 L150 22 L230 90Z" fill="#579bfc" opacity=".6" />
      <path d="M200 90 L290 34 L380 90Z" fill="#a25ddc" opacity=".5" />
      <path d="M340 90 L420 44 L520 90Z" fill="#579bfc" opacity=".55" />
      {[40, 120, 250, 330, 460].map((x, i) => (
        <g key={x} transform={`translate(${x} ${58 - (i % 2) * 8})`}>
          <path d="M0 0 L10 22 L-10 22Z M0 12 L13 34 L-13 34Z" fill="#00c875" opacity=".85" />
          <rect x="-2" y="34" width="4" height="8" fill="#7f5347" />
        </g>
      ))}
      <rect x="0" y="82" width="520" height="8" fill="#fff" opacity=".85" />
    </svg>
  );
}

function QuickSearch({ boards, onOpenBoard, onOpen, onClose }) {
  const [q, setQ] = useState('');
  const [items, setItems] = useState([]);
  useEffect(() => {
    const t = setTimeout(async () => {
      const term = q.trim();
      if (term.length < 2) { setItems([]); return; }
      const { data } = await supabase.from('items').select('id,name,board_id,boards(name)').ilike('name', `%${term.replace(/[%_]/g, '')}%`).limit(8);
      setItems(data || []);
    }, 250);
    return () => clearTimeout(t);
  }, [q]);
  const bs = q.trim() ? boards.filter((b) => b.name.toLowerCase().includes(q.trim().toLowerCase())).slice(0, 6) : boards.slice(0, 6);
  return (
    <Modal title="Búsqueda rápida" onClose={onClose}>
      <div className="hm-qs">
        <div className="search"><Search size={15} /><input autoFocus placeholder="Busca tableros y elementos" value={q} onChange={(e) => setQ(e.target.value)} /></div>
        <div className="hm-qs-h">Tableros</div>
        {bs.length === 0 && <div className="muted">Sin resultados</div>}
        {bs.map((b) => <button key={b.id} className="hm-qs-row" onClick={() => { onClose(); onOpenBoard(b.id); }}><LayoutList size={15} /> {b.name}</button>)}
        {items.length > 0 && <div className="hm-qs-h">Elementos</div>}
        {items.map((i) => (
          <button key={i.id} className="hm-qs-row" onClick={() => { onClose(); onOpen(i.board_id, i.id); }}>
            <MessageSquare size={15} /> {i.name} <span className="muted"> · {i.boards?.name}</span>
          </button>
        ))}
      </div>
    </Modal>
  );
}

const TIPS = [
  ['Crea o importa un tablero', 'Desde el menú lateral: «Agregar tablero» o «Importar tableros» con un Excel de monday.'],
  ['Cambia de vista', 'Arriba de cada tablero, el «+» agrega Kanban, Calendario, Gantt, Reportes o Documento.'],
  ['Trabaja cada tarea', 'El globo de cada fila abre el panel: actualizaciones, archivos, plan (checklist, tiempo, repetición) y actividad.'],
  ['Invita a tu equipo', 'Perfil → Administración → Miembros y roles (administrador, editor o solo lectura).'],
];

function InfoModal({ kind, onClose, onConnect }) {
  if (kind === 'intro') {
    return (
      <Modal title="Introducción a Flowboard" onClose={onClose}>
        <div className="hm-info">
          <ol>{TIPS.map(([t, d]) => <li key={t}><b>{t}.</b> {d}</li>)}</ol>
          {onConnect && <button className="btn small" onClick={() => { onClose(); onConnect(); }}><Zap size={14} /> Conectar con Claude</button>}
        </div>
      </Modal>
    );
  }
  return (
    <Modal title="Centro de ayuda" onClose={onClose}>
      <div className="hm-info">
        <h4>Atajos</h4>
        <p><kbd>/</kbd> busca tableros · <kbd>?</kbd> muestra todos los atajos · <kbd>Esc</kbd> cierra menús.</p>
        <h4>Avisos</h4>
        <p>Los avisos llegan a la campanita y por correo. Con «No molestar» (menú de tu perfil) se pausa solo el correo. También puedes responder un correo de aviso para dejar un comentario.</p>
        <h4>Borrados</h4>
        <p>Los tableros eliminados van a la Papelera 30 días. Las tareas sueltas se eliminan al instante.</p>
      </div>
    </Modal>
  );
}

export default function Home({ me, boards, onOpenBoard, onOpen, onOpenConnect }) {
  const { notify } = useApp();
  const [feed, setFeed] = useState(null);
  const [showAll, setShowAll] = useState(false);
  const [openRecent, setOpenRecent] = useState(false);
  const [openFeed, setOpenFeed] = useState(true);
  const [qs, setQs] = useState(false);
  const [info, setInfo] = useState(null);
  const alive = useRef(true);

  useEffect(() => {
    alive.current = true;
    (async () => {
      const { data, error } = await supabase.from('item_comments')
        .select('id,body,created_at,author_id,item_id,profiles(id,full_name,email),items!inner(id,name,board_id,boards(name,archived_at,deleted_at),groups(name))')
        .order('created_at', { ascending: false }).limit(30);
      if (!alive.current) return;
      if (error) { notify(error.message, 'error'); setFeed([]); return; }
      setFeed((data || []).filter((c) => !c.items?.boards?.deleted_at && !c.items?.boards?.archived_at));
    })();
    return () => { alive.current = false; };
  }, []); // eslint-disable-line

  useEffect(() => {
    const k = (e) => { if (e.key === 'Escape') { setQs(false); setInfo(null); } };
    document.addEventListener('keydown', k);
    return () => document.removeEventListener('keydown', k);
  }, []);

  const recent = useMemo(() => readRecent().map((id) => boards.find((b) => b.id === id)).filter(Boolean), [boards]);
  const week = feed ? feed.filter((c) => Date.now() - new Date(c.created_at).getTime() < 7 * 86400000).length : 0;
  const first = (me.full_name || me.email || '').split(' ')[0];
  const shown = feed ? (showAll ? feed.slice(0, 20) : feed.slice(0, 3)) : [];

  return (
    <div className="home">
      <div className="hm-banner">
        <div className="hm-hello">
          <b>{greet()}, {first}!</b>
          <span>Accede rápidamente a tus tableros recientes, las actualizaciones y tu espacio de trabajo</span>
        </div>
        <Art />
        <button className="btn primary hm-qbtn" onClick={() => setQs(true)}><Zap size={15} /> Búsqueda rápida</button>
      </div>

      <div className="hm-grid">
        <div className="hm-main">
          <section className="hm-card">
            <button className="hm-h" onClick={() => setOpenRecent((o) => !o)}>
              {openRecent ? <ChevronDown size={18} /> : <ChevronRight size={18} />} Visitado recientemente
            </button>
            {openRecent && (
              <div className="hm-recent">
                {recent.length === 0 && <div className="muted pad">Aún no has abierto tableros.</div>}
                {recent.map((b) => (
                  <button key={b.id} className="hm-rec" onClick={() => onOpenBoard(b.id)}>
                    <span className="hm-rec-ico"><LayoutList size={18} /></span><b>{b.name}</b><span className="muted">Tablero</span>
                  </button>
                ))}
              </div>
            )}
          </section>

          <section className="hm-card">
            <button className="hm-h" onClick={() => setOpenFeed((o) => !o)}>
              {openFeed ? <ChevronDown size={18} /> : <ChevronRight size={18} />} Feed de actualizaciones
              {week > 0 && <span className="hm-badge" title="Actualizaciones de los últimos 7 días">{week}</span>}
            </button>
            {openFeed && (
              <div className="hm-feed">
                {feed === null && <div className="muted pad">Cargando…</div>}
                {feed && feed.length === 0 && <div className="muted pad">Todavía no hay actualizaciones en tus tableros.</div>}
                {shown.map((c) => (
                  <button key={c.id} className="hm-upd" onClick={() => onOpen(c.items.board_id, c.item_id)}>
                    <Avatar person={c.profiles} size={38} />
                    <div className="hm-upd-main">
                      <div className="hm-path">
                        <b>{c.profiles?.full_name || c.profiles?.email || 'Alguien'}</b>
                        <span className="muted"> | {c.items?.boards?.name || 'Tablero'} › {c.items?.groups?.name || 'Grupo'} › {c.items?.name}</span>
                      </div>
                      <div className="hm-text"><Body text={c.body} /></div>
                    </div>
                    <span className="hm-time"><Clock size={13} /> {short(c.created_at)}</span>
                  </button>
                ))}
                {feed && feed.length > 3 && (
                  <button className="hm-more" onClick={() => setShowAll((s) => !s)}>{showAll ? 'Mostrar menos' : 'Mostrar todos'}</button>
                )}
              </div>
            )}
          </section>
        </div>

        <aside className="hm-side">
          <h3>Aprende e inspírate</h3>
          <button className="hm-learn" onClick={() => setInfo('intro')}>
            <span className="hm-lico" style={{ background: '#579bfc' }}><Rocket size={22} /></span>
            <span><b>Introducción</b><small>Aprende cómo funciona Flowboard</small></span>
          </button>
          <button className="hm-learn" onClick={() => setInfo('help')}>
            <span className="hm-lico" style={{ background: '#a25ddc' }}><HelpCircle size={22} /></span>
            <span><b>Centro de ayuda</b><small>Atajos, avisos y consejos</small></span>
          </button>
        </aside>
      </div>

      {qs && <QuickSearch boards={boards} onOpenBoard={onOpenBoard} onOpen={onOpen} onClose={() => setQs(false)} />}
      {info && <InfoModal kind={info} onClose={() => setInfo(null)} onConnect={onOpenConnect} />}
    </div>
  );
}
