import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronDown, ChevronRight, Copy, MessageSquarePlus,
  MessageSquareText, Plus, Trash2, UserPlus, X,
} from 'lucide-react';
import { supabase } from './supabase.js';
import { GROUP_COLORS } from './constants.js';
import { Avatar, EditableText, Modal, Popover, useApp } from './ui.jsx';
import { AddColumn, ButtonModal, COLUMN_TYPES, Cell, ColumnHead, LabelsModal, cellClass, defaultSettings, getVal, patchFor, ruleStyle } from './columns.jsx';
import RulesModal from './Rules.jsx';
import { CalendarView, GanttView, ReportView } from './ViewsExtra.jsx';
import { DocView, EMPTY_CFG, Toolbar, ViewTabs, applyCfg, cfgOf } from './views.jsx';
import ItemPanel from './ItemPanel.jsx';
import { askConfirm } from './dialogs.jsx';
import KanbanView from './KanbanView.jsx';
import EmptyBoard from './EmptyBoard.jsx';

const gridOf = (cols) => `6px 34px minmax(var(--namew, 260px),1fr) ${cols.map((c) => c.width + 'px').join(' ')} 64px`;
const minW = (cols) => `calc(var(--namew, 260px) + ${6 + 34 + cols.reduce((s, c) => s + c.width, 0) + 64}px)`;

function ColumnHeader({ columns, api, sel, ids }) {
  const all = ids.length > 0 && ids.every((i) => sel.has(i));
  return (
    <div className="grid head" style={{ gridTemplateColumns: gridOf(columns) }}>
      <div /><div className="cell cb"><input type="checkbox" checked={all} onChange={() => sel.many(ids, !all)} aria-label="Seleccionar grupo" /></div><div className="h-name">Elemento</div>
      {columns.map((c) => <ColumnHead key={c.id} col={c} api={api} />)}
      <div className="add-col"><AddColumn api={api} /></div>
    </div>
  );
}

function RowCells({ it, group, columns, members, counts, api, onOpen, openId, isSub, lead, sel }) {
  const g = gridOf(columns);
  return (
    <div className={'grid row' + (isSub ? ' sub' : '') + (openId === it.id ? ' open' : '')} style={{ gridTemplateColumns: g }}>
      <div className="bar" />
      <div className="cell cb"><input type="checkbox" checked={sel.has(it.id)} onChange={() => sel.toggle(it.id)} aria-label="Seleccionar" /></div>
      <div className="cell name">
        {lead}
        <EditableText value={it.name} onSave={(v) => v && api.updateItem(it.id, { name: v })} />
        <button className={'chat-btn' + (counts[it.id] ? ' has' : '')} onClick={() => onOpen(it.id)} aria-label="Abrir actualizaciones">
          {counts[it.id] ? <><MessageSquareText size={16} /><b>{counts[it.id]}</b></> : <MessageSquarePlus size={16} />}
        </button>
      </div>
      {columns.map((c) => (
        <div key={c.id} data-label={c.title} className={'cell ' + cellClass(c)} style={ruleStyle(c, it)}>
          <Cell col={c} item={it} members={members} api={api} group={group} columns={columns} />
        </div>
      ))}
      <div className="cell center acts">
        {!isSub && <button className="icon-btn del dup" onClick={() => api.duplicateItem(it)} aria-label="Duplicar elemento" title="Duplicar"><Copy size={15} /></button>}
        <button className="icon-btn del" onClick={() => api.deleteItem(it)} aria-label="Eliminar elemento"><Trash2 size={15} /></button>
      </div>
    </div>
  );
}

