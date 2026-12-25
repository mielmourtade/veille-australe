const NB = '\u00a0';
const DAY = new Intl.DateTimeFormat('fr-FR', { day: 'numeric', timeZone: 'UTC' });
const MONTH = new Intl.DateTimeFormat('fr-FR', { month: 'long', timeZone: 'UTC' });
const YEAR = new Intl.DateTimeFormat('fr-FR', { year: 'numeric', timeZone: 'UTC' });

function toDate(value) {
  if (!value || typeof value !== 'string') return null;
  const d = new Date(/^\d{4}-\d{2}-\d{2}$/.test(value) ? `${value}T00:00:00Z` : value);
  return Number.isNaN(d.getTime()) ? null : d;
}

export function fmtDate(value) {
  const d = toDate(value);
  if (!d) return 'date inconnue';
  const day = DAY.format(d);
  return `${day === '1' ? '1er' : day}${NB}${MONTH.format(d)}`;
}

export function fmtDateLong(value) {
  const d = toDate(value);
  return d ? `${fmtDate(value)} ${YEAR.format(d)}` : 'date inconnue';
}

export function plural(n, singular, pluralForm) {
  return Math.abs(n) >= 2 ? pluralForm : singular;
}

// L'espace fine insécable manque dans les polices du site : on la remplace par l'espace insécable.
const NUMBER = new Intl.NumberFormat('fr-FR');
export function fmtNumber(n) {
  return NUMBER.format(n).replace(/\s/g, NB);
}

const count = (n, singular, pluralForm) => `${fmtNumber(n)}${NB}${plural(n, singular, pluralForm)}`;

export function fmtHours(hours) {
  if (typeof hours !== 'number' || !Number.isFinite(hours)) return 'durée inconnue';
  if (hours < 1) return 'moins d’une heure';
  if (hours >= 72) return count(Math.round(hours / 24), 'jour', 'jours');
  return count(Math.round(hours), 'heure', 'heures');
}

export function fmtRelative(value, now = Date.now()) {
  const d = toDate(value);
  if (!d) return 'à une date inconnue';
  const minutes = Math.round((now - d.getTime()) / 60000);
  if (minutes < 60) return `il y a ${count(Math.max(minutes, 1), 'minute', 'minutes')}`;
  const hours = Math.round(minutes / 60);
  if (hours < 48) return `il y a ${count(hours, 'heure', 'heures')}`;
  return `il y a ${count(Math.round(hours / 24), 'jour', 'jours')}`;
}

export function listFr(items) {
  if (items.length === 0) return '';
  if (items.length === 1) return items[0];
  return `${items.slice(0, -1).join(', ')} et ${items[items.length - 1]}`;
}
