import { useEffect, useState } from 'react';
import {
  ArrowDownUp, CalendarDays, ChartColumn, ChartGantt, ChevronDown, Eye, EyeOff, FileText, Filter, Group as GroupIcon, Kanban, LayoutList, MoreHorizontal, Plus, Search, Trash2, UserCircle2, X,
} from 'lucide-react';
import { Avatar, Popover } from './ui.jsx';
import { getVal } from './columns.jsx';
import { askText } from './dialogs.jsx';

export const EMPTY_CFG = { q: '', persons: [], filters: [], sort: null, hidden: [], groupBy: null };
export const cfgOf = (v) => ({ ...EMPTY_CFG, ...(v?.config || {}) });
export const cfgActive = (c) => !!(c.q || c.persons.length || c.filters.length || c.sort);

// ---- filtrar / ordenar ----
function matches(it, col, vals) {
  const v = getVal(it, col);
  if (col.type === 'person') return vals.includes(v || '__none');
  if (Array.isArray(v)) return v.some((x) => vals.includes(x)) || (!v.length && vals.includes('__none'));
  if (col.type === 'checkbox') return vals.includes(v ? 'si' : 'no');
  return vals.includes(v ?? '__none') || (v == null && vals.includes('__none'));
}

export function applyCfg(items, cfg, columns) {
  let out = items.filter((i) => {
    if (cfg.q && !i.name.toLowerCase().includes(cfg.q.toLowerCase())) return false;
    if (cfg.persons.length && !cfg.persons.includes(i.assignee_id || '__none')) return false;
    for (const f of cfg.filters) {
      const col = columns.find((c) => c.id === f.col);
      if (col && f.values.length && !matches(i, col, f.values)) return false;
    }
    return true;
  });
  if (cfg.sort) {
    const col = columns.find((c) => c.id === cfg.sort.col);
    if (col) {
      const labels = col.settings?.labels || [];
      const key = (i) => {
        const v = col.type === 'timeline' ? i.due_date : getVal(i, col);
        if (col.type === 'status') return v ? labels.findIndex((l) => l.id === v) : 999;
        if (v == null || v === '') return null;
        if (Array.isArray(v)) return v.length;
        if (typeof v === 'object') return v.url || v.to || '';
        return v;
      };
      const dir = cfg.sort.dir === 'desc' ? -1 : 1;
      out = [...out].sort((a, b) => {
        const x = key(a); const y = key(b);
        if (x === null && y === null) return 0;
        if (x === null) return 1;
        if (y === null) return -1;
        return (x > y ? 1 : x < y ? -1 : 0) * dir;
      });
    }
  }
  return out;
}

const OPTS = (col, members) => {
  if (col.type === 'person') return [...members.map((m) => ({ id: m.id, label: m.full_name || m.email })), { id: '__none', label: 'Sin asignar' }];
  if (col.type === 'checkbox') return [{ id: 'si', label: 'Marcado' }, { id: 'no', label: 'Sin marcar' }];
  const l = (col.settings?.labels || []).map((x) => ({ id: x.id, label: x.label, color: x.color }));
  return [...l, { id: '__none', label: 'Vacío' }];
};
const FILTERABLE = ['status', 'dropdown', 'person', 'checkbox'];

