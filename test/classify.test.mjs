import { test } from 'node:test';
import assert from 'node:assert/strict';
import { classify } from '../scripts/lib/classify.mjs';

const zoneNames = { kerguelen: 'Kerguelen', crozet: 'Crozet', europa: 'Europa', glorieuses: 'Glorieuses', adelie: 'Terre Adélie' };
const base = { id: 'v1', name: 'TEST', flag: 'FRA', mmsi: '111', imo: null, vesselType: 'fishing', selfReportedShiptype: null, zones: ['kerguelen'], presenceHours: 100 };
const vessel = (o = {}) => ({ ...base, ...o });
let n = 0;
const ev = (o = {}) => ({
  id: `e${++n}`, vesselId: 'v1', type: 'fishing', start: '2026-11-21T10:00:00Z', end: '2026-11-21T19:00:00Z',
  lat: -49, lon: 70, zone: 'kerguelen', durationHours: 9,
  otherVesselId: null, otherVesselName: null, otherVesselType: null, anchorage: null, ...o,
});
const run = (v, events = [], opts = {}) => classify(v, events, { zoneNames, ...opts });
const known = [{ name: 'NAVIRE CONNU', mmsi: '227000001', imo: '9000001', category: 'logistique', operator: 'la compagnie Exemple', source: 'https://example.org' }];

test('règle 1 : navire répertorié par MMSI', () => {
  const r = run(vessel({ vesselType: 'other', mmsi: '227000001' }), [], { knownVessels: known });
  assert.equal(r.category, 'logistique');
  assert.equal(r.confidence, 'haute');
  assert.equal(r.reasons[0], 'Ce navire connu est exploité par la compagnie Exemple.');
});

test('règle 1 : navire répertorié par IMO', () => {
  const r = run(vessel({ vesselType: 'other', mmsi: '999', imo: '9000001' }), [], { knownVessels: known });
  assert.equal(r.category, 'logistique');
});

test('règle 2 : balise déclarant un navire militaire', () => {
  const r = run(vessel({ vesselType: 'other', selfReportedShiptype: 'MILITARY_OPS' }));
  assert.equal(r.category, 'etat');
  assert.equal(r.confidence, 'moyenne');
});

test('règles 3 et 4 : pêche active selon le nombre d’épisodes', () => {
  const r3 = run(vessel(), [ev(), ev(), ev()]);
  assert.equal(r3.category, 'peche_active');
  assert.equal(r3.confidence, 'haute');
  assert.equal(r3.reasons[0], 'Global Fishing Watch a détecté 3 activités de pêche de ce navire dans les eaux de Kerguelen, pour une durée totale de 27\u00a0heures.');
  const r1 = run(vessel(), [ev()]);
  assert.equal(r1.confidence, 'moyenne');
  assert.equal(r1.reasons[0], 'Global Fishing Watch a détecté une activité de pêche de ce navire dans les eaux de Kerguelen, pendant 9\u00a0heures.');
});

test('plusieurs zones et élision devant une voyelle', () => {
  assert.match(run(vessel(), [ev({ zone: 'kerguelen' }), ev({ zone: 'europa' })]).reasons[0], /dans les eaux de Kerguelen et d’Europa,/);
  assert.match(run(vessel(), [ev({ zone: 'europa' })]).reasons[0], /dans les eaux d’Europa,/);
});

test('règle 5 : navire de pêche sans épisode = transit', () => {
  const r = run(vessel());
  assert.equal(r.category, 'peche_transit');
  assert.equal(r.confidence, 'moyenne');
});

test('règle 6 : transporteur ayant rencontré un pêcheur', () => {
  const r = run(vessel({ vesselType: 'carrier' }), [ev({ type: 'encounter', otherVesselName: 'PECHEUR', otherVesselType: 'fishing' })]);
  assert.equal(r.category, 'transbordement');
  assert.equal(r.reasons[0], 'Ce transporteur frigorifique a rencontré le navire de pêche PECHEUR en mer le 21\u00a0novembre.');
});

test('règle 6 : transporteur sans rencontre de pêcheur = indéterminé', () => {
  const r = run(vessel({ vesselType: 'carrier' }), [ev({ type: 'encounter', otherVesselType: 'cargo' })]);
  assert.equal(r.category, 'indetermine');
});

test('règle 7 : recherche et sismique', () => {
  assert.equal(run(vessel({ vesselType: 'research' })).category, 'recherche');
  assert.equal(run(vessel({ vesselType: 'seismic_vessel' })).category, 'recherche');
});

test('règle 8 : cargo avec escale = logistique', () => {
  const r = run(vessel({ vesselType: 'cargo' }), [ev({ type: 'port_visit', anchorage: 'PORT-AUX-FRANCAIS' })]);
  assert.equal(r.category, 'logistique');
  assert.match(r.reasons[0], /^Ce cargo a fait escale à PORT-AUX-FRANCAIS le 21\u00a0novembre, probablement pour desservir une base\.$/);
});

test('règle 9 : cargo sans escale = commerce, confiance selon la durée', () => {
  assert.equal(run(vessel({ vesselType: 'tanker', presenceHours: 20 })).confidence, 'moyenne');
  const r = run(vessel({ vesselType: 'tanker', presenceHours: 4 }));
  assert.equal(r.category, 'commerce');
  assert.equal(r.confidence, 'faible');
  assert.equal(r.reasons[0], 'Ce pétrolier n’a pas fait escale et a passé 4\u00a0heures dans les eaux de Kerguelen.');
});

test('règle 10 : type inconnu', () => {
  const r = run(vessel({ vesselType: null }));
  assert.equal(r.category, 'indetermine');
  assert.equal(r.confidence, 'faible');
  assert.equal(r.reasons[0], 'Les données ne suffisent pas pour expliquer la présence de ce navire.');
});

