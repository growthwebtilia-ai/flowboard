import { useState } from 'react';
import { MessageSquareText } from 'lucide-react';
import { fmtDate, isOverdue } from './constants.js';
import { Avatar } from './ui.jsx';
import { getVal } from './columns.jsx';

export default function KanbanView({ items, columns, groupId, members, counts, onMove, onOpen }) {
  const [over, setOver] = useState(null);
  const statusCols = columns.filter((c) => c.type === 'status');
  const gcol = statusCols.find((c) => c.id === groupId) || statusCols.find((c) => c.field === 'status') || statusCols[0];
  if (!gcol) return <div className="empty">Agrega una columna de estado para usar el Kanban.</div>;
  const labels = gcol.settings?.labels || [];
  const other = statusCols.find((c) => c.id !== gcol.id && c.field === 'priority') || statusCols.find((c) => c.id !== gcol.id);
  const cols = [...labels.map((l) => ({ key: l.id, label: l.label, color: l.color })), { key: '', label: 'Sin etiqueta', color: '#797e93' }];

  return (
    <div className="kanban">
      {cols.map((st) => {
        const key = st.key;
        const col = items.filter((i) => (getVal(i, gcol) || '') === key);
        if (key === '' && col.length === 0) return null;
        return (
          <div
            key={key || 'none'}
            className={'k-col' + (over === key ? ' over' : '')}
            onDragOver={(e) => { e.preventDefault(); setOver(key); }}
            onDragLeave={() => setOver((o) => (o === key ? null : o))}
            onDrop={(e) => {
              e.preventDefault();
              setOver(null);
              const id = e.dataTransfer.getData('text/plain');
              const it = items.find((x) => x.id === id);
              if (it && (getVal(it, gcol) || '') !== key) onMove(it, gcol, key);
            }}
          >
            <div className="k-head" style={{ background: st.color }}>
              {st.label} <span>/ {col.length}</span>
            </div>
            <div className="k-cards">
              {col.map((it) => {
                const person = members.find((m) => m.id === it.assignee_id);
                const ov = other ? (other.settings?.labels || []).find((l) => l.id === getVal(it, other)) : null;
                return (
                  <div
                    key={it.id}
                    className="k-card"
                    draggable
                    onDragStart={(e) => e.dataTransfer.setData('text/plain', it.id)}
                    onClick={() => onOpen(it.id)}
                  >
                    <div className="k-name">{it.name}</div>
                    <div className="k-meta">
                      {ov && <span className="k-tag" style={{ background: ov.color }}>{ov.label}</span>}
                      {it.due_date && <span className={'k-date' + (isOverdue(it) ? ' late' : '')}>{fmtDate(it.due_date)}</span>}
                      {counts[it.id] > 0 && <span className="k-chat"><MessageSquareText size={13} /> {counts[it.id]}</span>}
                      <span className="k-person"><Avatar person={person} size={24} /></span>
                    </div>
                  </div>
                );
              })}
              {col.length === 0 && <div className="k-empty">Arrastra tarjetas aquí</div>}
            </div>
          </div>
        );
      })}
    </div>
  );
}
