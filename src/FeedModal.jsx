import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AtSign, Bookmark, Building2, Check, CheckCheck, CornerUpLeft, Eye, MessageSquare, ThumbsUp, X } from 'lucide-react';
import { supabase } from './supabase.js';
import { Avatar, useApp } from './ui.jsx';
import './styles7.css';
import './styles10.css';

const dt = new Intl.DateTimeFormat('es', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
const ago = (d) => {
  const s = Math.max(0, (Date.now() - new Date(d).getTime()) / 1000);
  if (s < 60) return 'ahora';
  if (s < 3600) return `${Math.floor(s / 60)} m`;
  if (s < 86400) return `${Math.floor(s / 3600)} h`;
  return `${Math.floor(s / 86400)} d`;
};

function renderBody(body) {
  const parts = [];
  const re = /@\[([^|\]]*)\|[0-9a-fA-F-]{36}\]/g;
  let last = 0;
  let m;
  while ((m = re.exec(body))) {
    if (m.index > last) parts.push(body.slice(last, m.index));
    parts.push(<span key={m.index} className="mention">@{m[1]}</span>);
    last = m.index + m[0].length;
  }
  if (last < body.length) parts.push(body.slice(last));
  return parts;
}

function Seen({ list, author }) {
  const l = (list || []).filter((p) => p.id !== author);
  if (!l.length) return null;
  const names = l.map((p) => p.full_name || p.email).join(', ');
  return (
    <div className="fd-seen" title={'Visto por ' + names}>
      <Eye size={13} /><span>Visto por</span>
      <div className="fd-seenav">{l.slice(0, 5).map((p) => <Avatar key={p.id} person={p} size={18} />)}{l.length > 5 && <i>+{l.length - 5}</i>}</div>
    </div>
  );
}

