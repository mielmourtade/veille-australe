import { test } from 'node:test';
import assert from 'node:assert/strict';
import { assembleDataset } from '../scripts/lib/assemble.mjs';
import { validateDataset } from '../scripts/lib/validate.mjs';

const zones = [
  { key: 'kerguelen', name: 'Kerguelen', district: 'kerguelen', regionId: 8387, label: [69.5, -49.3], note: null },
  { key: 'adelie', name: 'Terre Adélie', district: 'adelie', regionId: null, label: [140, -66.66], note: 'approx', polygon: [[[136, -60], [142, -60], [142, -67.5], [136, -60]]] },
];
const districts = [{ key: 'kerguelen', name: 'Kerguelen' }, { key: 'adelie', name: 'Terre Adélie' }];
const presence = (o) => ({ vesselId: 'a', zone: 'kerguelen', date: '2026-11-20', hours: 12.5, name: 'ALPHA', flag: 'ESP', mmsi: '224000001', imo: null, callsign: null, vesselType: 'fishing', gearType: 'set_longlines', ...o });
const event = (o) => ({ id: 'f1', vesselId: 'a', type: 'fishing', start: '2026-11-21T10:00:00Z', end: '2026-11-21T19:00:00Z', lat: -49.2, lon: 69.8, zone: 'kerguelen', durationHours: 9, otherVesselId: null, otherVesselName: null, otherVesselType: null, anchorage: null, ...o });

function build(overrides = {}) {
  return assembleDataset({
    zones, districts, window: { start: '2026-11-10', end: '2026-12-10' }, generatedAt: '2026-12-14T06:00:00Z',
    presenceRows: [presence(), presence({ date: '2026-11-21', hours: 3 })],
    events: [
      event(),
      event(),
      event({ id: 'n1', type: 'encounter', start: '2026-11-22T02:00:00Z', otherVesselId: 'c', otherVesselName: 'CHARLIE', otherVesselType: 'carrier' }),
      event({ id: 'n1~2', vesselId: 'c', type: 'encounter', start: '2026-11-22T02:00:00Z', otherVesselId: 'a', otherVesselName: 'ALPHA', otherVesselType: 'fishing' }),
    ],
    stubs: [
      { id: 'a', name: 'ALPHA', flag: 'ESP', mmsi: '224000001', vesselType: 'fishing' },
      { id: 'c', name: null, flag: 'P4', mmsi: '351000001', vesselType: 'carrier' },
    ],
    identities: [{ ids: ['a'], name: 'ALPHA', flag: 'ESP', imo: '9100001', callsign: 'EA1', selfReportedShiptype: 'FISHING', vesselType: 'fishing', gearType: 'set_longlines', owner: 'ARMADORA ALPHA SL', authorizations: ['IOTC'] }],
    density: [[69.75, -49.25, 15.5]],
    ...overrides,
  });
}

test('produit un jeu de données valide', () => {
  assert.deepEqual(validateDataset(build()), []);
});

test('agrège la présence d’un navire sur plusieurs jours', () => {
  const a = build().vessels.find((v) => v.id === 'a');
  assert.equal(a.presenceHours, 15.5);
  assert.equal(a.firstSeen, '2026-11-20');
  assert.equal(a.lastSeen, '2026-11-22');
  assert.equal(a.owner, 'ARMADORA ALPHA SL');
  assert.equal(a.imo, '9100001');
  assert.deepEqual(a.authorizations, ['IOTC']);
  assert.equal(a.category, 'peche_active');
  assert.equal(a.gfwUrl, 'https://globalfishingwatch.org/map/fishing-activity/default-public/vessel/a');
  assert.ok(!('selfReportedShiptype' in a));
});

test('crée un navire connu seulement par un événement, sans identité', () => {
  const c = build().vessels.find((v) => v.id === 'c');
  assert.equal(c.presenceHours, 0);
  assert.deepEqual(c.zones, ['kerguelen']);
  assert.equal(c.name, null);
  assert.equal(c.flag, null);
  assert.equal(c.category, 'transbordement');
  assert.equal(c.authorizations, null);
});

test('pas de signal de pêche étrangère dans la zone approximative de Terre Adélie', () => {
  const d = build({
    presenceRows: [presence({ zone: 'adelie' })],
    events: [event({ zone: 'adelie', lat: -65, lon: 139 })],
    stubs: [{ id: 'a', name: 'ALPHA', flag: 'ESP', mmsi: '224000001', vesselType: 'fishing' }],
  });
  const a = d.vessels.find((v) => v.id === 'a');
  assert.equal(a.category, 'peche_active');
  assert.ok(!a.alerts.some((x) => x.type === 'foreign_fishing'));
  assert.deepEqual(validateDataset(d), []);
});

test('élimine les événements en double', () => {
  assert.deepEqual(build().events.map((e) => e.id), ['f1', 'n1', 'n1~2']);
});

test('les événements publiés n’exposent pas le type du partenaire', () => {
  assert.ok(!('otherVesselType' in build().events[0]));
});

test('remplit les métadonnées', () => {
  const { meta } = build();
  assert.equal(meta.dataStart, '2026-11-10');
  assert.equal(meta.demo, false);
  assert.deepEqual(meta.zones.map((z) => [z.key, z.approximate]), [['kerguelen', false], ['adelie', true]]);
  assert.deepEqual(meta.districts, districts);
});

test('applique les navires connus', () => {
  const data = build({ knownVessels: [{ name: 'CHARLIE', mmsi: '351000001', imo: null, category: 'etat', operator: 'Test', source: 'https://example.org' }] });
  assert.equal(data.vessels.find((v) => v.id === 'c').category, 'etat');
});

test('un type trop vague est précisé par la catégorie détaillée', () => {
  const zones = [{ key: 'kerguelen', name: 'Kerguelen', district: 'kerguelen', regionId: 1, label: [0, 0], note: null }];
  const row = (id, vesselType, gearType) => presence({ vesselId: id, vesselType, gearType });
  const data = assembleDataset({
    zones, districts: [], window: { start: '2026-11-10', end: '2026-12-10' }, generatedAt: '2026-12-14T06:00:00Z',
    presenceRows: [row('p', 'other_non_fishing', 'tanker'), row('q', 'other_non_fishing', 'other_non_fishing'), row('r', 'fishing', 'trawlers')],
  });
  const of = (id) => data.vessels.find((v) => v.id === id);
  assert.equal(of('p').vesselType, 'tanker');
  assert.equal(of('p').category, 'commerce');
  assert.equal(of('q').category, 'indetermine');
  assert.equal(of('r').vesselType, 'fishing');
});
