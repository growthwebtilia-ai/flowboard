export const STATUS = {
  pendiente: { label: 'Sin empezar', color: '#c4c4c4' },
  en_proceso: { label: 'En curso', color: '#fdab3d' },
  bloqueado: { label: 'Bloqueado', color: '#df2f4a' },
  hecho: { label: 'Listo', color: '#00c875' },
};

export const PRIORITY = {
  critica: { label: 'Crítica', color: '#333333' },
  alta: { label: 'Alta', color: '#401694' },
  media: { label: 'Media', color: '#5559df' },
  baja: { label: 'Baja', color: '#579bfc' },
};

export const GROUP_COLORS = [
  '#579bfc', '#00c875', '#fdab3d', '#df2f4a', '#a25ddc',
  '#ff158a', '#037f4c', '#66ccff', '#cab641', '#7f5347',
];

const fmt = new Intl.DateTimeFormat('es', { day: 'numeric', month: 'short' });

export function parseDate(s) {
  return s ? new Date(s + 'T00:00:00') : null;
}

export function fmtDate(s) {
  return s ? fmt.format(parseDate(s)).replace('.', '') : '';
}

export function isOverdue(item) {
  if (!item.due_date || item.status === 'hecho') return false;
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  return parseDate(item.due_date) < today;
}

export function initials(p) {
  const base = (p?.full_name || p?.email || '?').trim();
  const parts = base.split(/[\s@._-]+/).filter(Boolean);
  return ((parts[0]?.[0] || '?') + (parts[1]?.[0] || '')).toUpperCase();
}

const AVATAR_COLORS = ['#0073ea', '#a25ddc', '#00c875', '#fdab3d', '#ff158a', '#037f4c', '#66ccff', '#df2f4a'];

export function avatarColor(p) {
  const s = p?.id || p?.email || '';
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0;
  return AVATAR_COLORS[h % AVATAR_COLORS.length];
}
