import { CATEGORY_KEYS } from './categories.js';

const NO_FLAG = '—';
const ORDER = new Map(CATEGORY_KEYS.map((key, i) => [key, i]));

export function zonesIndex(zones) {
  return new Map(zones.map((z) => [z.key, z]));
}

export function filterVessels(vessels, { district = null, categories = null, flag = null } = {}, zoneIndex = new Map()) {
  return vessels.filter((v) => {
    if (district && !v.zones.some((z) => zoneIndex.get(z)?.district === district)) return false;
    if (categories && !categories.has(v.category)) return false;
    if (flag && (v.flag ?? NO_FLAG) !== flag) return false;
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

export function flagCounts(vessels) {
  const counts = new Map();
  for (const v of vessels) {
    const flag = v.flag ?? NO_FLAG;
    counts.set(flag, (counts.get(flag) ?? 0) + 1);
  }
  return [...counts.entries()].sort((a, b) => b[1] - a[1] || (a[0] === NO_FLAG) - (b[0] === NO_FLAG) || a[0].localeCompare(b[0]));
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
