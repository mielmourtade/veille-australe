import { ALERT_TYPES, CATEGORY_KEYS, CONFIDENCES, EVENT_TYPE_KEYS } from '../../site/js/categories.js';

const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;
const isIso = (v) => typeof v === 'string' && !Number.isNaN(Date.parse(v));
const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
const isStrOrNull = (v) => v === null || typeof v === 'string';

export function validateDataset(data) {
  const errors = [];
  const err = (message) => { if (errors.length < 25) errors.push(message); };
  if (!data || typeof data !== 'object') return ['Le jeu de données doit être un objet'];
  const { meta, vessels, events, density } = data;

  if (!meta || typeof meta !== 'object') err('meta manquant');
  else {
    if (!isIso(meta.generatedAt)) err('meta.generatedAt invalide');
    if (!ISO_DAY.test(meta.dataStart ?? '')) err('meta.dataStart invalide');
    if (!ISO_DAY.test(meta.dataEnd ?? '')) err('meta.dataEnd invalide');
    if (typeof meta.demo !== 'boolean') err('meta.demo doit être un booléen');
    if (!Array.isArray(meta.zones) || meta.zones.length === 0) err('meta.zones vide');
    if (!Array.isArray(meta.districts) || meta.districts.length === 0) err('meta.districts vide');
  }

  const zoneKeys = new Set((meta?.zones ?? []).map((z) => z.key));
  const ids = new Set();
  if (!Array.isArray(vessels)) err('vessels doit être un tableau');
  else vessels.forEach((v, i) => {
    const at = `vessels[${i}]`;
    if (typeof v.id !== 'string' || !v.id) err(`${at}.id manquant`);
    else if (ids.has(v.id)) err(`${at}.id en double : ${v.id}`);
    else ids.add(v.id);
    if (!isStrOrNull(v.name)) err(`${at}.name invalide`);
    if (v.flag !== null && !/^[A-Z]{3}$/.test(v.flag ?? '')) err(`${at}.flag invalide`);
    if (!Array.isArray(v.zones) || v.zones.length === 0 || v.zones.some((z) => !zoneKeys.has(z))) err(`${at}.zones invalide`);
    if (!isNum(v.presenceHours) || v.presenceHours < 0) err(`${at}.presenceHours invalide`);
    if (!CATEGORY_KEYS.includes(v.category)) err(`${at}.category inconnue : ${v.category}`);
    if (!CONFIDENCES.includes(v.confidence)) err(`${at}.confidence inconnue : ${v.confidence}`);
    if (!Array.isArray(v.reasons) || v.reasons.length === 0 || v.reasons.some((r) => typeof r !== 'string')) err(`${at}.reasons invalide`);
    if (!Array.isArray(v.alerts) || v.alerts.some((a) => !ALERT_TYPES.includes(a?.type) || typeof a?.text !== 'string')) err(`${at}.alerts invalide`);
    if (v.authorizations !== null && !Array.isArray(v.authorizations)) err(`${at}.authorizations invalide`);
  });

  if (!Array.isArray(events)) err('events doit être un tableau');
  else events.forEach((e, i) => {
    const at = `events[${i}]`;
    if (typeof e.id !== 'string' || !e.id) err(`${at}.id manquant`);
    if (!ids.has(e.vesselId)) err(`${at}.vesselId inconnu : ${e.vesselId}`);
    if (!EVENT_TYPE_KEYS.includes(e.type)) err(`${at}.type inconnu : ${e.type}`);
    if (!isNum(e.lat) || e.lat < -90 || e.lat > 90 || !isNum(e.lon) || e.lon < -180 || e.lon > 180) err(`${at} coordonnées invalides`);
    if (!zoneKeys.has(e.zone)) err(`${at}.zone inconnue : ${e.zone}`);
    if (!isIso(e.start)) err(`${at}.start invalide`);
    if (e.durationHours !== null && (!isNum(e.durationHours) || e.durationHours < 0)) err(`${at}.durationHours invalide`);
  });

  if (!Array.isArray(density) || density.some((c) => !Array.isArray(c) || c.length !== 3 || !c.every(isNum))) err('density invalide');
  return errors;
}

export function assertValid(data) {
  const errors = validateDataset(data);
  if (errors.length > 0) throw new Error(`Jeu de données invalide :\n- ${errors.join('\n- ')}`);
  return data;
}
