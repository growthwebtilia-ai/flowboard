import { useCallback, useEffect, useState } from 'react';
import { Copy, Trash2 } from 'lucide-react';
import { Modal, useApp } from './ui.jsx';
import { askConfirm } from './dialogs.jsx';
import { supabase, SUPABASE_URL } from './supabase.js';

const BASE = `${SUPABASE_URL}/functions/v1/mcp`;
const dt = new Intl.DateTimeFormat('es', { day: 'numeric', month: 'short', year: 'numeric' });

export default function ConnectModal({ onClose }) {
  const { notify } = useApp();
  const [tokens, setTokens] = useState([]);
  const [fresh, setFresh] = useState(null);
  const [name, setName] = useState('Claude');

  const load = useCallback(async () => {
    const { data } = await supabase.from('api_tokens').select('id,name,created_at,last_used_at').order('created_at', { ascending: false });
    setTokens(data || []);
  }, []);
  useEffect(() => { load(); }, [load]);

  const create = async () => {
    const { data, error } = await supabase.rpc('create_api_token', { p_name: name });
    if (error) return notify(error.message, 'error');
    setFresh(data);
    load();
  };
  const revoke = async (id) => {
    if (!(await askConfirm('¿Revocar este acceso? Claude dejará de poder usarlo.', { ok: 'Revocar', danger: true }))) return;
    const { error } = await supabase.from('api_tokens').delete().eq('id', id);
    if (error) return notify(error.message, 'error');
    load();
  };
  const copy = async (text) => {
    try { await navigator.clipboard.writeText(text); notify('Copiado', 'ok'); } catch { notify('Selecciónalo y cópialo a mano.', 'error'); }
  };
  const url = fresh ? `${BASE}?key=${fresh}` : '';

  return (
    <Modal title="Conectar Flowboard con Claude" onClose={onClose}>
      <div style={{ display: 'grid', gap: 12 }}>
        <p className="muted" style={{ margin: 0 }}>
          Genera un enlace personal y agrégalo en Claude como conector personalizado (Configuración → Conectores → Agregar conector personalizado).
          Claude podrá ver tus tableros, crear y asignar tareas, cambiar estados y comentar, siempre con tus permisos.
        </p>
        <div style={{ display: 'flex', gap: 8 }}>
          <input className="sel" style={{ flex: 1 }} value={name} onChange={(e) => setName(e.target.value)} placeholder="Nombre del acceso" />
          <button className="btn primary" onClick={create}>Generar enlace</button>
        </div>
        {fresh && (
          <div className="token-box">
            <b>Copia este enlace ahora: no se vuelve a mostrar.</b>
            <code>{url}</code>
            <button className="btn small" onClick={() => copy(url)}><Copy size={14} /> Copiar enlace</button>
            <small className="muted">Trátalo como una contraseña: quien lo tenga actúa como tú.</small>
          </div>
        )}
        {tokens.length > 0 && (
          <div className="import-list">
            {tokens.map((t) => (
              <div key={t.id} className="import-row">
                <span><b>{t.name}</b><br /><small>Creado {dt.format(new Date(t.created_at))}{t.last_used_at ? ` · usado ${dt.format(new Date(t.last_used_at))}` : ' · sin usar'}</small></span>
                <button className="icon-btn del-board" onClick={() => revoke(t.id)} aria-label="Revocar"><Trash2 size={16} /></button>
              </div>
            ))}
          </div>
        )}
      </div>
    </Modal>
  );
}
