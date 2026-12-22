import { useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { Modal } from './ui.jsx';

const OPS = [
  { id: 'gt', label: 'es mayor que', v: true, types: ['numbers'] },
  { id: 'lt', label: 'es menor que', v: true, types: ['numbers'] },
  { id: 'eq', label: 'es igual a', v: true, types: ['numbers', 'text'] },
  { id: 'contains', label: 'contiene', v: true, types: ['text'] },
  { id: 'overdue', label: 'está vencida', v: false, types: ['date', 'timeline'] },
  { id: 'today', label: 'es hoy', v: false, types: ['date', 'timeline'] },
  { id: 'empty', label: 'está vacía', v: false, types: null },
  { id: 'notempty', label: 'tiene valor', v: false, types: null },
];
const COLORS = ['#df2f4a', '#fdab3d', '#ffcb00', '#00c875', '#579bff', '#a25ddc', '#797e93'];

export default function RulesModal({ col, onSave, onClose }) {
  const [rules, setRules] = useState(col.settings?.rules || []);
  const ops = OPS.filter((o) => !o.types || o.types.includes(col.type));
  const set = (i, p) => setRules((a) => a.map((r, j) => (j === i ? { ...r, ...p } : r)));
  return (
    <Modal title={`Color condicional · ${col.title}`} onClose={onClose}>
      <div className="auto-wrap">
        <p className="muted auto-note">La primera regla que se cumpla pinta la celda.</p>
        {rules.map((r, i) => {
          const def = OPS.find((o) => o.id === r.op);
          return (
            <div key={i} className="auto-row">
              <span>Si</span>
              <select className="sel" value={r.op} onChange={(e) => set(i, { op: e.target.value })}>{ops.map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}</select>
              {def?.v && <input className="le-input" style={{ maxWidth: 140 }} value={r.value ?? ''} onChange={(e) => set(i, { value: e.target.value })} />}
              <span className="rule-colors">{COLORS.map((c) => <button key={c} className={'rule-dot' + (r.color === c ? ' on' : '')} style={{ background: c }} onClick={() => set(i, { color: c })} aria-label={c} />)}</span>
              <button className="icon-btn del" onClick={() => setRules((a) => a.filter((_, j) => j !== i))} aria-label="Quitar"><Trash2 size={14} /></button>
            </div>
          );
        })}
        <button className="btn small" onClick={() => setRules((a) => [...a, { op: ops[0].id, value: '', color: COLORS[0] }])}><Plus size={14} /> Agregar regla</button>
        <div className="modal-foot"><button className="btn" onClick={onClose}>Cancelar</button><button className="btn primary" onClick={() => onSave(rules)}>Guardar</button></div>
      </div>
    </Modal>
  );
}
