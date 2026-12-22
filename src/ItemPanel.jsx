import { useCallback, useEffect, useRef, useState } from 'react';
import { Activity, AtSign, Download, CornerUpLeft, Mail, FileText, ListChecks, MessageSquare, Paperclip, Smile, Trash2, Upload, X } from 'lucide-react';
import { supabase } from './supabase.js';
import { Avatar, EditableText, Popover, useApp } from './ui.jsx';
import { Cell } from './columns.jsx';
import { ActivityList } from './Activity.jsx';
import { Checklist, Recurrence, TimeTracker } from './ItemExtras.jsx';
import { SeenBy, useSeen } from './Seen.jsx';
import { askConfirm } from './dialogs.jsx';
import './styles6.css';
import './styles10.css';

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

const EMOJIS = ['👍', '🙌', '🎉', '✅', '🔥', '👀', '💬', '⚠️', '🚀', '❤️', '😊', '🙏'];
const fmtSize = (n) => (n > 1048576 ? (n / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round((n || 0) / 1024)) + ' KB');

function EmptyArt() {
  return (
    <svg width="120" height="96" viewBox="0 0 120 96" aria-hidden="true">
      <rect x="14" y="10" width="72" height="50" rx="8" fill="#3a4575" />
      <rect x="24" y="22" width="30" height="5" rx="2.5" fill="#6c7ab8" />
      <rect x="24" y="33" width="50" height="5" rx="2.5" fill="#55609a" />
      <rect x="24" y="44" width="38" height="5" rx="2.5" fill="#55609a" />
      <rect x="52" y="40" width="54" height="40" rx="8" fill="#579bfc" />
      <circle cx="68" cy="56" r="6" fill="#fff" opacity=".9" />
      <path d="M58 76l14-10 10 6 12-12 6 8v8z" fill="#fff" opacity=".8" />
    </svg>
  );
}

