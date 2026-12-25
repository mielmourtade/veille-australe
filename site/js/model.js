import { CATEGORY_KEYS, EVENT_TYPES } from './categories.js';
import { fmtHours, fmtNumber, plural } from './format.js';

export const UNKNOWN_FLAG = 'inconnu';
const ORDER = new Map(CATEGORY_KEYS.map((key, i) => [key, i]));

export function zonesIndex(zones) {
  return new Map(zones.map((z) => [z.key, z]));
}

export function filterVessels(vessels, { district = null, categories = null, flag = null } = {}, zoneIndex = new Map()) {
  return vessels.filter((v) => {
    if (district && !v.zones.some((z) => zoneIndex.get(z)?.district === district)) return false;
    if (categories && !categories.has(v.category)) return false;
    if (flag && (v.flag ?? UNKNOWN_FLAG) !== flag) return false;
    return true;
  });
}

export function countSummary(vessels) {
  return {
    total: vessels.length,
    fishing: vessels.filter((v) => v.category === 'peche_active' || v.category === 'peche_transit').length,
    alerts: vessels.filter((v) => v.alerts.length > 0).length,
  };
}

export function summarySentence({ total, fishing, alerts }) {
  if (total === 0) return 'Aucun navire ne correspond à ces filtres.';
  const onlyFishing = fishing === total;
  const subject = `${fmtNumber(total)} ${plural(total, 'navire', 'navires')}${onlyFishing ? ' de pêche' : ''} ${plural(total, 'observé', 'observés')}`;
  if (alerts === total) return `${subject} et à vérifier.`;
  const parts = [];
  if (fishing > 0 && !onlyFishing) parts.push(`${fmtNumber(fishing)} de pêche`);
  if (alerts > 0) parts.push(`${fmtNumber(alerts)} à vérifier`);
  return parts.length > 0 ? `${subject}, dont ${parts.join(' et ')}.` : `${subject}.`;
}

export function sortVessels(vessels) {
  return [...vessels].sort((a, b) =>
    Number(b.alerts.length > 0) - Number(a.alerts.length > 0)
    || (ORDER.get(a.category) ?? 99) - (ORDER.get(b.category) ?? 99)
    || b.presenceHours - a.presenceHours
    || (a.name ?? '').localeCompare(b.name ?? '', 'fr'));
}

export function groupEventsByVessel(events) {
  const byVessel = new Map();
  for (const e of events) {
    if (!byVessel.has(e.vesselId)) byVessel.set(e.vesselId, []);
    byVessel.get(e.vesselId).push(e);
  }
  return byVessel;
}

export function eventSentence({ type, durationHours = null, otherVesselName = null, anchorage = null }) {
  const other = type === 'encounter' ? ` avec ${otherVesselName ?? 'un navire non identifié'}` : '';
  const place = anchorage ? ` à ${anchorage}` : '';
  const duration = durationHours === null ? '' : ` pendant ${fmtHours(durationHours)}`;
  return `${EVENT_TYPES[type] ?? 'Événement'}${other}${place}${duration}`;
}

// Les premières boîtes sont prioritaires, et une boîte masquée ne gêne plus les suivantes.
export function freeBoxes(boxes) {
  const kept = [];
  return boxes.map((b) => {
    const free = kept.every((k) => b.right <= k.left || b.left >= k.right || b.bottom <= k.top || b.top >= k.bottom);
    if (free) kept.push(b);
    return free;
  });
}

export function latestEvents(events) {
  const latest = new Map();
  for (const e of events) {
    const current = latest.get(e.vesselId);
    if (!current || Date.parse(e.start) > Date.parse(current.start)) latest.set(e.vesselId, e);
  }
  return new Set([...latest.values()].map((e) => e.id));
}

export function flagCounts(vessels) {
  const counts = new Map();
  for (const v of vessels) {
    const flag = v.flag ?? UNKNOWN_FLAG;
    counts.set(flag, (counts.get(flag) ?? 0) + 1);
  }
  return [...counts.entries()].sort((a, b) => b[1] - a[1] || (a[0] === UNKNOWN_FLAG) - (b[0] === UNKNOWN_FLAG) || a[0].localeCompare(b[0]));
}

export function parseHash(hash) {
  const params = new URLSearchParams(String(hash ?? '').replace(/^#/, ''));
  return { vessel: params.get('v') || null, district: params.get('z') || null };
}

export function buildHash({ vessel = null, district = null } = {}) {
  const params = new URLSearchParams();
  if (district) params.set('z', district);
  if (vessel) params.set('v', vessel);
  const s = params.toString();
  return s ? `#${s}` : '';
}

export function resolveSelection(hashState, data) {
  const vessel = hashState.vessel && data.vessels.some((v) => v.id === hashState.vessel) ? hashState.vessel : null;
  const district = hashState.district && data.meta.districts.some((d) => d.key === hashState.district) ? hashState.district : null;
  return { vessel, district };
}

export function isStale(generatedAt, now = Date.now(), maxHours = 48) {
  const t = Date.parse(generatedAt);
  return !Number.isFinite(t) || now - t > maxHours * 3_600_000;
}