function Reply({ t, members, loadMembers, onSent }) {
  const { notify } = useApp();
  const [text, setText] = useState('');
  const [mentions, setMentions] = useState([]);
  const [query, setQuery] = useState(null);
  const [sending, setSending] = useState(false);
  const ta = useRef(null);
  const { me } = useApp();

  useEffect(() => {
    if (!t.focusReply) return;
    const a = t.replyTo;
    const name = a && a.id !== me.id ? (a.full_name || a.email || '').trim() : '';
    if (name) {
      setText((x) => (x.includes('@' + name) ? x : '@' + name + ' ' + x));
      setMentions((m) => (m.some((y) => y.id === a.id) ? m : [...m, { id: a.id, name }]));
    } else {
      // mensaje propio: deja un @ y abre la lista para elegir a quién mencionar
      setText((x) => (x.trim() ? x : '@'));
      if (!ta.current?.value.trim()) setQuery('');
    }
    const el = ta.current;
    el?.focus();
    el?.scrollIntoView({ block: 'center', behavior: 'smooth' });
    setTimeout(() => { const n = ta.current?.value.length || 0; ta.current?.setSelectionRange(n, n); }, 0);
  }, [t.focusReply]); // eslint-disable-line

  const onType = (v) => {
    setText(v);
    const m = v.match(/(?:^|\s)@([^\s@]{0,24})$/);
    setQuery(m ? m[1].toLowerCase() : null);
  };
  const pick = (m) => {
    const name = (m.full_name || m.email).trim();
    setText((x) => x.replace(/@([^\s@]{0,24})$/, '@' + name + ' '));
    setMentions((a) => (a.some((x) => x.id === m.id) ? a : [...a, { id: m.id, name }]));
    setQuery(null);
  };
  const send = async () => {
    let body = text.trim();
    if (!body) return;
    [...mentions].sort((a, b) => b.name.length - a.name.length).forEach((m) => { body = body.split('@' + m.name).join(`@[${m.name}|${m.id}]`); });
    setSending(true);
    const { error } = await supabase.from('item_comments').insert({ item_id: t.item.id, body });
    setSending(false);
    if (error) return notify(error.message, 'error');
    setText(''); setMentions([]); setQuery(null);
    onSent(t);
  };
  return (
    <div className="fd-reply">
      <Avatar person={me} size={30} />
      <div className="fd-rbox">
        {query !== null && (
          <div className="fd-mentions">
            {(members || []).filter((m) => m.id !== me.id && (m.full_name || m.email).toLowerCase().includes(query)).slice(0, 6).map((m) => (
              <div key={m.id} className="menu-item" onMouseDown={(e) => { e.preventDefault(); pick(m); }}><Avatar person={m} size={22} /><span>{m.full_name || m.email}</span></div>
            ))}
          </div>
        )}
        <textarea ref={ta} rows={text ? 3 : 1} placeholder="Escribe una respuesta y menciona a otros con @" value={text}
          onFocus={() => loadMembers(t.item.board_id)} onChange={(e) => onType(e.target.value)}
          onKeyDown={(e) => { if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') send(); }} />
        {text.trim() && <button className="btn primary small" onClick={send} disabled={sending}>Responder</button>}
      </div>
    </div>
  );
}

function Card({ t, mark, marks, seen, me, members, loadMembers, onSent, onOpenItem, focus }) {
  const [more, setMore] = useState(false);
  const ref = useRef(null);
  useEffect(() => { if (focus) ref.current?.scrollIntoView({ block: 'start' }); }, [focus]);
  const root = t.root;
  const long = root.body.length > 420;
  const unread = t.unread;
  const isFav = !!marks['fav:' + root.id];
  return (
    <article ref={ref} className={'fd-card' + (focus ? ' focus' : '')}>
      <div className="fd-post">
        <Avatar person={root.profiles} size={36} />
        <div className="fd-pbody">
          <div className="fd-phead">
            <b>{root.profiles?.full_name || root.profiles?.email || 'Usuario'}</b>
            <span title={dt.format(new Date(root.created_at))}>{ago(root.created_at)}</span>
            <div className="fd-pact">
              <button className={'icon-btn' + (isFav ? ' on' : '')} onClick={() => mark(root.id, 'fav', !isFav)} aria-label="Marcar como favorito" title="Favorito"><Bookmark size={16} fill={isFav ? 'currentColor' : 'none'} /></button>
            </div>
          </div>
          <div className="fd-path">
            <span>{t.item.boards?.name}</span><i>›</i>
            <span><span className="fd-dot" style={{ background: t.item.groups?.color || '#579bfc' }} />{t.item.groups?.name || 'Sin grupo'}</span><i>›</i>
            <button className="fd-link" onClick={() => onOpenItem(t.item.board_id, t.item.id)}>{t.item.name}</button>
          </div>
          <p className={'fd-text' + (long && !more ? ' clamp' : '')}>{renderBody(root.body)}</p>
          {long && <button className="fd-link" onClick={() => setMore((v) => !v)}>{more ? 'Ver menos' : '… Ver más'}</button>}
          {root.via_email && <span className="via-email">Respondido desde correo electrónico</span>}
          <Seen list={seen[root.id]} author={root.author_id} />
        </div>
        <button className={'fd-check' + (unread ? ' on' : '')} onClick={() => mark(t.comments.map((c) => c.id), 'read', unread)}
          title={unread ? 'Marcar como leída' : 'Marcar como no leída'} aria-label="Marcar como leída"><Check size={14} /></button>
      </div>
      <div className="fd-actions">
        <button className={marks['like:' + root.id] ? 'on' : ''} onClick={() => mark(root.id, 'like', !marks['like:' + root.id])}><ThumbsUp size={15} /> {marks['like:' + root.id] ? 'Te gusta' : 'Me gusta'}</button>
        <button onClick={() => t.onReply(root.profiles)}><CornerUpLeft size={15} /> Responder</button>
      </div>
      {t.replies.map((c) => (
        <div key={c.id} className="fd-rep">
          <Avatar person={c.profiles} size={30} />
          <div>
            <div className="fd-rbub">
              <div className="fd-phead"><b>{c.profiles?.full_name || c.profiles?.email || 'Usuario'}</b><span title={dt.format(new Date(c.created_at))}>{ago(c.created_at)}</span></div>
              <p className="fd-text">{renderBody(c.body)}</p>
              {c.via_email && <span className="via-email">Respondido desde correo electrónico</span>}
            </div>
            <div className="fd-ract">
              <button className={marks['like:' + c.id] ? 'on' : ''} onClick={() => mark(c.id, 'like', !marks['like:' + c.id])}><ThumbsUp size={13} /></button>
              <button onClick={() => t.onReply(c.profiles)}><CornerUpLeft size={13} /> Responder</button>
            </div>
            <Seen list={seen[c.id]} author={c.author_id} />
          </div>
        </div>
      ))}
      <Reply t={t} members={members[t.item.board_id]} loadMembers={loadMembers} onSent={onSent} />
    </article>
  );
}

export default function FeedModal({ rows, startId, onClose, onOpenItem, onRead }) {
  const { me } = useApp();
  const focusItem = rows.find((r) => r.id === startId)?.item_id || null;
  const [data, setData] = useState(null);
  const [marks, setMarks] = useState({});
  const [seen, setSeen] = useState({});
  const [mine, setMine] = useState(new Set());
  const [tab, setTab] = useState('all');
  const [show, setShow] = useState('unread');
  const [keep, setKeep] = useState(focusItem);
  const [board, setBoard] = useState('');
  const [members, setMembers] = useState({});
  const [replyFocus, setReplyFocus] = useState(null);
  const [replyTo, setReplyTo] = useState(null);

  const load = useCallback(async () => {
    const [c, mk, bm] = await Promise.all([
      supabase.from('item_comments')
        .select('id,body,created_at,via_email,item_id,author_id,profiles(id,full_name,email),items!inner(id,name,board_id,boards!inner(name,owner_id,deleted_at,archived_at),groups(name,color))')
        .order('created_at', { ascending: false }).limit(400),
      supabase.from('comment_marks').select('comment_id,kind').eq('user_id', me.id),
      supabase.from('board_members').select('board_id').eq('user_id', me.id),
    ]);
    const list = (c.data || []).filter((x) => x.items && !x.items.boards?.deleted_at && !x.items.boards?.archived_at);
    setData(list);
    // quién ya leyó cada mensaje
    const ids = list.map((x) => x.id);
    const chunks = [];
    for (let i = 0; i < ids.length; i += 100) chunks.push(ids.slice(i, i + 100));
    const res = await Promise.all(chunks.map((ch) => supabase.from('comment_marks').select('comment_id,user_id').eq('kind', 'read').in('comment_id', ch)));
    const all = res.flatMap((r) => r.data || []);
    const uids = [...new Set(all.map((x) => x.user_id))];
    const { data: profs } = uids.length ? await supabase.from('profiles').select('id,full_name,email').in('id', uids) : { data: [] };
    const pm = new Map((profs || []).map((q) => [q.id, q]));
    const sn = {};
    all.forEach((x) => { const q = pm.get(x.user_id); if (q) (sn[x.comment_id] = sn[x.comment_id] || []).push(q); });
    setSeen(sn);
    const m = {};
    (mk.data || []).forEach((r) => { m[r.kind + ':' + r.comment_id] = 1; });
    setMarks(m);
    setMine(new Set((bm.data || []).map((r) => r.board_id)));
  }, [me.id]);
  useEffect(() => { load(); }, [load]);
  useEffect(() => {
    const f = (e) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', f);
    return () => document.removeEventListener('keydown', f);
  }, [onClose]);

  const mark = async (ids, kind, on) => {
    const list = Array.isArray(ids) ? ids : [ids];
    setMarks((m) => { const n = { ...m }; list.forEach((id) => { if (on) n[kind + ':' + id] = 1; else delete n[kind + ':' + id]; }); return n; });
    if (kind === 'read') {
      if (on) setKeep(null);
      setSeen((sn) => {
        const n = { ...sn };
        list.forEach((id) => {
          const rest = (n[id] || []).filter((q) => q.id !== me.id);
          n[id] = on ? [...rest, me] : rest;
        });
        return n;
      });
      // sincroniza la campanita: las notificaciones de esos elementos pasan a leídas
      const items = new Set((data || []).filter((c) => list.includes(c.id)).map((c) => c.item_id));
      if (on && onRead) rows.filter((r) => r.item_id && items.has(r.item_id) && !r.read_at).forEach((r) => onRead(r));
    }
    if (on) await supabase.from('comment_marks').upsert(list.map((id) => ({ user_id: me.id, comment_id: id, kind })), { onConflict: 'user_id,comment_id,kind' });
    else await supabase.from('comment_marks').delete().eq('user_id', me.id).eq('kind', kind).in('comment_id', list);
  };

  const loadMembers = async (bid) => {
    if (members[bid]) return;
    setMembers((m) => ({ ...m, [bid]: [] }));
    const [bm, bo] = await Promise.all([
      supabase.from('board_members').select('profiles(id,email,full_name)').eq('board_id', bid),
      supabase.from('boards').select('owner_id').eq('id', bid).maybeSingle(),
    ]);
    const ow = bo.data?.owner_id ? await supabase.from('profiles').select('id,email,full_name').eq('id', bo.data.owner_id).maybeSingle() : { data: null };
    const list = [ow.data, ...(bm.data || []).map((x) => x.profiles)].filter(Boolean);
    setMembers((m) => ({ ...m, [bid]: list.filter((q, i) => list.findIndex((x) => x.id === q.id) === i) }));
  };

  const threads = useMemo(() => {
    const by = new Map();
    (data || []).forEach((c) => { if (!by.has(c.item_id)) by.set(c.item_id, []); by.get(c.item_id).push(c); });
    return [...by.values()].map((arr) => {
      const asc = arr.slice(0, 5).reverse();
      return {
        item: arr[0].items, comments: asc, root: asc[0], replies: asc.slice(1), latest: arr[0].created_at,
        unread: asc.some((c) => c.author_id !== me.id && !marks['read:' + c.id]),
        mention: asc.some((c) => c.body.includes('|' + me.id + ']')),
        fav: asc.some((c) => marks['fav:' + c.id]),
        part: mine.has(arr[0].items.board_id) || arr[0].items.boards?.owner_id === me.id,
        focusReply: replyFocus && replyFocus.startsWith(arr[0].item_id) ? replyFocus : null,
        replyTo: replyTo && replyTo.item === arr[0].item_id ? replyTo.person : null,
        onReply: (person) => { setReplyTo({ item: arr[0].item_id, person: person || null }); setReplyFocus(arr[0].item_id + ':' + Date.now()); },
      };
    }).sort((a, b) => (b.latest > a.latest ? 1 : -1));
  }, [data, marks, mine, me.id, replyFocus, replyTo]);

  const byTab = threads.filter((t) => (tab === 'all' ? t.part : tab === 'mention' ? t.mention : tab === 'fav' ? t.fav : true) && (show === 'all' || t.unread || t.item.id === keep));
  const boardsList = [...new Map(byTab.map((t) => [t.item.board_id, { id: t.item.board_id, name: t.item.boards?.name }])).values()];
  const shown = byTab.filter((t) => !board || t.item.board_id === board);

  const readAll = () => mark(shown.flatMap((t) => t.comments.filter((c) => c.author_id !== me.id).map((c) => c.id)), 'read', true);
  const onSent = async (t) => { await mark(t.comments.map((c) => c.id), 'read', true); load(); };

  const TABS = [['all', MessageSquare, 'Todas las actualizaciones'], ['mention', AtSign, 'Me mencionaron'], ['fav', Bookmark, 'Marcado como favorito'], ['account', Building2, 'Toda la cuenta']];

  return (
    <div className="fd-full" role="dialog" aria-label="Feed de actualizaciones">
      <aside className="fd-left">
        <h2>Feed de actualizaciones</h2>
        <p className="fd-sub">Lo último de tus tableros, en un solo lugar.</p>
        <h3>Filtrar por tablero</h3>
        <div className={'fd-bl' + (!board ? ' on' : '')} onClick={() => setBoard('')}><span>Todos los tableros en mi feed</span><b>{byTab.length}</b></div>
        {boardsList.map((b) => (
          <div key={b.id} className={'fd-bl' + (board === b.id ? ' on' : '')} onClick={() => setBoard(b.id)}>
            <span>{b.name}</span><b>{byTab.filter((t) => t.item.board_id === b.id).length}</b>
          </div>
        ))}
      </aside>
      <section className="fd-center">
        <div className="fd-top">
          <nav>
            {TABS.map(([k, Icon, label]) => <button key={k} className={tab === k ? 'on' : ''} onClick={() => { setTab(k); setBoard(''); }}><Icon size={15} /> {label}</button>)}
          </nav>
          <button className="icon-btn fd-x" onClick={onClose} aria-label="Cerrar feed"><X size={20} /></button>
        </div>
        <div className="fd-bar">
          <label>Mostrar <select value={show} onChange={(e) => setShow(e.target.value)}>
            <option value="unread">Actualizaciones no leídas</option><option value="all">Todas las actualizaciones</option></select></label>
          <button className="link-btn" onClick={readAll}><CheckCheck size={15} /> Marcar todas como leídas</button>
        </div>
        <div className="fd-feed">
          {data === null && <div className="fd-empty">Cargando…</div>}
          {data !== null && shown.length === 0 && <div className="fd-empty">{show === 'unread' ? 'Estás al día. No hay actualizaciones sin leer.' : 'No hay actualizaciones aquí.'}</div>}
          {shown.map((t) => (
            <Card key={t.item.id} t={t} mark={mark} marks={marks} seen={seen} me={me} members={members} loadMembers={loadMembers}
              onSent={onSent} onOpenItem={onOpenItem} focus={t.item.id === focusItem} />
          ))}
        </div>
      </section>
    </div>
  );
}