const dt = new Intl.DateTimeFormat('es', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

export default function ItemPanel({ item, members, columns = [], onClose, api, onChanged }) {
  const { me, notify } = useApp();
  const [comments, setComments] = useState([]);
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const [mentions, setMentions] = useState([]);
  const [query, setQuery] = useState(null);
  const [tab, setTab] = useState('updates');
  const [files, setFiles] = useState([]);
  const [uploading, setUploading] = useState(false);
  const [drag, setDrag] = useState(false);
  const ta = useRef(null);

  const seen = useSeen(comments, me.id, tab === 'updates');

  const load = useCallback(async () => {
    const { data, error } = await supabase
      .from('item_comments')
      .select('id, body, created_at, author_id, via_email, profiles(id, full_name, email)')
      .eq('item_id', item.id)
      .order('created_at', { ascending: false });
    if (error) notify(error.message, 'error');
    else setComments(data || []);
  }, [item.id, notify]);

  const loadFiles = useCallback(async () => {
    const { data } = await supabase.from('item_files').select('*').eq('item_id', item.id).order('created_at', { ascending: false });
    setFiles(data || []);
  }, [item.id]);

  const upload = async (list) => {
    const arr = [...(list || [])];
    if (!arr.length) return;
    setUploading(true);
    for (const f of arr) {
      if (f.size > 25 * 1024 * 1024) { notify(`"${f.name}" supera 25 MB`, 'error'); continue; }
      const safe = f.name.replace(/[^\w.\-]+/g, '_');
      const path = `${item.board_id}/${item.id}/${Date.now()}-${safe}`;
      const up = await supabase.storage.from('item-files').upload(path, f, { contentType: f.type || undefined });
      if (up.error) { notify(up.error.message, 'error'); continue; }
      const { error } = await supabase.from('item_files').insert({ item_id: item.id, board_id: item.board_id, name: f.name, path, size: f.size, mime: f.type || null });
      if (error) notify(error.message, 'error');
    }
    setUploading(false);
    loadFiles();
  };

  const download = async (f) => {
    const { data, error } = await supabase.storage.from('item-files').createSignedUrl(f.path, 300, { download: f.name });
    if (error) return notify(error.message, 'error');
    window.open(data.signedUrl, '_blank', 'noopener');
  };

  const removeFile = async (f) => {
    if (!(await askConfirm(`¿Eliminar "${f.name}"?`, { ok: 'Eliminar', danger: true }))) return;
    await supabase.storage.from('item-files').remove([f.path]);
    const { error } = await supabase.from('item_files').delete().eq('id', f.id);
    if (error) return notify(error.message, 'error');
    loadFiles();
  };

  useEffect(() => { loadFiles(); }, [loadFiles]);

  useEffect(() => {
    load();
    const ch = supabase
      .channel('comments-' + item.id)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'item_comments', filter: `item_id=eq.${item.id}` }, load)
      .subscribe();
    return () => supabase.removeChannel(ch);
  }, [item.id, load]);

  const onType = (v) => {
    setText(v);
    const m = v.match(/(?:^|\s)@([^\s@]{0,24})$/);
    setQuery(m ? m[1].toLowerCase() : null);
  };

  const pick = (m) => {
    const name = (m.full_name || m.email).trim();
    setText((t) => t.replace(/@([^\s@]{0,24})$/, '@' + name + ' '));
    setMentions((a) => (a.some((x) => x.id === m.id) ? a : [...a, { id: m.id, name }]));
    setQuery(null);
  };

  const send = async () => {
    let body = text.trim();
    if (!body) return;
    [...mentions].sort((a, b) => b.name.length - a.name.length).forEach((m) => {
      body = body.split('@' + m.name).join(`@[${m.name}|${m.id}]`);
    });
    setSending(true);
    const { error } = await supabase.from('item_comments').insert({ item_id: item.id, body });
    setSending(false);
    if (error) return notify(error.message, 'error');
    setText('');
    setMentions([]);
    setQuery(null);
    load();
    onChanged();
  };

  const reply = (person) => {
    const name = person && person.id !== me.id ? (person.full_name || person.email || '').trim() : '';
    if (name) {
      setText((t) => (t.includes('@' + name) ? t : '@' + name + ' ' + t));
      setMentions((a) => (a.some((x) => x.id === person.id) ? a : [...a, { id: person.id, name }]));
    } else {
      // mensaje propio: deja un @ y abre la lista para elegir a quién mencionar
      setText((t) => (t.trim() ? t : '@'));
      if (!text.trim()) setQuery('');
    }
    const el = ta.current;
    el?.focus();
    el?.scrollIntoView({ block: 'center', behavior: 'smooth' });
    setTimeout(() => { const n = ta.current?.value.length || 0; ta.current?.setSelectionRange(n, n); }, 0);
  };

  const remove = async (id) => {
    const { error } = await supabase.from('item_comments').delete().eq('id', id);
    if (error) return notify(error.message, 'error');
    load();
    onChanged();
  };

  return (
    <aside className="panel">
      <div className="panel-head">
        <EditableText className="panel-title" value={item.name} onSave={(v) => v && api.updateItem(item.id, { name: v })} />
        <button className="icon-btn" onClick={onClose} aria-label="Cerrar panel"><X size={20} /></button>
      </div>

      <div className="ptabs">
        <button className={'ptab' + (tab === 'updates' ? ' on' : '')} onClick={() => setTab('updates')}><MessageSquare size={15} /> Actualizaciones</button>
        <button className={'ptab' + (tab === 'files' ? ' on' : '')} onClick={() => setTab('files')}><Paperclip size={15} /> Archivo{files.length ? ` (${files.length})` : ''}</button>
        <button className={'ptab' + (tab === 'plan' ? ' on' : '')} onClick={() => setTab('plan')}><ListChecks size={15} /> Plan{Array.isArray(item.checklist) && item.checklist.length ? ` (${item.checklist.filter((c) => c.done).length}/${item.checklist.length})` : ''}</button>
        <button className={'ptab' + (tab === 'info' ? ' on' : '')} onClick={() => setTab('info')}><FileText size={15} /> Información</button>
        <button className={'ptab' + (tab === 'activity' ? ' on' : '')} onClick={() => setTab('activity')}><Activity size={15} /> Actividad</button>
      </div>

      {tab === 'plan' && (
        <div className="plan-tab">
          <Checklist item={item} api={api} />
          <TimeTracker item={item} />
          <Recurrence item={item} api={api} />
        </div>
      )}

      {tab === 'activity' && <div className="av-wrap"><ActivityList boardId={item.board_id} itemId={item.id} /></div>}

      {tab === 'info' && (
        <div className="panel-fields">
          {columns.filter((c) => c.field !== 'notes' && c.type !== 'button').map((c) => (
            <div key={c.id}><span title={c.title}>{c.title}</span><Cell col={c} item={item} members={members} api={api} group={{ color: '#579bfc' }} columns={columns} /></div>
          ))}
          {columns.length === 0 && <div className="empty small">Este tablero aún no tiene columnas.</div>}
        </div>
      )}

      {tab === 'files' && (
        <div className={'files' + (drag ? ' drag' : '')}
          onDragOver={(e) => { e.preventDefault(); setDrag(true); }} onDragLeave={() => setDrag(false)}
          onDrop={(e) => { e.preventDefault(); setDrag(false); upload(e.dataTransfer.files); }}>
          <label className="btn small upload-btn">
            <Upload size={14} /> {uploading ? 'Subiendo…' : 'Subir archivos'}
            <input type="file" multiple hidden onChange={(e) => { upload(e.target.files); e.target.value = ''; }} />
          </label>
          {files.length === 0 && !uploading && (
            <div className="empty-state"><EmptyArt /><h4>Aún no hay archivos</h4><p>Arrastra aquí un archivo o súbelo para compartirlo con tu equipo (máx. 25 MB).</p></div>
          )}
          {files.map((f) => (
            <div key={f.id} className="file-row">
              <FileText size={18} />
              <div className="file-meta"><b title={f.name}>{f.name}</b><span>{fmtSize(f.size)} · {dt.format(new Date(f.created_at))}</span></div>
              <button className="icon-btn" onClick={() => download(f)} aria-label="Descargar"><Download size={16} /></button>
              <button className="icon-btn del" onClick={() => removeFile(f)} aria-label="Eliminar archivo"><Trash2 size={15} /></button>
            </div>
          ))}
        </div>
      )}

      {tab === 'updates' && (
        <>
          <div className="composer">
            <textarea
              ref={ta}
              placeholder="Escribe una actualización y menciona a otros con @"
              value={text}
              onChange={(e) => onType(e.target.value)}
              onKeyDown={(e) => { if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') send(); }}
              rows={3}
            />
            {query !== null && (
              <div className="mention-list">
                {members.filter((m) => m.id !== me.id && (m.full_name || m.email).toLowerCase().includes(query)).slice(0, 6).map((m) => (
                  <div key={m.id} className="menu-item" onMouseDown={(e) => { e.preventDefault(); pick(m); }}>
                    <Avatar person={m} size={22} /><span>{m.full_name || m.email}</span>
                  </div>
                ))}
              </div>
            )}
            <div className="composer-foot">
              <div className="c-tools">
                <button className="icon-btn" title="Mencionar (avisa por correo)" onClick={() => onType(text + (text && !/\s$/.test(text) ? ' @' : '@'))}><AtSign size={16} /></button>
                <label className="icon-btn" title="Adjuntar archivo">
                  <Paperclip size={16} />
                  <input type="file" multiple hidden onChange={(e) => { upload(e.target.files); e.target.value = ''; setTab('files'); }} />
                </label>
                <Popover width={196} button={<span className="icon-btn" title="Emoji"><Smile size={16} /></span>}>
                  {(close) => (
                    <div className="emoji-grid">
                      {EMOJIS.map((e) => <button key={e} onClick={() => { setText((t) => t + e); close(); }}>{e}</button>)}
                    </div>
                  )}
                </Popover>
                <span className="hint">@ avisa por correo</span>
              </div>
              <button className="btn primary" onClick={send} disabled={sending || !text.trim()}>Actualizar</button>
            </div>
          </div>

          <div className="comments">
            {comments.length === 0 && (
              <div className="empty-state">
                <EmptyArt />
                <h4>Aún no hay actualizaciones</h4>
                <p>Comparte el progreso, menciona a un compañero de equipo o sube un archivo para poner todo en marcha.</p>
              </div>
            )}
            {comments.map((c) => (
              <div key={c.id} className="comment">
                <Avatar person={c.profiles} size={32} />
                <div className="comment-body">
                  <div className="comment-meta">
                    <b>{c.profiles?.full_name || c.profiles?.email || 'Usuario'}</b>
                    <span>{dt.format(new Date(c.created_at))}</span>
                    {c.author_id === me.id && (
                      <button className="icon-btn del" onClick={() => remove(c.id)} aria-label="Eliminar comentario"><Trash2 size={13} /></button>
                    )}
                  </div>
                  <p>{renderBody(c.body)}</p>
                  {c.via_email && <span className="via-email"><Mail size={12} /> Respondido desde correo electrónico</span>}
                  <div className="c-foot">
                    <button className="c-reply" onClick={() => reply(c.profiles)}><CornerUpLeft size={13} /> Responder</button>
                    <SeenBy comment={c} list={seen[c.id]} people={members} />
                  </div>
                </div>
              </div>
            ))}
          </div>
        </>
      )}
    </aside>
  );
}
