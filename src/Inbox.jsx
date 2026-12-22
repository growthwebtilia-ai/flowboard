import { useCallback, useEffect, useRef, useState } from 'react';
import { Bell, CheckCheck } from 'lucide-react';
import { supabase } from './supabase.js';
import FeedModal from './FeedModal.jsx';

const ago = (d) => {
  const s = Math.max(0, (Date.now() - new Date(d).getTime()) / 1000);
  if (s < 60) return 'ahora';
  if (s < 3600) return `hace ${Math.floor(s / 60)} min`;
  if (s < 86400) return `hace ${Math.floor(s / 3600)} h`;
  return `hace ${Math.floor(s / 86400)} d`;
};

function text(n) {
  const p = n.payload || {};
  const who = p.actor || 'Alguien';
  const it = p.item ? `«${p.item}»` : 'una tarea';
  if (n.type === 'assigned') return { t: `${who} te asignó ${it}`, d: p.board };
  if (n.type === 'comment') return { t: `${who} respondió en ${it}`, d: p.detail };
  if (n.type === 'daily_summary') return { t: p.item, d: p.detail };
  if (n.type === 'due_soon') return { t: `Recordatorio: ${it}`, d: p.detail };
  return { t: `${who} cambió el estado de ${it}`, d: p.detail };
}

export default function Inbox({ me, onOpen }) {
  const [open, setOpen] = useState(false);
  const [rows, setRows] = useState([]);
  const [feed, setFeed] = useState(null);
  const box = useRef(null);

  const load = useCallback(async () => {
    const { data } = await supabase.from('notification_events')
      .select('id,type,item_id,payload,created_at,read_at').order('created_at', { ascending: false }).limit(40);
    setRows(data || []);
  }, []);

  useEffect(() => {
    load();
    const ch = supabase.channel('inbox-' + me.id)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'notification_events' }, load)
      .subscribe();
    const t = setInterval(load, 60000);
    return () => { clearInterval(t); supabase.removeChannel(ch); };
  }, [me.id, load]);

  useEffect(() => {
    if (!open) return undefined;
    const f = (e) => { if (box.current && !box.current.contains(e.target)) setOpen(false); };
    document.addEventListener('mousedown', f);
    return () => document.removeEventListener('mousedown', f);
  }, [open]);

  const unread = rows.filter((r) => !r.read_at).length;
  const readAll = async () => {
    setRows((a) => a.map((r) => ({ ...r, read_at: r.read_at || new Date().toISOString() })));
    await supabase.from('notification_events').update({ read_at: new Date().toISOString() }).is('read_at', null);
  };
  const markRead = async (n) => {
    if (n.read_at) return;
    const at = new Date().toISOString();
    setRows((a) => a.map((r) => (r.id === n.id ? { ...r, read_at: at } : r)));
    const { error } = await supabase.from('notification_events').update({ read_at: at }).eq('id', n.id);
    if (error) load();
  };
  const go = (n) => {
    markRead(n);
    if (n.type === 'daily_summary') return;
    setOpen(false);
    setFeed(n.id);
  };

  return (
    <div className="inbox" ref={box}>
      <button className="icon-btn bell" onClick={() => setOpen((o) => !o)} aria-label="Notificaciones" title="Notificaciones">
        <Bell size={18} />{unread > 0 && <span className="bell-n">{unread > 9 ? '9+' : unread}</span>}
      </button>
      {open && (
        <div className="inbox-pop">
          <div className="inbox-head">
            <b>Notificaciones</b>
            <button className="link-btn" onClick={readAll} disabled={!unread}><CheckCheck size={14} /> Marcar todo como leído</button>
          </div>
          <div className="inbox-list">
            {rows.every((r) => r.read_at) && <div className="muted pad">Estás al día. No tienes notificaciones pendientes.</div>}
            {rows.filter((r) => !r.read_at).map((n) => {
              const x = text(n);
              return (
                <div key={n.id} className={'inbox-row' + (n.read_at ? '' : ' unread')} onClick={() => go(n)}>
                  <span className="dot" />
                  <div><div>{x.t}</div>{x.d && <div className="inbox-d">{x.d}</div>}<div className="inbox-t">{ago(n.created_at)}</div></div>
                </div>
              );
            })}
          </div>
        </div>
      )}
      {feed && (
        <FeedModal rows={rows} startId={feed} onClose={() => setFeed(null)} onRead={markRead} onReadAll={readAll} onChanged={load}
          onOpenItem={(b, i) => { setFeed(null); onOpen(b, i); }} />
      )}
    </div>
  );
}
