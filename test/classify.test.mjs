import { test } from 'node:test';
import assert from 'node:assert/strict';
import { classify } from '../scripts/lib/classify.mjs';

const zoneNames = { kerguelen: 'Kerguelen', crozet: 'Crozet', europa: 'Europa' };
const base = { id: 'v1', name: 'TEST', flag: 'FRA', mmsi: '111', imo: null, vesselType: 'fishing', selfReportedShiptype: null, zones: ['kerguelen'], presenceHours: 100 };
const vessel = (o = {}) => ({ ...base, ...o });
let n = 0;
const ev = (o = {}) => ({
  id: `e${++n}`, vesselId: 'v1', type: 'fishing', start: '2026-11-21T10:00:00Z', end: '2026-11-21T19:00:00Z',
  lat: -49, lon: 70, zone: 'kerguelen', durationHours: 9,
  otherVesselId: null, otherVesselName: null, otherVesselType: null, anchorage: null, ...o,
});
const run = (v, events = [], opts = {}) => classify(v, events, { zoneNames, ...opts });
const known = [{ name: 'NAVIRE CONNU', mmsi: '227000001', imo: '9000001', category: 'logistique', operator: 'Opérateur', source: 'https://example.org' }];

test('règle 1 : navire répertorié par MMSI', () => {
  const r = run(vessel({ vesselType: 'other', mmsi: '227000001' }), [], { knownVessels: known });
  assert.equal(r.category, 'logistique');
  assert.equal(r.confidence, 'haute');
  assert.equal(r.reasons[0], 'Navire répertorié : NAVIRE CONNU, Opérateur.');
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
  assert.equal(r3.reasons[0], 'Navire de pêche : 3 épisodes de pêche détectés (27 h) dans la zone de Kerguelen.');
  const r1 = run(vessel(), [ev()]);
  assert.equal(r1.confidence, 'moyenne');
  assert.equal(r1.reasons[0], 'Navire de pêche : 1 épisode de pêche détecté (9 h) dans la zone de Kerguelen.');
});

test('plusieurs zones et élision devant une voyelle', () => {
  assert.match(run(vessel(), [ev({ zone: 'kerguelen' }), ev({ zone: 'europa' })]).reasons[0], /dans les zones de Kerguelen et Europa\.$/);
  assert.match(run(vessel(), [ev({ zone: 'europa' })]).reasons[0], /dans la zone d'Europa\.$/);
});

test('règle 5 : navire de pêche sans épisode = transit', () => {
  const r = run(vessel());
  assert.equal(r.category, 'peche_transit');
  assert.equal(r.confidence, 'moyenne');
});

test('règle 6 : transporteur ayant rencontré un pêcheur', () => {
  const r = run(vessel({ vesselType: 'carrier' }), [ev({ type: 'encounter', otherVesselName: 'PECHEUR', otherVesselType: 'fishing' })]);
  assert.equal(r.category, 'transbordement');
  assert.equal(r.reasons[0], 'Transporteur frigorifique ayant rencontré en mer le navire de pêche PECHEUR (21 nov.).');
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
  assert.match(r.reasons[0], /^Cargo ayant fait escale à PORT-AUX-FRANCAIS \(21 nov\.\)/);
});

test('règle 9 : cargo sans escale = commerce, confiance selon la durée', () => {
  assert.equal(run(vessel({ vesselType: 'tanker', presenceHours: 20 })).confidence, 'moyenne');
  const r = run(vessel({ vesselType: 'tanker', presenceHours: 4 }));
  assert.equal(r.category, 'commerce');
  assert.equal(r.confidence, 'faible');
  assert.equal(r.reasons[0], 'Pétrolier sans escale : passage de 4 h dans la zone de Kerguelen.');
});

test('règle 10 : type inconnu', () => {
  const r = run(vessel({ vesselType: null }));
  assert.equal(r.category, 'indetermine');
  assert.equal(r.confidence, 'faible');
  assert.match(r.reasons[0], /^Type inconnu/);
});

test('signal : interruption du signal AIS, sans présumer une coupure volontaire', () => {
  const r = run(vessel(), [ev({ type: 'gap', durationHours: 18 })]);
  assert.deepEqual(r.alerts, [{ type: 'gap', text: 'Signal AIS interrompu pendant 18 h dans la zone de Kerguelen (21 nov.).' }]);
});

test('signal : interruption de durée inconnue, sans tiret à la place des heures', () => {
  const r = run(vessel(), [ev({ type: 'gap', durationHours: null })]);
  assert.deepEqual(r.alerts.map((a) => a.text), ['Signal AIS interrompu dans la zone de Kerguelen (21 nov.).']);
});

test('signal : rencontre en mer, partenaire inconnu', () => {
  const r = run(vessel(), [ev({ type: 'encounter' })]);
  assert.deepEqual(r.alerts.map((a) => a.text), ['Rencontre en mer avec un navire non identifié (21 nov.).']);
});

test('signal : pêche apparente d’un navire étranger seulement', () => {
  const foreign = run(vessel({ flag: 'XXX' }), [ev()]);
  assert.ok(foreign.alerts.some((a) => a.type === 'foreign_fishing' && /ne prouve pas une infraction/.test(a.text)));
  assert.ok(!run(vessel({ flag: 'FRA' }), [ev()]).alerts.some((a) => a.type === 'foreign_fishing'));
  assert.ok(!run(vessel({ flag: 'XXX' })).alerts.some((a) => a.type === 'foreign_fishing'));
  assert.ok(!run(vessel({ flag: null }), [ev()]).alerts.some((a) => a.type === 'foreign_fishing'));
});

test('signal : la pêche étrangère nomme la zone au lieu de la dire française', () => {
  const r = run(vessel({ flag: 'XXX' }), [ev()]);
  assert.deepEqual(r.alerts.filter((a) => a.type === 'foreign_fishing').map((a) => a.text), [
    "Pêche apparente d'un navire étranger (pavillon XXX) dans la zone de Kerguelen : à vérifier, cela ne prouve pas une infraction.",
  ]);
});

test('signal : pas de pêche étrangère signalée hors zone économique reconnue', () => {
  const opts = { approximateZones: ['adelie'] };
  const adelie = ev({ zone: 'adelie', lat: -65, lon: 139 });
  assert.ok(!run(vessel({ flag: 'KOR' }), [adelie], opts).alerts.some((a) => a.type === 'foreign_fishing'));
  const mixed = run(vessel({ flag: 'KOR' }), [adelie, ev()], opts).alerts.find((a) => a.type === 'foreign_fishing');
  assert.match(mixed.text, /dans la zone de Kerguelen :/);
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