// ---- barra de herramientas ----
export function Toolbar({ cfg, setCfg, columns, members, dirty, onSave, onReset, onAddItem, onAddGroup, onImport, kanban }) {
  const [searchOpen, setSearchOpen] = useState(false);
  const set = (p) => setCfg((c) => ({ ...c, ...p }));
  const fcols = columns.filter((c) => FILTERABLE.includes(c.type));
  const scols = columns.filter((c) => !['button', 'checkbox'].includes(c.type));
  const gcols = columns.filter((c) => c.type === 'status');
  const nF = cfg.filters.filter((f) => f.values.length).length;

  return (
    <div className="toolbar tb2">
      <div className="split">
        <button className="btn primary split-main" onClick={onAddItem}>Agregar elemento</button>
        <Popover width={200} className="split-pop" button={<span className="btn primary split-caret"><ChevronDown size={14} /></span>}>
          {(close) => (
            <div className="menu-list">
              <div className="menu-item" onClick={() => { close(); onAddItem(); }}>Agregar elemento</div>
              <div className="menu-item" onClick={() => { close(); onAddGroup(); }}>Agregar grupo nuevo</div>
              <div className="menu-item" onClick={() => { close(); onImport(); }}>Importar elementos</div>
            </div>
          )}
        </Popover>
      </div>

      {searchOpen || cfg.q ? (
        <div className="search tb-search">
          <Search size={15} />
          <input autoFocus placeholder="Buscar este tablero" value={cfg.q} onChange={(e) => set({ q: e.target.value })}
            onBlur={() => !cfg.q && setSearchOpen(false)} />
          {cfg.q && <button className="icon-btn" onClick={() => { set({ q: '' }); setSearchOpen(false); }}><X size={14} /></button>}
        </div>
      ) : (
        <button className="tb-btn" onClick={() => setSearchOpen(true)}><Search size={15} /> Buscar</button>
      )}

      <Popover width={260} button={<span className={'tb-btn' + (cfg.persons.length ? ' on' : '')}><UserCircle2 size={15} /> Persona{cfg.persons.length ? ` / ${cfg.persons.length}` : ''}</span>}>
        {() => (
          <div className="menu-list">
            <div className="menu-title">Filtrar este tablero por persona</div>
            <div className="person-pick">
              {members.map((m) => (
                <button key={m.id} className={'pp' + (cfg.persons.includes(m.id) ? ' on' : '')} title={m.full_name || m.email}
                  onClick={() => set({ persons: cfg.persons.includes(m.id) ? cfg.persons.filter((x) => x !== m.id) : [...cfg.persons, m.id] })}>
                  <Avatar person={m} size={30} />
                </button>
              ))}
              <button className={'pp none' + (cfg.persons.includes('__none') ? ' on' : '')} title="Sin asignar"
                onClick={() => set({ persons: cfg.persons.includes('__none') ? cfg.persons.filter((x) => x !== '__none') : [...cfg.persons, '__none'] })}>
                <Avatar person={null} size={30} />
              </button>
            </div>
          </div>
        )}
      </Popover>

      <Popover width={330} button={<span className={'tb-btn' + (nF ? ' on' : '')}><Filter size={15} /> Filtrar{nF ? ` / ${nF}` : ''} <ChevronDown size={12} /></span>}>
        {() => (
          <div className="menu-list filter-pop">
            <div className="menu-title">Filtro avanzado</div>
            {cfg.filters.map((f, i) => {
              const col = columns.find((c) => c.id === f.col) || fcols[0];
              return (
                <div key={i} className="filter-row">
                  <select className="sel" value={f.col} onChange={(e) => set({ filters: cfg.filters.map((x, j) => (j === i ? { col: e.target.value, values: [] } : x)) })}>
                    {fcols.map((c) => <option key={c.id} value={c.id}>{c.title}</option>)}
                  </select>
                  <button className="icon-btn" onClick={() => set({ filters: cfg.filters.filter((_, j) => j !== i) })}><X size={14} /></button>
                  <div className="chips">
                    {OPTS(col, members).map((o) => (
                      <button key={o.id} className={'chip' + (f.values.includes(o.id) ? ' on' : '')} style={f.values.includes(o.id) && o.color ? { background: o.color, borderColor: o.color } : undefined}
                        onClick={() => set({ filters: cfg.filters.map((x, j) => (j === i ? { ...x, values: x.values.includes(o.id) ? x.values.filter((v) => v !== o.id) : [...x.values, o.id] } : x)) })}>
                        {o.label}
                      </button>
                    ))}
                  </div>
                </div>
              );
            })}
            {fcols.length > 0 && (
              <button className="btn small" onClick={() => set({ filters: [...cfg.filters, { col: fcols[0].id, values: [] }] })}><Plus size={14} /> Nuevo filtro</button>
            )}
            {cfg.filters.length > 0 && <button className="link-btn" onClick={() => set({ filters: [] })}>Borrar filtros</button>}
          </div>
        )}
      </Popover>

      <Popover width={250} button={<span className={'tb-btn' + (cfg.sort ? ' on' : '')}><ArrowDownUp size={15} /> Ordenar{cfg.sort ? ' / 1' : ''}</span>}>
        {() => (
          <div className="menu-list">
            <div className="menu-title">Ordenar por columna</div>
            <select className="sel" value={cfg.sort?.col || ''} onChange={(e) => set({ sort: e.target.value ? { col: e.target.value, dir: cfg.sort?.dir || 'asc' } : null })}>
              <option value="">Elige una columna</option>
              {scols.map((c) => <option key={c.id} value={c.id}>{c.title}</option>)}
            </select>
            {cfg.sort && (
              <div className="seg">
                <button className={cfg.sort.dir === 'asc' ? 'on' : ''} onClick={() => set({ sort: { ...cfg.sort, dir: 'asc' } })}>Ascendente</button>
                <button className={cfg.sort.dir === 'desc' ? 'on' : ''} onClick={() => set({ sort: { ...cfg.sort, dir: 'desc' } })}>Descendente</button>
              </div>
            )}
            {cfg.sort && <button className="link-btn" onClick={() => set({ sort: null })}>Quitar orden</button>}
          </div>
        )}
      </Popover>

      {!kanban && (
        <Popover width={240} button={<span className={'tb-btn' + (cfg.hidden.length ? ' on' : '')}><EyeOff size={15} /> Ocultar{cfg.hidden.length ? ` / ${cfg.hidden.length}` : ''}</span>}>
          {() => (
            <div className="menu-list">
              <div className="menu-title">Mostrar u ocultar columnas</div>
              {columns.map((c) => {
                const off = cfg.hidden.includes(c.id);
                return (
                  <div key={c.id} className="menu-item" onClick={() => set({ hidden: off ? cfg.hidden.filter((x) => x !== c.id) : [...cfg.hidden, c.id] })}>
                    {off ? <EyeOff size={14} /> : <Eye size={14} />} <span style={{ opacity: off ? 0.5 : 1 }}>{c.title}</span>
                  </div>
                );
              })}
            </div>
          )}
        </Popover>
      )}

      <Popover width={230} button={<span className={'tb-btn' + (cfg.groupBy ? ' on' : '')}><GroupIcon size={15} /> {kanban ? 'Agrupar por' : 'Agrupar por'}{cfg.groupBy ? ' / 1' : ''}</span>}>
        {(close) => (
          <div className="menu-list">
            <div className="menu-title">{kanban ? 'Columnas del Kanban' : 'Agrupar por columna'}</div>
            {!kanban && <div className={'menu-item' + (!cfg.groupBy ? ' on' : '')} onClick={() => { set({ groupBy: null }); close(); }}>Grupos del tablero</div>}
            {gcols.map((c) => (
              <div key={c.id} className={'menu-item' + (cfg.groupBy === c.id ? ' on' : '')} onClick={() => { set({ groupBy: c.id }); close(); }}>{c.title}</div>
            ))}
          </div>
        )}
      </Popover>

      {(dirty || cfgActive(cfg)) && (
        <div className="tb-save">
          {dirty && <button className="btn small primary" onClick={onSave}>Guardar vista</button>}
          <button className="link-btn" onClick={onReset}>Restablecer</button>
        </div>
      )}
    </div>
  );
}

