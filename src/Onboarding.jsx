import { useEffect, useState } from 'react';
import { supabase, ARRIVED_BY_LINK } from './supabase.js';
import './styles8.css';

const STEPS = [
  ['👋', 'Bienvenido a Flowboard', 'Aquí organizas el trabajo de tu equipo en tableros: tareas, responsables, fechas y conversaciones en un solo lugar.'],
  ['🗂️', 'Empieza con un tablero', 'En el menú lateral toca «Agregar tablero». Si el tablero está vacío, te ofrecemos una plantilla lista para usar. También puedes importar un Excel de monday.'],
  ['💬', 'Conversa en cada tarea', 'El globo de cada fila abre el panel: actualizaciones, archivos, checklist y actividad. Menciona con @ y avisamos por correo.'],
  ['🔔', 'No te pierdas nada', 'La campana junta tus avisos y abre el Feed de actualizaciones, donde también puedes responder. ¿Dudas? Perfil → Obtener ayuda → Escribir a soporte.'],
];

export default function Onboarding() {
  const [uid, setUid] = useState(null);
  const [show, setShow] = useState(false);
  const [i, setI] = useState(0);

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => setUid(data.session?.user?.id || null));
    const { data } = supabase.auth.onAuthStateChange((_e, s) => setUid(s?.user?.id || null));
    return () => data.subscription.unsubscribe();
  }, []);

  useEffect(() => {
    if (!uid || ARRIVED_BY_LINK) return;
    try { if (!localStorage.getItem('fb_onb_' + uid)) setShow(true); } catch { /* sin almacenamiento: no mostrar */ }
  }, [uid]);

  const done = () => {
    try { localStorage.setItem('fb_onb_' + uid, '1'); } catch { /* nada */ }
    setShow(false);
  };
  if (!show) return null;
  const [icon, title, text] = STEPS[i];
  const last = i === STEPS.length - 1;
  return (
    <div className="modal-bg" style={{ zIndex: 120 }} role="dialog" aria-label="Bienvenida">
      <div className="modal ob-card">
        <div className="ob-icon">{icon}</div>
        <h3>{title}</h3>
        <p>{text}</p>
        <div className="ob-dots">{STEPS.map((_, k) => <span key={k} className={k === i ? 'on' : ''} />)}</div>
        <div className="ob-row">
          <button className="link-btn" onClick={done}>Omitir</button>
          <div>
            {i > 0 && <button className="btn" onClick={() => setI(i - 1)}>Atrás</button>}{' '}
            <button className="btn primary" onClick={() => (last ? done() : setI(i + 1))}>{last ? 'Empezar' : 'Siguiente'}</button>
          </div>
        </div>
      </div>
    </div>
  );
}
