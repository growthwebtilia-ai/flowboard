import { createContext, useContext, useEffect, useRef, useState } from 'react';
import { avatarColor, initials } from './constants.js';

export const AppCtx = createContext({ notify: () => {}, me: null });
export const useApp = () => useContext(AppCtx);

export function Popover({ button, children, width = 220, className = '' }) {
  const [open, setOpen] = useState(false);
  const [style, setStyle] = useState({});
  const ref = useRef(null);
  const menuRef = useRef(null);

  const toggle = () => {
    if (!open && ref.current) {
      const r = ref.current.getBoundingClientRect();
      const left = Math.max(8, Math.min(r.left, window.innerWidth - width - 8));
      if (window.innerHeight - r.bottom < 300 && r.top > 300) {
        setStyle({ bottom: window.innerHeight - r.top + 4, left, width });
      } else {
        setStyle({ top: r.bottom + 4, left, width });
      }
    }
    setOpen((o) => !o);
  };

  useEffect(() => {
    if (!open) return;
    const down = (e) => {
      if (ref.current?.contains(e.target) || menuRef.current?.contains(e.target)) return;
      setOpen(false);
    };
    const scroll = (e) => {
      if (menuRef.current?.contains(e.target)) return;
      setOpen(false);
    };
    document.addEventListener('mousedown', down);
    window.addEventListener('scroll', scroll, true);
    return () => {
      document.removeEventListener('mousedown', down);
      window.removeEventListener('scroll', scroll, true);
    };
  }, [open]);

  return (
    <div className={'pop ' + className} ref={ref}>
      <div className="pop-trigger" onClick={toggle}>{button}</div>
      {open && (
        <div className="pop-menu" ref={menuRef} style={style}>
          {typeof children === 'function' ? children(() => setOpen(false)) : children}
        </div>
      )}
    </div>
  );
}

export function Avatar({ person, size = 26 }) {
  if (!person) return <span className="avatar blank" style={{ width: size, height: size }} />;
  return (
    <span
      className="avatar"
      title={person.full_name || person.email}
      style={{ width: size, height: size, background: avatarColor(person), fontSize: size * 0.4 }}
    >
      {initials(person)}
    </span>
  );
}

export function EditableText({ value, onSave, placeholder = '', className = '', multiline = false }) {
  const [edit, setEdit] = useState(false);
  const [v, setV] = useState(value || '');
  useEffect(() => setV(value || ''), [value]);

  if (!edit) {
    return (
      <div className={'et ' + className} onClick={() => setEdit(true)} title="Clic para editar">
        {value || <span className="ph">{placeholder}</span>}
      </div>
    );
  }

  const commit = () => {
    setEdit(false);
    const nv = v.trim();
    if (nv !== (value || '')) onSave(nv);
  };

  const common = {
    autoFocus: true,
    className: 'et-input ' + className,
    value: v,
    onChange: (e) => setV(e.target.value),
    onBlur: commit,
  };

  return multiline ? (
    <textarea
      {...common}
      rows={2}
      onKeyDown={(e) => {
        if (e.key === 'Escape') { setV(value || ''); setEdit(false); }
      }}
    />
  ) : (
    <input
      {...common}
      onKeyDown={(e) => {
        if (e.key === 'Enter') e.currentTarget.blur();
        if (e.key === 'Escape') { setV(value || ''); setEdit(false); }
      }}
    />
  );
}

export function Toasts({ toasts }) {
  return (
    <div className="toasts">
      {toasts.map((t) => (
        <div key={t.id} className={'toast ' + t.kind}>{t.msg}</div>
      ))}
    </div>
  );
}

export function Modal({ title, onClose, children }) {
  return (
    <div className="modal-bg" onMouseDown={onClose}>
      <div className="modal" onMouseDown={(e) => e.stopPropagation()}>
        <div className="modal-head">
          <h3>{title}</h3>
          <button className="icon-btn" onClick={onClose} aria-label="Cerrar">×</button>
        </div>
        {children}
      </div>
    </div>
  );
}
