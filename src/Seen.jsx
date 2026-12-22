// "Visto por": quién leyó cada actualización y quién falta, como en monday
import { useCallback, useEffect, useState } from 'react';
import { Eye, Monitor, Smartphone } from 'lucide-react';
import { supabase } from './supabase.js';
import { Avatar, Popover } from './ui.jsx';

const when = new Intl.DateTimeFormat('es', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
export const myDevice = () => (window.matchMedia('(max-width: 900px), (pointer: coarse)').matches ? 'mobile' : 'desktop');

/* registra lecturas sin repetirlas */
export async function markRead(userId, ids) {
  const opts = { onConflict: 'user_id,comment_id,kind', ignoreDuplicates: true };
  const rows = ids.map((id) => ({ user_id: userId, comment_id: id, kind: 'read' }));
  const { error } = await supabase.from('comment_marks').upsert(rows.map((r) => ({ ...r, device: myDevice() })), opts);
  if (error) await supabase.from('comment_marks').upsert(rows, opts); // base sin la columna "device"
}

export async function loadSeen(ids) {
  const chunks = [];
  for (let i = 0; i < ids.length; i += 100) chunks.push(ids.slice(i, i + 100));
  const res = await Promise.all(chunks.map((ch) => supabase.from('comment_marks').select('*').eq('kind', 'read').in('comment_id', ch)));
  const all = res.flatMap((r) => r.data || []);
  const uids = [...new Set(all.map((x) => x.user_id))];
  const { data: profs } = uids.length ? await supabase.from('profiles').select('id,full_name,email').in('id', uids) : { data: [] };
  const pm = new Map((profs || []).map((q) => [q.id, q]));
  const out = {};
  all.forEach((x) => { const q = pm.get(x.user_id); if (q) (out[x.comment_id] = out[x.comment_id] || []).push({ ...q, device: x.device, at: x.created_at }); });
  return out;
}

/* lecturas de los comentarios de una tarea; marca como leídos los que estás viendo */
export function useSeen(comments, meId, active) {
  const [seen, setSeen] = useState({});
  const key = comments.map((c) => c.id).join(',');
  const refresh = useCallback(async () => { setSeen(key ? await loadSeen(key.split(',')) : {}); }, [key]);

  useEffect(() => {
    let alive = true;
    const run = async () => {
      if (active && document.visibilityState === 'visible') {
        const others = comments.filter((c) => c.author_id !== meId).map((c) => c.id);
        if (others.length) await markRead(meId, others);
      }
      if (alive) await refresh();
    };
    run();
    document.addEventListener('visibilitychange', run);
    return () => { alive = false; document.removeEventListener('visibilitychange', run); };
  }, [key, meId, active]); // eslint-disable-line

  useEffect(() => {
    const ch = supabase.channel('seen-' + meId + '-' + Math.random().toString(36).slice(2))
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'comment_marks' }, refresh)
      .subscribe();
    return () => supabase.removeChannel(ch);
  }, [meId, refresh]);

  return seen;
}

function Person({ p, tagged, children }) {
  return (
    <div className="seen-row">
      <Avatar person={p} size={30} />
      <div className="seen-who"><span>{p.full_name || p.email}</span>{tagged && <i className="seen-tag">Etiquetado</i>}</div>
      {children}
    </div>
  );
}

export function SeenBy({ comment, list, people = [], onOpen }) {
  const tagged = new Set([...comment.body.matchAll(/@\[[^|\]]*\|([0-9a-fA-F-]{36})\]/g)].map((m) => m[1].toLowerCase()));
  const seen = (list || []).filter((p) => p.id !== comment.author_id);
  const ids = new Set(seen.map((p) => p.id));
  const pending = people.filter((p) => p.id !== comment.author_id && !ids.has(p.id))
    .sort((a, b) => tagged.has(b.id) - tagged.has(a.id));
  return (
    <Popover width={290} className="seen-pop" button={(
      <button type="button" className="seen-btn" title="Visto por" aria-label={`Visto por ${seen.length}`} onClick={onOpen}><Eye size={15} /> {seen.length}</button>
    )}>
      <div className="seen-list">
        <div className="seen-title">Visto por ({seen.length})</div>
        {seen.map((p) => (
          <Person key={p.id} p={p} tagged={tagged.has(p.id)}>
            <span className="seen-dev" title={(p.device === 'mobile' ? 'Celular' : 'Computadora') + (p.at ? ' · ' + when.format(new Date(p.at)) : '')}>
              {p.device === 'mobile' ? <Smartphone size={16} /> : <Monitor size={16} />}
            </span>
          </Person>
        ))}
        {!seen.length && <div className="muted seen-none">Nadie lo ha visto todavía.</div>}
        {pending.length > 0 && <div className="seen-title">Aún no lo ven ({pending.length})</div>}
        {pending.map((p) => <Person key={p.id} p={p} tagged={tagged.has(p.id)} />)}
      </div>
    </Popover>
  );
}
