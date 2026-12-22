import { useState } from 'react';
import { supabase } from './supabase.js';

export default function SetPassword({ email, onDone }) {
  const [p1, setP1] = useState('');
  const [p2, setP2] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState(null);

  const submit = async (e) => {
    e.preventDefault();
    if (p1.length < 10) return setMsg('Usa al menos 10 caracteres.');
    if (p1 !== p2) return setMsg('Las contraseñas no coinciden.');
    setBusy(true);
    const { error } = await supabase.auth.updateUser({ password: p1 });
    setBusy(false);
    if (error) return setMsg(error.message);
    onDone();
  };

  return (
    <div className="auth-wrap">
      <form className="auth-card" onSubmit={submit}>
        <div className="logo-row">
          <span className="logo-mark">✓</span>
          <span className="logo-text">Flowboard</span>
        </div>
        <h1>Crea tu contraseña</h1>
        <p className="muted" style={{ margin: 0 }}>{email}</p>
        <label>
          Nueva contraseña
          <input type="password" value={p1} onChange={(e) => setP1(e.target.value)} minLength={10} autoComplete="new-password" required />
        </label>
        <label>
          Repite la contraseña
          <input type="password" value={p2} onChange={(e) => setP2(e.target.value)} minLength={10} autoComplete="new-password" required />
        </label>
        {msg && <div className="auth-msg error">{msg}</div>}
        <button className="btn primary big" disabled={busy}>{busy ? 'Guardando…' : 'Guardar y entrar'}</button>
      </form>
    </div>
  );
}
