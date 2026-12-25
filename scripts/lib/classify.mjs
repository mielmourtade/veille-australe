import { fmtDate, fmtHours, fmtNumber, listFr } from '../../site/js/format.js';
import { vesselTypeLabel } from '../../site/js/categories.js';

const STATE_SHIPTYPE = /MILITARY|LAW_ENFORCEMENT|NAVY|GOVERNMENT|COAST_GUARD/i;
// Les marines de guerre diffusent souvent un nom convenu, comme « IN WARSHIP » pour la marine indienne.
const STATE_NAME = /\b(WAR ?SHIP|NAVY|COAST ?GUARD)\b/i;
const FREIGHT = new Set(['cargo', 'tanker', 'cargo_or_tanker', 'passenger', 'bunker']);
const RESEARCH = new Set(['research', 'seismic_vessel']);
// Pavillons français au sens ISO 3166 : métropole, TAAF (registre de Kerguelen) et outre-mer.
const FRENCH_FLAGS = new Set(['FRA', 'ATF', 'REU', 'MYT', 'GLP', 'MTQ', 'GUF', 'SPM', 'BLM', 'MAF', 'NCL', 'PYF', 'WLF']);

const WITH_ARTICLE = { Glorieuses: 'des Glorieuses', 'Terre Adélie': 'de la Terre Adélie' };
const de = (name) => WITH_ARTICLE[name] ?? (/^[aeiouyàâéèêîôû]/i.test(name) ? `d’${name}` : `de ${name}`);

function waters(keys, zoneNames) {
  const names = [...new Set(keys)].map((k) => zoneNames[k] ?? k);
  return names.length === 0 ? 'dans la zone' : `dans les eaux ${listFr(names.map(de))}`;
}

const sumHours = (events) => events.reduce((total, e) => total + (e.durationHours ?? 0), 0);

function findKnown(vessel, knownVessels) {
  const same = (a, b) => a != null && b != null && String(a) === String(b);
  return knownVessels.find((k) => same(k.mmsi, vessel.mmsi) || same(k.imo, vessel.imo)) ?? null;
}

function decide(vessel, own, knownVessels, zoneNames) {
  const known = findKnown(vessel, knownVessels);
  if (known) {
    return { category: known.category, confidence: 'haute', reasons: [`Ce navire connu est exploité par ${known.operator}.`] };
  }
  if (STATE_SHIPTYPE.test(vessel.selfReportedShiptype ?? '')) {
    return { category: 'etat', confidence: 'moyenne', reasons: ['La balise de ce navire le déclare comme navire militaire ou navire d’autorité.'] };
  }
  if (STATE_NAME.test(vessel.name ?? '')) {
    return { category: 'etat', confidence: 'moyenne', reasons: ['Le nom diffusé par la balise de ce navire annonce un navire militaire ou un navire d’autorité.'] };
  }
  const type = vessel.vesselType;
  const subject = `Ce ${vesselTypeLabel(type).toLowerCase()}`;
  if (type === 'fishing') {
    const fishing = own.filter((e) => e.type === 'fishing');
    const n = fishing.length;
    if (n > 0) {
      const hours = sumHours(fishing);
      const where = waters(fishing.map((e) => e.zone), zoneNames);
      const duration = hours === 0 ? '' : n === 1 ? `, pendant ${fmtHours(hours)}` : `, pour une durée totale de ${fmtHours(hours)}`;
      return {
        category: 'peche_active',
        confidence: n >= 3 ? 'haute' : 'moyenne',
        reasons: [`Global Fishing Watch a détecté ${n === 1 ? 'une activité' : `${fmtNumber(n)} activités`} de pêche de ce navire ${where}${duration}.`],
      };
    }
    return { category: 'peche_transit', confidence: 'moyenne', reasons: ['Aucune activité de pêche de ce navire n’a été détectée dans la zone, il est donc probablement en transit.'] };
  }
  if (type === 'carrier') {
    const meeting = own.find((e) => e.type === 'encounter' && e.otherVesselType === 'fishing');
    if (meeting) {
      const other = meeting.otherVesselName ? `le navire de pêche ${meeting.otherVesselName}` : 'un navire de pêche non identifié';
      return { category: 'transbordement', confidence: 'moyenne', reasons: [`${subject} a rencontré ${other} en mer le ${fmtDate(meeting.start)}.`] };
    }
  }
  if (RESEARCH.has(type)) {
    return { category: 'recherche', confidence: 'moyenne', reasons: [`${subject} est destiné à des travaux scientifiques ou à la prospection.`] };
  }
  if (FREIGHT.has(type)) {
    const port = own.find((e) => e.type === 'port_visit');
    if (port) {
      return {
        category: 'logistique',
        confidence: 'moyenne',
        reasons: [`${subject} a fait escale${port.anchorage ? ` à ${port.anchorage}` : ''} le ${fmtDate(port.start)}, probablement pour desservir une base.`],
      };
    }
    const hours = vessel.presenceHours ?? 0;
    const where = waters(vessel.zones ?? [], zoneNames);
    return {
      category: 'commerce',
      confidence: hours < 6 ? 'faible' : 'moyenne',
      reasons: [hours > 0 ? `${subject} n’a pas fait escale et a passé ${fmtHours(hours)} ${where}.` : `${subject} est passé ${where} sans y faire escale.`],
    };
  }
  return { category: 'indetermine', confidence: 'faible', reasons: ['Les données ne suffisent pas pour expliquer la présence de ce navire.'] };
}

function alertsFor(vessel, own, zoneNames, approximate) {
  const alerts = [];
  for (const e of own) {
    if (e.type === 'gap') {
      // « Interrompu » et non « coupé » : une interruption peut venir de la réception satellite, pas forcément du navire.
      const where = waters([e.zone], zoneNames);
      const text = e.durationHours === null
        ? `Le signal AIS de ce navire s’est interrompu le ${fmtDate(e.start)} ${where}.`
        : `Le signal AIS de ce navire s’est interrompu pendant ${fmtHours(e.durationHours)} ${where}, à partir du ${fmtDate(e.start)}.`;
      alerts.push({ type: 'gap', text });
    }
    if (e.type === 'encounter') {
      alerts.push({ type: 'encounter', text: `Ce navire a rencontré ${e.otherVesselName ?? 'un navire non identifié'} en mer le ${fmtDate(e.start)}.` });
    }
  }
  // Seules comptent les zones économiques reconnues : la Terre Adélie n'en a pas, et la pêche y relève de la CCAMLR.
  // Le texte nomme la zone au lieu de la dire « française » : plusieurs îles Éparses sont revendiquées par d'autres États.
  const fishedZones = own.filter((e) => e.type === 'fishing' && !approximate.has(e.zone)).map((e) => e.zone);
  if (vessel.vesselType === 'fishing' && fishedZones.length > 0 && vessel.flag && !FRENCH_FLAGS.has(vessel.flag)) {
    alerts.push({
      type: 'foreign_fishing',
      text: `Ce navire sous pavillon étranger semble avoir pêché ${waters(fishedZones, zoneNames)}, ce qui ne prouve aucune infraction.`,
    });
  }
  return alerts;
}

export function classify(vessel, events, { knownVessels = [], zoneNames = {}, approximateZones = [] } = {}) {
  const own = events.filter((e) => e.vesselId === vessel.id);
  return { ...decide(vessel, own, knownVessels, zoneNames), alerts: alertsFor(vessel, own, zoneNames, new Set(approximateZones)) };
}
