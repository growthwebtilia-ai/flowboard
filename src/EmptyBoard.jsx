import { useState } from 'react';
import { supabase } from './supabase.js';
import { useApp } from './ui.jsx';

const TEMPLATES = [
  { id: 'basic', title: 'Seguimiento de tareas', desc: 'Tres grupos (Por hacer, En curso, Hecho) con tareas de ejemplo para que veas cómo funciona.',
    groups: [
      ['Por hacer', '#579bfc', [['Mi primera tarea', 'pendiente'], ['Invitar a mi equipo', 'pendiente']]],
      ['En curso', '#fdab3d', [['Tarea en progreso (de ejemplo)', 'en_proceso']]],
      ['Hecho', '#00c875', [['Crear mi tablero', 'hecho']]],
    ] },
  { id: 'empty', title: 'Empezar en blanco', desc: 'Un solo grupo vacío para que armes todo a tu manera.', groups: [['Tareas', '#579bfc', []]] },
];

export default function EmptyBoard({ board, onDone }) {
  const { notify } = useApp();
  const [busy, setBusy] = useState(false);
  const create = async (tpl) => {
    setBusy(true);
    for (let gi = 0; gi < tpl.groups.length; gi += 1) {
      const [name, color, items] = tpl.groups[gi];
      const g = await supabase.from('groups').insert({ board_id: board.id, name, color, position: gi + 1 }).select().single();
      if (g.error) { setBusy(false); return notify(g.error.message, 'error'); }
      if (items.length) {
        const r = await supabase.from('items').insert(items.map(([n, status], k) => ({ board_id: board.id, group_id: g.data.id, name: n, status, position: k + 1 })));
        if (r.error) { setBusy(false); return notify(r.error.message, 'error'); }
      }
    }
    setBusy(false);
    onDone();
  };
  return (
    <div className="eb-empty">
      <h3>Este tablero está vacío</h3>
      <p className="muted">Elige cómo empezar. Podrás cambiarlo todo después.</p>
      <div className="eb-tpls">
        {TEMPLATES.map((t) => (
          <button key={t.id} className="eb-tpl" disabled={busy} onClick={() => create(t)}>
            <b>{t.title}</b><span>{t.desc}</span>
          </button>
        ))}
      </div>
    </div>
  );
}