// ---- pestañas de vistas ----
const ICON = { table: LayoutList, kanban: Kanban, doc: FileText, calendar: CalendarDays, gantt: ChartGantt, report: ChartColumn };
export function ViewTabs({ views, activeId, onSelect, onAdd, onRename, onDelete }) {
  return (
    <div className="tabs">
      {views.map((v) => {
        const I = ICON[v.type] || LayoutList;
        const on = v.id === activeId;
        return (
          <div key={v.id} className={'tab' + (on ? ' active' : '')} onClick={() => onSelect(v.id)}>
            <I size={15} /> <span>{v.name}</span>
            {on && (
              <Popover width={190} className="tab-pop" button={<span className="tab-more"><MoreHorizontal size={14} /></span>}>
                {(close) => (
                  <div className="menu-list">
                    <div className="menu-item" onClick={async () => { close(); const n = await askText('Nombre de la vista', v.name); if (n && n.trim()) onRename(v, n.trim()); }}>Cambiar nombre</div>
                    {views.length > 1 && <div className="menu-item danger" onClick={() => { close(); onDelete(v); }}><Trash2 size={14} /> Eliminar vista</div>}
                  </div>
                )}
              </Popover>
            )}
          </div>
        );
      })}
      <Popover width={220} className="tab-pop" button={<span className="tab add" title="Agregar vista"><Plus size={15} /></span>}>
        {(close) => (
          <div className="menu-list">
            <div className="menu-title">Agregar vista</div>
            <div className="menu-item" onClick={() => { close(); onAdd('table'); }}><LayoutList size={14} /> Tabla</div>
            <div className="menu-item" onClick={() => { close(); onAdd('kanban'); }}><Kanban size={14} /> Kanban</div>
            <div className="menu-item" onClick={() => { close(); onAdd('calendar'); }}><CalendarDays size={14} /> Calendario</div>
            <div className="menu-item" onClick={() => { close(); onAdd('gantt'); }}><ChartGantt size={14} /> Gantt (cronograma)</div>
            <div className="menu-item" onClick={() => { close(); onAdd('report'); }}><ChartColumn size={14} /> Reportes</div>
            <div className="menu-item" onClick={() => { close(); onAdd('doc'); }}><FileText size={14} /> Documento</div>
          </div>
        )}
      </Popover>
    </div>
  );
}

// ---- vista Documento ----
export function DocView({ view, onSave }) {
  const [title, setTitle] = useState(view.config?.title || view.name);
  const [body, setBody] = useState(view.config?.doc || '');
  useEffect(() => {
    const t = setTimeout(() => {
      if (title !== (view.config?.title || view.name) || body !== (view.config?.doc || '')) onSave({ ...view.config, title, doc: body });
    }, 700);
    return () => clearTimeout(t);
  }, [title, body]); // eslint-disable-line
  return (
    <div className="doc-view">
      <input className="doc-title" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Título del documento" />
      <textarea className="doc-body" value={body} onChange={(e) => setBody(e.target.value)}
        placeholder={'Escribe aquí el proceso, la guía o las notas del tablero.\nSe guarda automáticamente.'} />
    </div>
  );
}
