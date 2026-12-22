import { Component, useEffect, useState } from 'react';
import { Bug, Mail, RotateCw } from 'lucide-react';
import { supabase } from './supabase.js';
import { useApp } from './ui.jsx';
import './styles8.css';

export const SUPPORT_EMAIL = import.meta.env.VITE_SUPPORT_EMAIL || 'soporte@example.com';
const clip = (s, n = 1800) => String(s || '').slice(0, n);
const IGNORE = /ResizeObserver|Script error|AbortError|Load failed|NetworkError|Failed to fetch/i;
let sent = 0;
const seen = new Set();

// Registra el error en la tabla error_reports. Nunca incluye la parte # de la URL (lleva tokens de sesión).
export async function reportError(err, { kind = 'auto', note = '' } = {}) {
  try {
    const message = clip(err?.message || err, 1900) || 'Error sin mensaje';
    if (kind === 'auto') {
      if (IGNORE.test(message) || seen.has(message) || sent >= 5) return false;
      seen.add(message);
      sent += 1;
    }
    const { data } = await supabase.auth.getSession();
    const u = data.session?.user;
    if (!u) return false;
    const { error } = await supabase.from('error_reports').insert({
      user_id: u.id, user_email: u.email, kind, message, stack: clip(err?.stack), note: clip(note),
      url: window.location.origin + window.location.pathname, ua: clip(navigator.userAgent, 280),
    });
    return !error;
  } catch { return false; }
}

export function installGlobalHandlers() {
  window.addEventListener('error', (e) => reportError(e.error || e.message));
  window.addEventListener('unhandledrejection', (e) => reportError(e.reason));
}

export const mailtoSupport = (email, extra = '') =>
  `mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent('Soporte Flowboard')}&body=${encodeURIComponent(`Hola, necesito ayuda con Flowboard.\n\nMi correo: ${email || ''}\n${extra}\n¿Qué pasó?\n`)}`;

export class ErrorBoundary extends Component {
  state = { err: null, note: '', sent: false };
  componentDidCatch(err) { this.setState({ err }); reportError(err); }
  render() {
    const { err, note, sent } = this.state;
    if (!err) return this.props.children;
    return (
      <div className="eb-wrap">
        <div className="eb-card">
          <Bug size={32} />
          <h2>Algo salió mal</h2>
          <p>Ya registramos el problema de forma automática. Puedes recargar la página y seguir trabajando.</p>
          <textarea rows={3} placeholder="Opcional: cuéntanos qué estabas haciendo" value={note} onChange={(e) => this.setState({ note: e.target.value })} />
          <div className="eb-row">
            <button className="btn primary" onClick={() => window.location.reload()}><RotateCw size={15} /> Recargar</button>
            <button className="btn" disabled={sent} onClick={async () => { await reportError(err, { kind: 'manual', note }); this.setState({ sent: true }); }}>{sent ? 'Detalles enviados ✓' : 'Enviar detalles'}</button>
            <a className="btn" href={mailtoSupport('', `Error: ${clip(err.message, 200)}\n`)}><Mail size={15} /> Escribir a soporte</a>
          </div>
        </div>
      </div>
    );
  }
}

function ErrorInbox() {
  const { notify } = useApp();
  const [rows, setRows] = useState(null);
  const load = async () => {
    const { data } = await supabase.from('error_reports').select('id,kind,message,note,user_email,url,created_at').order('created_at', { ascending: false }).limit(15);
    setRows(data || []);
  };
  useEffect(() => { load(); }, []);
  const del = async (id) => {
    const { error } = await supabase.from('error_reports').delete().eq('id', id);
    if (error) return notify(error.message, 'error');
    setRows((a) => a.filter((r) => r.id !== id));
  };
  return (
    <details className="sp-inbox">
      <summary>Reportes recibidos{rows ? ` (${rows.length})` : ''}</summary>
      {rows && rows.length === 0 && <p className="muted">Sin reportes. Todo tranquilo.</p>}
      {(rows || []).map((r) => (
        <div key={r.id} className="sp-row">
          <div><b>{r.kind === 'manual' ? 'Reporte' : 'Error'}</b> · {new Date(r.created_at).toLocaleString('es')} · {r.user_email || 'sin correo'}</div>
          <code>{r.message}</code>
          {r.note && <div className="sp-note">“{r.note}”</div>}
          <button className="link-btn" onClick={() => del(r.id)}>Marcar resuelto</button>
        </div>
      ))}
    </details>
  );
}

export function SupportSection() {
  const { me, notify } = useApp();
  const [open, setOpen] = useState(false);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const send = async () => {
    if (!note.trim()) return;
    setBusy(true);
    const ok = await reportError(new Error('Reporte del usuario'), { kind: 'manual', note });
    setBusy(false);
    if (!ok) return notify('No se pudo enviar. Escríbenos por correo.', 'error');
    notify('¡Gracias! Recibimos tu reporte.', 'ok');
    setNote(''); setOpen(false);
  };
  return (
    <div className="sp-box">
      <h4>¿Necesitas ayuda de una persona?</h4>
      <p className="muted">Escríbenos y te respondemos por correo. No incluyas contraseñas ni datos sensibles.</p>
      <div className="sp-btns">
        <a className="btn small primary" href={mailtoSupport(me?.email)}><Mail size={14} /> Escribir a soporte</a>
        <button className="btn small" onClick={() => setOpen((o) => !o)}><Bug size={14} /> Reportar un problema</button>
      </div>
      {open && (
        <div className="sp-form">
          <textarea rows={3} autoFocus placeholder="¿Qué falló? ¿Qué estabas haciendo?" value={note} onChange={(e) => setNote(e.target.value)} />
          <button className="btn small primary" onClick={send} disabled={busy || !note.trim()}>Enviar reporte</button>
        </div>
      )}
      {me?.account_role === 'admin' && <ErrorInbox />}
    </div>
  );
}