test('signal : interruption du signal AIS, sans présumer une coupure volontaire', () => {
  const r = run(vessel(), [ev({ type: 'gap', durationHours: 18 })]);
  assert.deepEqual(r.alerts, [{ type: 'gap', text: 'Le signal AIS de ce navire s’est interrompu pendant 18\u00a0heures dans les eaux de Kerguelen, à partir du 21\u00a0novembre.' }]);
});

test('signal : interruption de durée inconnue, sans tiret à la place des heures', () => {
  const r = run(vessel(), [ev({ type: 'gap', durationHours: null })]);
  assert.deepEqual(r.alerts.map((a) => a.text), ['Le signal AIS de ce navire s’est interrompu le 21\u00a0novembre dans les eaux de Kerguelen.']);
});

test('signal : rencontre en mer, partenaire inconnu', () => {
  const r = run(vessel(), [ev({ type: 'encounter' })]);
  assert.deepEqual(r.alerts.map((a) => a.text), ['Ce navire a rencontré un navire non identifié en mer le 21\u00a0novembre.']);
});

test('signal : pêche apparente d’un navire étranger seulement', () => {
  const foreign = run(vessel({ flag: 'XXX' }), [ev()]);
  assert.ok(foreign.alerts.some((a) => a.type === 'foreign_fishing' && /ne prouve aucune infraction/.test(a.text)));
  assert.ok(!run(vessel({ flag: 'FRA' }), [ev()]).alerts.some((a) => a.type === 'foreign_fishing'));
  assert.ok(!run(vessel({ flag: 'XXX' })).alerts.some((a) => a.type === 'foreign_fishing'));
  assert.ok(!run(vessel({ flag: null }), [ev()]).alerts.some((a) => a.type === 'foreign_fishing'));
});

test('signal : la pêche étrangère nomme la zone au lieu de la dire française', () => {
  const r = run(vessel({ flag: 'XXX' }), [ev()]);
  assert.deepEqual(r.alerts.filter((a) => a.type === 'foreign_fishing').map((a) => a.text), [
    'Ce navire sous pavillon étranger semble avoir pêché dans les eaux de Kerguelen, ce qui ne prouve aucune infraction.',
  ]);
});

test('signal : pas de pêche étrangère signalée hors zone économique reconnue', () => {
  const opts = { approximateZones: ['adelie'] };
  const adelie = ev({ zone: 'adelie', lat: -65, lon: 139 });
  assert.ok(!run(vessel({ flag: 'KOR' }), [adelie], opts).alerts.some((a) => a.type === 'foreign_fishing'));
  const mixed = run(vessel({ flag: 'KOR' }), [adelie, ev()], opts).alerts.find((a) => a.type === 'foreign_fishing');
  assert.match(mixed.text, /pêché dans les eaux de Kerguelen,/);
});

test('les pavillons des territoires français ne sont pas étrangers', () => {
  for (const flag of ['ATF', 'REU', 'MYT']) {
    assert.ok(!run(vessel({ flag }), [ev()]).alerts.some((a) => a.type === 'foreign_fishing'), flag);
  }
});

test('n’utilise que les événements du navire classé', () => {
  const r = run(vessel(), [ev({ vesselId: 'autre' }), ev({ vesselId: 'autre', type: 'gap' })]);
  assert.equal(r.category, 'peche_transit');
  assert.deepEqual(r.alerts, []);
});

test('règle 2 : balise dont le nom annonce un navire de guerre', () => {
  for (const name of ['IN WARSHIP', 'FRENCH WAR SHIP', 'US NAVY 12', 'COAST GUARD 3']) {
    const r = run(vessel({ vesselType: null, name }));
    assert.equal(r.category, 'etat', name);
    assert.equal(r.confidence, 'moyenne');
    assert.equal(r.reasons[0], 'Le nom diffusé par la balise de ce navire annonce un navire militaire ou un navire d’autorité.');
  }
  assert.equal(run(vessel({ vesselType: 'cargo', name: 'NAVYA' })).category, 'commerce');
});

test('les noms de zones prennent le bon article', () => {
  assert.match(run(vessel(), [ev({ zone: 'glorieuses' })]).reasons[0], /dans les eaux des Glorieuses,/);
  assert.match(run(vessel(), [ev({ zone: 'adelie' })]).reasons[0], /dans les eaux de la Terre Adélie,/);
});

test('une pêche de durée inconnue ne reçoit pas de durée', () => {
  assert.equal(run(vessel(), [ev({ durationHours: null })]).reasons[0], 'Global Fishing Watch a détecté une activité de pêche de ce navire dans les eaux de Kerguelen.');
});

test('aucun texte ne contient de tiret long, de point médian, de point-virgule ni d’apostrophe droite', () => {
  const cases = [
    run(vessel({ flag: 'XXX' }), [ev(), ev({ type: 'gap' }), ev({ type: 'encounter' })]), run(vessel()), run(vessel({ vesselType: null })),
    run(vessel({ vesselType: 'research' })), run(vessel({ vesselType: 'cargo' })), run(vessel({ vesselType: 'other', selfReportedShiptype: 'MILITARY_OPS' })),
  ];
  for (const text of cases.flatMap((r) => [...r.reasons, ...r.alerts.map((a) => a.text)])) assert.doesNotMatch(text, /[–—·;']/, text);
});

test('règle 9 : une présence non mesurée ne devient pas une durée', () => {
  const r = run(vessel({ vesselType: 'tanker', presenceHours: 0 }));
  assert.equal(r.reasons[0], 'Ce pétrolier est passé dans les eaux de Kerguelen sans y faire escale.');
});
