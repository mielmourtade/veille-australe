const SHORT = new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'short', timeZone: 'UTC' });
const LONG = new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });

function toDate(value) {
  if (!value || typeof value !== 'string') return null;
  const d = new Date(/^\d{4}-\d{2}-\d{2}$/.test(value) ? `${value}T00:00:00Z` : value);
  return Number.isNaN(d.getTime()) ? null : d;
}

export function fmtDate(value) {
  const d = toDate(value);
  return d ? SHORT.format(d) : '—';
}

export function fmtDateLong(value) {
  const d = toDate(value);
  return d ? LONG.format(d) : '—';
}

export function fmtHours(hours) {
  if (typeof hours !== 'number' || !Number.isFinite(hours)) return '—';
  if (hours < 1) return "moins d'une heure";
  return `${Math.round(hours)} h`;
}

export function fmtRelative(value, now = Date.now()) {
  const d = toDate(value);
  if (!d) return '—';
  const minutes = Math.round((now - d.getTime()) / 60000);
  if (minutes < 60) return `il y a ${Math.max(minutes, 1)} min`;
  const hours = Math.round(minutes / 60);
  if (hours < 48) return `il y a ${hours} h`;
  return `il y a ${Math.round(hours / 24)} j`;
}

export function plural(n, singular, pluralForm) {
  return Math.abs(n) >= 2 ? pluralForm : singular;
}

export function listFr(items) {
  if (items.length === 0) return '';
  if (items.length === 1) return items[0];
  return `${items.slice(0, -1).join(', ')} et ${items[items.length - 1]}`;
}
