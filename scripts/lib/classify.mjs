import { fmtDate, fmtHours, listFr, plural } from '../../site/js/format.js';
import { vesselTypeLabel } from '../../site/js/categories.js';

const STATE_SHIPTYPE = /MILITARY|LAW_ENFORCEMENT|NAVY|GOVERNMENT|COAST_GUARD/i;
const FREIGHT = new Set(['cargo', 'tanker', 'passenger', 'bunker']);
const RESEARCH = new Set(['research', 'seismic_vessel']);
// Pavillons français au sens ISO 3166 : métropole, TAAF (registre de Kerguelen) et outre-mer.
const FRENCH_FLAGS = new Set(['FRA', 'ATF', 'REU', 'MYT', 'GLP', 'MTQ', 'GUF', 'SPM', 'BLM', 'MAF', 'NCL', 'PYF', 'WLF']);

const de = (name) => (/^[aeiouyàâéèêîôû]/i.test(name) ? `d'${name}` : `de ${name}`);

function zonePhrase(keys, zoneNames) {
  const names = [...new Set(keys)].map((k) => zoneNames[k] ?? k);
  if (names.length === 0) return 'la zone';
  if (names.length === 1) return `la zone ${de(names[0])}`;
  return `les zones de ${listFr(names)}`;
}

const sumHours = (events) => events.reduce((total, e) => total + (e.durationHours ?? 0), 0);

function findKnown(vessel, knownVessels) {
  const same = (a, b) => a != null && b != null && String(a) === String(b);
  return knownVessels.find((k) => same(k.mmsi, vessel.mmsi) || same(k.imo, vessel.imo)) ?? null;
}

function decide(vessel, own, knownVessels, zoneNames) {
  const known = findKnown(vessel, knownVessels);
  if (known) {
    return { category: known.category, confidence: 'haute', reasons: [`Navire répertorié : ${known.name}, ${known.operator}.`] };
  }
  if (STATE_SHIPTYPE.test(vessel.selfReportedShiptype ?? '')) {
    return { category: 'etat', confidence: 'moyenne', reasons: ["Sa balise AIS le déclare comme navire militaire ou d'autorité publique."] };
  }
  const type = vessel.vesselType;
  if (type === 'fishing') {
    const fishing = own.filter((e) => e.type === 'fishing');
    if (fishing.length > 0) {
      const n = fishing.length;
      return {
        category: 'peche_active',
        confidence: n >= 3 ? 'haute' : 'moyenne',
        reasons: [`Navire de pêche : ${n} ${plural(n, 'épisode', 'épisodes')} de pêche ${plural(n, 'détecté', 'détectés')} (${fmtHours(sumHours(fishing))}) dans ${zonePhrase(fishing.map((e) => e.zone), zoneNames)}.`],
      };
    }
    return { category: 'peche_transit', confidence: 'moyenne', reasons: ['Navire de pêche sans activité de pêche détectée dans la zone : probablement en transit.'] };
  }
  if (type === 'carrier') {
    const meeting = own.find((e) => e.type === 'encounter' && e.otherVesselType === 'fishing');
    if (meeting) {
      return {
        category: 'transbordement',
        confidence: 'moyenne',
        reasons: [`Transporteur frigorifique ayant rencontré en mer le navire de pêche ${meeting.otherVesselName ?? 'non identifié'} (${fmtDate(meeting.start)}).`],
      };
    }
  }
  if (RESEARCH.has(type)) {
    return { category: 'recherche', confidence: 'moyenne', reasons: [`${vesselTypeLabel(type)} : présence liée à des travaux scientifiques ou de prospection.`] };
  }
  if (FREIGHT.has(type)) {
    const port = own.find((e) => e.type === 'port_visit');
    if (port) {
      return {
        category: 'logistique',
        confidence: 'moyenne',
        reasons: [`${vesselTypeLabel(type)} ayant fait escale${port.anchorage ? ` à ${port.anchorage}` : ''} (${fmtDate(port.start)}) : desserte probable d'une base.`],
      };
    }
    const hours = vessel.presenceHours ?? 0;
    return {
      category: 'commerce',
      confidence: hours < 6 ? 'faible' : 'moyenne',
      reasons: [`${vesselTypeLabel(type)} sans escale : passage de ${fmtHours(hours)} dans ${zonePhrase(vessel.zones ?? [], zoneNames)}.`],
    };
  }
  return { category: 'indetermine', confidence: 'faible', reasons: [`${vesselTypeLabel(type)} : pas assez d'indices pour déduire la raison de sa présence.`] };
}

function alertsFor(vessel, own, zoneNames, approximate) {
  const alerts = [];
  for (const e of own) {
    if (e.type === 'gap') {
      // « Interrompu » et non « coupé » : une interruption peut venir de la réception satellite, pas forcément du navire.
      const during = e.durationHours === null ? '' : ` pendant ${fmtHours(e.durationHours)}`;
      alerts.push({ type: 'gap', text: `Signal AIS interrompu${during} dans ${zonePhrase([e.zone], zoneNames)} (${fmtDate(e.start)}).` });
    }
    if (e.type === 'encounter') {
      alerts.push({ type: 'encounter', text: `Rencontre en mer avec ${e.otherVesselName ?? 'un navire non identifié'} (${fmtDate(e.start)}).` });
    }
  }
  // Seules comptent les zones économiques reconnues : la Terre Adélie n'en a pas, et la pêche y relève de la CCAMLR.
  // Le texte nomme la zone au lieu de la dire « française » : plusieurs îles Éparses sont revendiquées par d'autres États.
  const fishedZones = own.filter((e) => e.type === 'fishing' && !approximate.has(e.zone)).map((e) => e.zone);
  if (vessel.vesselType === 'fishing' && fishedZones.length > 0 && vessel.flag && !FRENCH_FLAGS.has(vessel.flag)) {
    alerts.push({
      type: 'foreign_fishing',
      text: `Pêche apparente d'un navire étranger (pavillon ${vessel.flag}) dans ${zonePhrase(fishedZones, zoneNames)} : à vérifier, cela ne prouve pas une infraction.`,
    });
  }
  return alerts;
}

export function classify(vessel, events, { knownVessels = [], zoneNames = {}, approximateZones = [] } = {}) {
  const own = events.filter((e) => e.vesselId === vessel.id);
  return { ...decide(vessel, own, knownVessels, zoneNames), alerts: alertsFor(vessel, own, zoneNames, new Set(approximateZones)) };
}
