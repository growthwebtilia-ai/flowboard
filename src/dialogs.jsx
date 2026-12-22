// Ventanas propias de Flowboard (reemplazan window.prompt y window.confirm)
import { useEffect, useState } from 'react';
import { Modal } from './ui.jsx';

let show = null;
const open = (req) => new Promise((resolve) => (show ? show({ ...req, resolve }) : resolve(null)));

export const askText = (title, value = '', { hint, ok = 'Guardar', multiline = false } = {}) => open({ kind: 'text', title, value, hint, ok, multiline });
export const askConfirm = async (message, { title = 'Confirmar', ok = 'Aceptar', danger = false } = {}) => !!(await open({ kind: 'confirm', title, message, ok, danger }));
/* devuelve null si se cancela; si no, { checked } */
export const askOption = (title, message, option, { ok = 'Aceptar' } = {}) => open({ kind: 'option', title, message, option, ok });

function Dialog({ req, done }) {
  const [value, setValue] = useState(req.value || '');
  const [checked, setChecked] = useState(false);
  const submit = (e) => {
    e?.preventDefault();
    done(req.kind === 'text' ? value : req.kind === 'option' ? { checked } : true);
  };
  const Field = req.multiline ? 'textarea' : 'input';
  return (
    <div className="dlg" onKeyDown={(e) => { if (e.key === 'Escape') { e.stopPropagation(); done(null); } }}>
      <Modal title={req.title} onClose={() => done(null)}>
        <form onSubmit={submit} className="dlg-form">
          {req.message && <p className="dlg-msg">{req.message}</p>}
          {req.kind === 'text' && (
            <Field autoFocus value={value} rows={req.multiline ? 3 : undefined} aria-label={req.title}
              onChange={(e) => setValue(e.target.value)} onFocus={(e) => e.target.select()} />
          )}
          {req.hint && <p className="dlg-msg muted">{req.hint}</p>}
          {req.kind === 'option' && <label className="dlg-check"><input type="checkbox" checked={checked} onChange={(e) => setChecked(e.target.checked)} /> {req.option}</label>}
          <div className="dlg-foot">
            <button type="button" className="btn" onClick={() => done(null)}>Cancelar</button>
            <button className={'btn ' + (req.danger ? 'danger' : 'primary')} autoFocus={req.kind !== 'text'}>{req.ok}</button>
          </div>
        </form>
      </Modal>
    </div>
  );
}

export function DialogHost() {
  const [req, setReq] = useState(null);
  useEffect(() => {
    show = (r) => setReq((prev) => { prev?.resolve(null); return r; });
    return () => { show = null; };
  }, []);
  if (!req) return null;
  return <Dialog key={req.title + (req.message || '')} req={req} done={(v) => { setReq(null); req.resolve(v); }} />;
}
