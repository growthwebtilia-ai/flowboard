import { useRef, useState } from 'react';
import { Upload } from 'lucide-react';
import { Modal, useApp } from './ui.jsx';
import { countOf, importBoard, readFiles } from './importer.js';

export default function ImportModal({ me, onClose, onDone }) {
  const { notify } = useApp();
  const inp = useRef(null);
  const [boards, setBoards] = useState([]);
  const [busy, setBusy] = useState(false);
  const [sel, setSel] = useState({});

  const pick = async (files) => {
    if (!files.length) return;
    setBusy(true);
    try {
      const b = await readFiles(Array.from(files));
      if (!b.length) notify('No encontré tableros en ese archivo.', 'error');
      setBoards(b);
      setSel(Object.fromEntries(b.map((_, i) => [i, true])));
    } catch (e) {
      notify('No pude leer el archivo: ' + e.message, 'error');
    }
    setBusy(false);
  };

  const run = async () => {
    setBusy(true);
    let last = null;
    let ok = 0;
    for (let i = 0; i < boards.length; i++) {
      if (!sel[i]) continue;
      try { last = await importBoard(boards[i], [me], () => {}); ok++; }
      catch (e) { notify(`Error en "${boards[i].name}": ${e.message}`, 'error'); }
    }
    setBusy(false);
    if (ok) { notify(`${ok} tablero(s) importado(s).`, 'ok'); await onDone(last?.id); }
  };

  return (
    <Modal title="Importar tableros" onClose={onClose}>
      <div style={{ display: 'grid', gap: 12 }}>
        <p className="muted" style={{ margin: 0 }}>
          En monday abre el tablero → menú ⋯ → Exportar tablero → Excel. Sube aquí ese archivo (.xlsx o .csv). Se conservan grupos, subelementos, estado, prioridad, tipo y fechas.
        </p>
        <div className="import-drop"
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => { e.preventDefault(); pick(e.dataTransfer.files); }}>
          <button className="btn" onClick={() => inp.current.click()} disabled={busy}><Upload size={16} /> Elegir archivos</button>
          <input ref={inp} type="file" accept=".xlsx,.xls,.csv" multiple hidden onChange={(e) => pick(e.target.files)} />
          <div style={{ marginTop: 8 }}>o arrástralos aquí (puedes subir varios)</div>
        </div>
        {boards.length > 0 && (
          <>
            <div className="import-list">
              {boards.map((b, i) => {
                const c = countOf(b);
                return (
                  <label key={i} className="import-row">
                    <span><input type="checkbox" checked={!!sel[i]} onChange={(e) => setSel({ ...sel, [i]: e.target.checked })} /> <b>{b.name}</b></span>
                    <small>{c.groups} grupos · {c.items} elementos · {c.subs} subelementos</small>
                  </label>
                );
              })}
            </div>
            <button className="btn primary" onClick={run} disabled={busy || !Object.values(sel).some(Boolean)}>
              {busy ? 'Importando…' : 'Importar seleccionados'}
            </button>
          </>
        )}
      </div>
    </Modal>
  );
}
