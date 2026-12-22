import { useState } from 'react';
import { supabase } from './supabase.js';

export default function Auth() {
  const [mode, setMode] = useState('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState(null);

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setMsg(null);
    if (mode === 'login') {
      const { error } = await supabase.auth.signInWithPassword({ email, password });
      if (error) setMsg({ kind: 'error', text: error.message === 'Invalid login credentials' ? 'Correo o contraseña incorrectos. Si te invitaron y aún no creaste tu clave, abre el enlace del correo de invitación o pulsa "¿Olvidaste tu contraseña?".' : error.message });
    } else {
      const { data, error } = await supabase.auth.signUp({
        email,
        password,
        options: { data: { full_name: name.trim() || email.split('@')[0] } },
      });
      if (error) setMsg({ kind: 'error', text: error.message });
      else if (!data.session) setMsg({ kind: 'ok', text: 'Cuenta creada. Revisa tu correo para confirmarla y luego inicia sesión.' });
    }
    setBusy(false);
  };

  return (
    <div className="auth-wrap">
      <form className="auth-card" onSubmit={submit}>
        <div className="logo-row">
          <span className="logo-mark">✓</span>
          <span className="logo-text">Flowboard</span>
        </div>
        <h1>{mode === 'login' ? 'Inicia sesión' : 'Crea tu cuenta'}</h1>
        {mode === 'signup' && (
          <label>
            Nombre
            <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Tu nombre" required />
          </label>
        )}
        <label>
          Correo
          <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="nombre@empresa.com" required />
        </label>
        <label>
          Contraseña
          <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="Mínimo 6 caracteres" minLength={6} required />
        </label>
        {msg && <div className={'auth-msg ' + msg.kind}>{msg.text}</div>}
        <button className="btn primary big" disabled={busy}>
          {busy ? 'Un momento…' : mode === 'login' ? 'Entrar' : 'Crear cuenta'}
        </button>
        {mode === 'login' && (
          <button
            type="button"
            className="link-btn"
            onClick={async () => {
              if (!email) return setMsg({ kind: 'error', text: 'Escribe tu correo arriba y vuelve a pulsar.' });
              const { error } = await supabase.auth.resetPasswordForEmail(email, { redirectTo: window.location.origin });
              setMsg(error ? { kind: 'error', text: error.message } : { kind: 'ok', text: 'Si el correo existe, te enviamos un enlace para crear una nueva contraseña.' });
            }}
          >
            ¿Olvidaste tu contraseña?
          </button>
        )}
        <button
          type="button"
          className="link-btn"
          onClick={() => { setMode(mode === 'login' ? 'signup' : 'login'); setMsg(null); }}
        >
          {mode === 'login' ? '¿No tienes cuenta? Regístrate' : '¿Ya tienes cuenta? Inicia sesión'}
        </button>
      </form>
    </div>
  );
}