function ItemRows({ it, subs, group, columns, members, counts, api, onOpen, openId, sel }) {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState('');
  const add = () => {
    const n = name.trim();
    if (!n) return;
    api.addItem(group.id, n, it.id);
    setName('');
  };
  const lead = (
    <button className="icon-btn exp" onClick={() => setOpen((o) => !o)} aria-label="Subelementos">
      {open ? <ChevronDown size={15} /> : <ChevronRight size={15} />}
      {subs.length > 0 && <span className="sub-count">{subs.length}</span>}
    </button>
  );
  return (
    <>
      <RowCells it={it} group={group} columns={columns} members={members} counts={counts} api={api} onOpen={onOpen} openId={openId} lead={lead} sel={sel} />
      {open && subs.map((s) => (
        <RowCells key={s.id} it={s} isSub group={group} columns={columns} members={members} counts={counts} api={api} onOpen={onOpen} openId={openId} sel={sel} />
      ))}
      {open && (
        <div className="grid row add-row sub" style={{ gridTemplateColumns: gridOf(columns) }}>
          <div className="bar dim" /><div className="cell cb" />
          <div className="cell name">
            <Plus size={14} className="plus" />
            <input className="add-input" placeholder="Agregar subelemento" value={name}
              onChange={(e) => setName(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && add()} onBlur={add} />
          </div>
        </div>
      )}
    </>
  );
}

function SummaryCell({ col, items }) {
  if (col.type === 'status' && items.length) {
    const labels = col.settings?.labels || [];
    const field = col.field;
    const counts = labels.map((l) => ({ l, n: items.filter((i) => (field && field !== 'timeline' ? i[field] : (i.values || {})[col.id]) === l.id).length })).filter((x) => x.n);
    return (
      <div className="status-bar">
        {counts.map((x) => <span key={x.l.id} style={{ background: x.l.color, flex: x.n }} title={`${x.l.label}: ${x.n}`} />)}
      </div>
    );
  }
  if (col.type === 'numbers') {
    const sum = items.reduce((s, i) => s + (Number(col.field === 'amount' ? i.amount : (i.values || {})[col.id]) || 0), 0);
    return <div className="sum">{items.length > 0 && sum !== 0 ? sum.toLocaleString('es') : ''}</div>;
  }
  return null;
}

function Group({ group, items, subsOf, columns, members, counts, collapsed, onToggle, api, onOpen, openId, sel }) {
  const [name, setName] = useState('');
  const nSubs = items.reduce((s, i) => s + (subsOf[i.id]?.length || 0), 0);

  const add = () => {
    const n = name.trim();
    if (!n) return;
    api.addItem(group.id, n);
    setName('');
  };

  return (
    <section className="group" style={{ '--gc': group.color }}>
      <header className="group-head">
        <button className="icon-btn gc" onClick={onToggle} aria-label="Plegar grupo">
          {collapsed ? <ChevronRight size={18} /> : <ChevronDown size={18} />}
        </button>
        {group.virtual ? <span className="group-title static">{group.name}</span> : <EditableText className="group-title" value={group.name} onSave={(v) => v && api.updateGroup(group.id, { name: v })} />}
        <span className="group-count">{items.length} {items.length === 1 ? 'Elemento' : 'Elementos'}{nSubs > 0 ? ` / ${nSubs} Subelementos` : ''}</span>
        {!group.virtual && <Popover width={210} button={<span className="group-menu-btn">⋯</span>}>
          {(close) => (
            <div className="menu-list">
              <div className="menu-title">Color del grupo</div>
              <div className="swatches">
                {GROUP_COLORS.map((c) => (
                  <span key={c} className="swatch" style={{ background: c }} onClick={() => { api.updateGroup(group.id, { color: c }); close(); }} />
                ))}
              </div>
              <div className="menu-item danger" onClick={() => { close(); api.deleteGroup(group); }}>
                <Trash2 size={15} /> Eliminar grupo
              </div>
            </div>
          )}
        </Popover>}
      </header>

      {!collapsed && (
        <div className="table-scroll">
          <div className="table" style={{ minWidth: minW(columns) }}>
            <ColumnHeader columns={columns} api={api} sel={sel} ids={items.map((i) => i.id)} />
            {items.map((it) => (
              <ItemRows key={it.id} it={it} subs={subsOf[it.id] || []} group={group} columns={columns} members={members} counts={counts}
                api={api} onOpen={onOpen} openId={openId} sel={sel} />
            ))}

            {!group.virtual && <div className="grid row add-row" style={{ gridTemplateColumns: gridOf(columns) }}>
              <div className="bar dim" /><div className="cell cb" />
              <div className="cell name">
                <Plus size={15} className="plus" />
                <input
                  className="add-input" placeholder="Agregar elemento" value={name}
                  onChange={(e) => setName(e.target.value)}
                  onKeyDown={(e) => e.key === 'Enter' && add()}
                  onBlur={add}
                />
              </div>
            </div>}

            <div className="grid summary" style={{ gridTemplateColumns: gridOf(columns) }}>
              <div /><div /><div />
              {columns.map((c) => (
                <div key={c.id} className="cell fillcell"><SummaryCell col={c} items={items} /></div>
              ))}
              <div />
            </div>
          </div>
        </div>
      )}
    </section>
  );
}

export default function Board({ board, me, onBoardUpdate, onBoardDelete, initialOpen }) {
  const { notify } = useApp();
  const [groups, setGroups] = useState([]);
  const [items, setItems] = useState([]);
  const [columns, setColumns] = useState([]);
  const [labelCol, setLabelCol] = useState(null);
  const [btnCol, setBtnCol] = useState(null);
  const [ruleCol, setRuleCol] = useState(null);
  const [members, setMembers] = useState([]);
  const [counts, setCounts] = useState({});
  const [loading, setLoading] = useState(true);
  const [views, setViews] = useState([]);
  const [activeId, setActiveId] = useState(null);
  const [cfg, setCfg] = useState(EMPTY_CFG);
  const [selected, setSelected] = useState(() => new Set());
  const [collapsed, setCollapsed] = useState({});
  const [openId, setOpenId] = useState(initialOpen || null);
  const firstOpen = useRef(initialOpen || null);
  const [invite, setInvite] = useState(false);
  const [inviteEmail, setInviteEmail] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);
  const isOwner = board.owner_id === me.id || me.account_role === 'admin' || me.account_role === 'supervisor';

  const load = useCallback(async () => {
    const [g, i, m, o, c, k, vw] = await Promise.all([
      supabase.from('groups').select('*').eq('board_id', board.id).order('position'),
      supabase.from('items').select('*').eq('board_id', board.id).order('position').order('created_at'),
      supabase.from('board_members').select('profiles(id,email,full_name)').eq('board_id', board.id),
      supabase.from('profiles').select('id,email,full_name').eq('id', board.owner_id).maybeSingle(),
      supabase.from('item_comments').select('item_id, items!inner(board_id)').eq('items.board_id', board.id),
      supabase.from('board_columns').select('*').eq('board_id', board.id).order('position'),
      supabase.from('board_views').select('*').eq('board_id', board.id).order('position').order('created_at'),
    ]);
    const err = g.error || i.error || m.error || o.error || c.error || k.error || vw.error;
    if (err) notify(err.message, 'error');
    setGroups(g.data || []);
    setItems(i.data || []);
    setColumns(k.data || []);
    setViews(vw.data || []);
    const list = [o.data, ...(m.data || []).map((x) => x.profiles)].filter(Boolean);
    setMembers(list.filter((p, idx) => list.findIndex((x) => x.id === p.id) === idx));
    const cc = {};
    (c.data || []).forEach((r) => { cc[r.item_id] = (cc[r.item_id] || 0) + 1; });
    setCounts(cc);
    setLoading(false);
  }, [board.id, board.owner_id, notify]);

  useEffect(() => {
    setLoading(true);
    setOpenId(firstOpen.current);
    firstOpen.current = null;
    setActiveId(null);
    setSelected(new Set());
    load();
    let t;
    const reload = () => { clearTimeout(t); t = setTimeout(load, 350); };
    const ch = supabase
      .channel('board-' + board.id)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'items', filter: `board_id=eq.${board.id}` }, reload)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'groups', filter: `board_id=eq.${board.id}` }, reload)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'board_columns', filter: `board_id=eq.${board.id}` }, reload)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'board_views', filter: `board_id=eq.${board.id}` }, reload)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'item_comments' }, reload)
      .subscribe();
    return () => { clearTimeout(t); supabase.removeChannel(ch); };
  }, [board.id, load]);

  const api = useMemo(() => ({
    async updateItem(id, patch) {
      setItems((a) => a.map((x) => (x.id === id ? { ...x, ...patch } : x)));
      const { error } = await supabase.from('items').update(patch).eq('id', id);
      if (error) { notify(error.message, 'error'); load(); }
    },
    async addItem(group_id, name, parent_id = null) {
      const pos = Math.max(0, ...items.filter((i) => i.group_id === group_id).map((i) => i.position)) + 1;
      const { data, error } = await supabase.from('items')
        .insert({ board_id: board.id, group_id, name, position: pos, parent_id }).select().single();
      if (error) return notify(error.message, 'error');
      setItems((a) => (a.some((x) => x.id === data.id) ? a : [...a, data]));
    },
    async deleteItem(item) {
      if (!(await askConfirm(`¿Eliminar "${item.name}"?`, { ok: 'Eliminar', danger: true }))) return;
      setItems((a) => a.filter((x) => x.id !== item.id && x.parent_id !== item.id));
      if (openId === item.id) setOpenId(null);
      const { error } = await supabase.from('items').delete().eq('id', item.id);
      if (error) { notify(error.message, 'error'); load(); }
    },
    async duplicateItem(item) {
      const { error } = await supabase.rpc('duplicate_item', { p_item: item.id });
      if (error) return notify(error.message, 'error');
      notify('Elemento duplicado', 'ok');
      load();
    },
    async moveItem(item, boardId) {
      if (boardId && boardId !== board.id) {
        const { error } = await supabase.rpc('move_item_to_board', { p_item: item.id, p_board: boardId });
        if (error) return notify(error.message, 'error');
        setItems((a) => a.filter((x) => x.id !== item.id && x.parent_id !== item.id));
        if (openId === item.id) setOpenId(null);
        return notify('Elemento movido', 'ok');
      }
      // por defecto: grupo "Tareas terminadas" dentro de este mismo tablero
      let g = groups.find((x) => x.name === 'Tareas terminadas');
      if (!g) {
        const pos = Math.max(0, ...groups.map((x) => x.position)) + 1;
        const r = await supabase.from('groups').insert({ board_id: board.id, name: 'Tareas terminadas', color: '#00c875', position: pos }).select().single();
        if (r.error) return notify(r.error.message, 'error');
        g = r.data;
        setGroups((a) => (a.some((x) => x.id === g.id) ? a : [...a, g]));
      }
      const ids = [item.id, ...items.filter((x) => x.parent_id === item.id).map((x) => x.id)];
      setItems((a) => a.map((x) => (ids.includes(x.id) ? { ...x, group_id: g.id, ...(x.id === item.id ? { status: 'hecho' } : {}) } : x)));
      const { error } = await supabase.from('items').update({ group_id: g.id }).in('id', ids);
      const { error: e2 } = await supabase.from('items').update({ status: 'hecho' }).eq('id', item.id);
      if (error || e2) { notify((error || e2).message, 'error'); load(); return; }
      notify('Tarea movida al grupo "Tareas terminadas"', 'ok');
    },
    editLabels(col) { setLabelCol(col); },
    configButton(col) { setBtnCol(col); },
    async addColumn(type) {
      const meta = COLUMN_TYPES.find((t) => t.type === type);
      const pos = Math.max(0, ...columns.map((c) => c.position)) + 1;
      const { data, error } = await supabase.from('board_columns')
        .insert({ board_id: board.id, title: meta.label, type, settings: defaultSettings(type), position: pos, width: meta.width }).select().single();
      if (error) return notify(error.message, 'error');
      setColumns((a) => (a.some((x) => x.id === data.id) ? a : [...a, data]));
    },
    async updateColumn(id, patch) {
      setColumns((a) => a.map((c) => (c.id === id ? { ...c, ...patch } : c)));
      const { error } = await supabase.from('board_columns').update(patch).eq('id', id);
      if (error) { notify(error.message, 'error'); load(); }
    },
    async pinColumn(col) {
      const pinned = !col.settings?.pinned;
      const patch = { settings: { ...(col.settings || {}), pinned } };
      if (pinned) patch.position = Math.min(0, ...columns.map((c) => c.position ?? 0)) - 1;
      await api.updateColumn(col.id, patch);
      if (pinned) setColumns((a) => [...a].sort((x, y) => (x.position ?? 0) - (y.position ?? 0)));
    },
    configRules(col) { setRuleCol(col); },
    async deleteColumn(col) {
      if (!(await askConfirm(`¿Eliminar la columna "${col.title}"? Se pierden sus valores.`, { ok: 'Eliminar', danger: true }))) return;
      setColumns((a) => a.filter((c) => c.id !== col.id));
      const { error } = await supabase.from('board_columns').delete().eq('id', col.id);
      if (error) { notify(error.message, 'error'); load(); }
    },
    async updateGroup(id, patch) {
      setGroups((a) => a.map((x) => (x.id === id ? { ...x, ...patch } : x)));
      const { error } = await supabase.from('groups').update(patch).eq('id', id);
      if (error) { notify(error.message, 'error'); load(); }
    },
    async deleteGroup(group) {
      const n = items.filter((i) => i.group_id === group.id && !i.parent_id).length;
      if (!(await askConfirm(`¿Eliminar el grupo "${group.name}"${n ? ` y sus ${n} elementos` : ''}?`, { ok: 'Eliminar', danger: true }))) return;
      await supabase.from('items').delete().eq('group_id', group.id);
      const { error } = await supabase.from('groups').delete().eq('id', group.id);
      if (error) notify(error.message, 'error');
      load();
    },
  }), [items, groups, columns, board.id, openId, notify, load]);

  const viewApi = {
    async add(type) {
      const pos = Math.max(0, ...views.map((v) => v.position)) + 1;
      const name = { kanban: 'Kanban', doc: 'Documento', calendar: 'Calendario', gantt: 'Gantt', report: 'Reportes' }[type] || 'Tabla';
      const { data, error } = await supabase.from('board_views').insert({ board_id: board.id, name, type, position: pos }).select().single();
      if (error) return notify(error.message, 'error');
      setViews((a) => [...a, data]);
      setActiveId(data.id);
    },
    async rename(v, name) {
      setViews((a) => a.map((x) => (x.id === v.id ? { ...x, name } : x)));
      const { error } = await supabase.from('board_views').update({ name }).eq('id', v.id);
      if (error) notify(error.message, 'error');
    },
    async remove(v) {
      if (!(await askConfirm(`¿Eliminar la vista "${v.name}"?`, { ok: 'Eliminar', danger: true }))) return;
      setViews((a) => a.filter((x) => x.id !== v.id));
      setActiveId(null);
      const { error } = await supabase.from('board_views').delete().eq('id', v.id);
      if (error) { notify(error.message, 'error'); load(); }
    },
    async saveConfig(v, config) {
      setViews((a) => a.map((x) => (x.id === v.id ? { ...x, config } : x)));
      const { error } = await supabase.from('board_views').update({ config }).eq('id', v.id);
      if (error) notify(error.message, 'error');
    },
  };

  const bulkDelete = async () => {
    const ids = [...selected];
    if (!ids.length || !(await askConfirm(`¿Eliminar ${ids.length} elemento${ids.length > 1 ? 's' : ''}?`, { ok: 'Eliminar', danger: true }))) return;
    setItems((a) => a.filter((x) => !selected.has(x.id) && !selected.has(x.parent_id)));
    setSelected(new Set());
    const { error } = await supabase.from('items').delete().in('id', ids);
    if (error) { notify(error.message, 'error'); load(); }
  };

  const bulkDuplicate = async () => {
    const ids = items.filter((i) => selected.has(i.id) && !i.parent_id).map((i) => i.id);
    for (const id of ids) {
      const { error } = await supabase.rpc('duplicate_item', { p_item: id });
      if (error) { notify(error.message, 'error'); break; }
    }
    setSelected(new Set());
    load();
  };

  const addGroup = async () => {
    const pos = Math.max(0, ...groups.map((g) => g.position)) + 1;
    const color = GROUP_COLORS[groups.length % GROUP_COLORS.length];
    const { data, error } = await supabase.from('groups')
      .insert({ board_id: board.id, name: 'Nuevo grupo', color, position: pos }).select().single();
    if (error) return notify(error.message, 'error');
    setGroups((a) => [...a, data]);
  };

  const quickAdd = async () => {
    let gid = groups[0]?.id;
    if (!gid) {
      const { data, error } = await supabase.from('groups')
        .insert({ board_id: board.id, name: 'Por hacer', color: GROUP_COLORS[0], position: 1 }).select().single();
      if (error) return notify(error.message, 'error');
      setGroups([data]);
      gid = data.id;
    }
    await api.addItem(gid, 'Nuevo elemento');
  };

  const sendInvite = async (e) => {
    e.preventDefault();
    const { error } = await supabase.rpc('add_board_member_by_email', { p_board: board.id, p_email: inviteEmail });
    if (error) return notify(error.message, 'error');
    notify('Invitación agregada. Ya puede ver el tablero.', 'ok');
    setInvite(false);
    setInviteEmail('');
    load();
  };

  const activeView = views.find((v) => v.id === activeId) || views[0];
  useEffect(() => { if (activeView) setCfg(cfgOf(activeView)); }, [activeView?.id]); // eslint-disable-line
  const norm = (c) => JSON.stringify(Object.keys(EMPTY_CFG).map((k) => c[k]));
  const dirty = !!activeView && norm(cfg) !== norm(cfgOf(activeView));
  const visibleCols = columns.filter((c) => !cfg.hidden.includes(c.id));
  const sel = useMemo(() => ({
    has: (id) => selected.has(id),
    toggle: (id) => setSelected((s0) => { const n = new Set(s0); if (n.has(id)) n.delete(id); else n.add(id); return n; }),
    many: (ids, on) => setSelected((s0) => { const n = new Set(s0); ids.forEach((i) => (on ? n.add(i) : n.delete(i))); return n; }),
  }), [selected]);

  const openItem = items.find((i) => i.id === openId);
  const top = applyCfg(items.filter((i) => !i.parent_id), cfg, columns);
  const groupCol = columns.find((c) => c.id === cfg.groupBy && c.type === 'status');
  const shownGroups = groupCol
    ? [...(groupCol.settings?.labels || []).map((l) => ({ id: 'v:' + l.id, name: l.label, color: l.color, virtual: true, labelId: l.id })),
      { id: 'v:none', name: 'Sin etiqueta', color: '#c4c4c4', virtual: true, labelId: '' }]
    : groups;
  const inGroup = (g, i) => (g.virtual ? (getVal(i, groupCol) || '') === g.labelId : i.group_id === g.id);
  const subsOf = useMemo(() => {
    const m = {};
    items.filter((i) => i.parent_id).forEach((i) => { (m[i.parent_id] = m[i.parent_id] || []).push(i); });
    return m;
  }, [items]);

  return (
    <div className="board">
      <div className="board-main">
        <div className="board-head">
          <div className="board-title-row">
            <EditableText
              className="board-title" value={board.name}
              onSave={(v) => isOwner && v && onBoardUpdate(board.id, { name: v })}
            />
            <div className="members">
              {members.slice(0, 5).map((m) => <Avatar key={m.id} person={m} size={28} />)}
              {isOwner && <button className="btn small" onClick={() => setInvite(true)}><UserPlus size={15} /> Invitar</button>}
              {isOwner && (confirmDelete ? (
                <>
                  <span className="muted">¿Eliminar tablero?</span>
                  <button className="btn small danger" onClick={() => onBoardDelete(board)}>Sí, eliminar</button>
                  <button className="btn small" onClick={() => setConfirmDelete(false)}>Cancelar</button>
                </>
              ) : (
                <button className="icon-btn del-board" onClick={() => setConfirmDelete(true)} aria-label="Eliminar tablero"><Trash2 size={16} /></button>
              ))}
            </div>
          </div>
          <EditableText
            className="board-desc" value={board.description} placeholder={isOwner ? 'Añade una descripción del tablero' : ''}
            onSave={(v) => isOwner && onBoardUpdate(board.id, { description: v || null })}
          />
          <ViewTabs views={views} activeId={activeView?.id} onSelect={(id) => { setActiveId(id); setSelected(new Set()); }}
            onAdd={viewApi.add} onRename={viewApi.rename} onDelete={viewApi.remove} />
        </div>

        {activeView && !['doc', 'report'].includes(activeView.type) && (
          <Toolbar cfg={cfg} setCfg={setCfg} columns={columns} members={members} kanban={activeView.type === 'kanban'}
            dirty={dirty} onSave={() => viewApi.saveConfig(activeView, { ...activeView.config, ...Object.fromEntries(Object.keys(EMPTY_CFG).map((k) => [k, cfg[k]])) })}
            onReset={() => setCfg(cfgOf(activeView))}
            onAddItem={quickAdd} onAddGroup={addGroup} onImport={() => notify('Usa "Importar tableros" en el menú lateral para cargar un Excel de monday.', 'ok')} />
        )}

        {loading ? (
          <div className="empty">Cargando tablero…</div>
        ) : activeView?.type === 'calendar' ? (
          <CalendarView items={top} columns={columns} onOpen={setOpenId} onUpdate={(id, patch) => api.updateItem(id, patch)} />
        ) : activeView?.type === 'gantt' ? (
          <GanttView items={top} columns={columns} onOpen={setOpenId} onUpdate={(id, patch) => api.updateItem(id, patch)} />
        ) : activeView?.type === 'report' ? (
          <ReportView items={items.filter((i) => !i.parent_id)} columns={columns} members={members} groups={groups} />
        ) : activeView?.type === 'doc' ? (
          <DocView key={activeView.id} view={activeView} onSave={(config) => viewApi.saveConfig(activeView, config)} />
        ) : activeView?.type !== 'kanban' ? (
          <div className="groups">
            {shownGroups.length === 0 && !groupCol && me.account_role !== 'viewer' && <EmptyBoard board={board} onDone={load} />}
            {shownGroups.map((g) => (
              <Group
                key={g.id} group={g} columns={visibleCols} members={members} counts={counts} api={api} sel={sel}
                items={top.filter((i) => inGroup(g, i))} subsOf={subsOf}
                collapsed={!!collapsed[g.id]} onToggle={() => setCollapsed((c) => ({ ...c, [g.id]: !c[g.id] }))}
                onOpen={setOpenId} openId={openId}
              />
            ))}
            {!groupCol && <button className="btn add-group" onClick={addGroup}><Plus size={16} /> Agregar nuevo grupo</button>}
          </div>
        ) : (
          <KanbanView items={top} columns={columns} groupId={cfg.groupBy} members={members} counts={counts} onMove={(item, col, label) => api.updateItem(item.id, patchFor(item, col, label || null))} onOpen={setOpenId} />
        )}
      </div>

      {selected.size > 0 && (
        <div className="bulk-bar">
          <span className="bulk-n">{selected.size}</span>
          <span>{selected.size === 1 ? 'Elemento seleccionado' : 'Elementos seleccionados'}</span>
          <button className="bulk-act" onClick={bulkDuplicate}><Copy size={16} /> Duplicar</button>
          <button className="bulk-act" onClick={bulkDelete}><Trash2 size={16} /> Eliminar</button>
          <button className="icon-btn" onClick={() => setSelected(new Set())} aria-label="Cancelar selección"><X size={16} /></button>
        </div>
      )}

      {openItem && (
        <ItemPanel
          key={openItem.id} item={openItem} members={members} columns={columns}
          onClose={() => setOpenId(null)} api={api} onChanged={load}
        />
      )}

      {labelCol && (
        <LabelsModal col={labelCol} onClose={() => setLabelCol(null)}
          onSave={(labels) => { api.updateColumn(labelCol.id, { settings: { ...labelCol.settings, labels } }); setLabelCol(null); }} />
      )}
      {ruleCol && (
        <RulesModal col={ruleCol} onClose={() => setRuleCol(null)}
          onSave={(rules) => { api.updateColumn(ruleCol.id, { settings: { ...(ruleCol.settings || {}), rules } }); setRuleCol(null); }} />
      )}
      {btnCol && (
        <ButtonModal col={btnCol} columns={columns} boardId={board.id} onClose={() => setBtnCol(null)}
          onSave={(settings) => { api.updateColumn(btnCol.id, { settings }); setBtnCol(null); }} />
      )}

      {invite && (
        <Modal title="Invitar al tablero" onClose={() => setInvite(false)}>
          <form onSubmit={sendInvite} className="invite-form">
            <p className="muted">La persona debe haber creado su cuenta antes. Podrá ver y editar este tablero, y recibirá correos de sus tareas.</p>
            <input type="email" required autoFocus placeholder="correo@empresa.com" value={inviteEmail} onChange={(e) => setInviteEmail(e.target.value)} />
            <button className="btn primary">Agregar al tablero</button>
          </form>
        </Modal>
      )}
    </div>
  );
}
