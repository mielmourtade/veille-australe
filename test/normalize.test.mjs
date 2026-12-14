import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { flattenReportEntries, normalizePresenceRow, densityCells, normalizeEvents, normalizeIdentity } from '../scripts/lib/normalize.mjs';

const fixture = (name) => JSON.parse(readFileSync(new URL(`./fixtures/${name}`, import.meta.url), 'utf8'));

test('aplatit les rapports plats et imbriqués de la même façon', () => {
  const flat = flattenReportEntries(fixture('report-flat.json'));
  const nested = flattenReportEntries(fixture('report-nested.json'));
  assert.equal(flat.length, 4);
  assert.deepEqual(nested, flat);
  assert.deepEqual(flattenReportEntries(null), []);
});

test('normalise une ligne de présence', () => {
  const [first, , third, noId] = flattenReportEntries(fixture('report-flat.json'));
  assert.deepEqual(normalizePresenceRow(first, 'kerguelen'), {
    vesselId: 'a', zone: 'kerguelen', date: '2026-11-20', hours: 12.5, name: 'ALPHA', flag: 'ESP',
    mmsi: '224000001', imo: null, callsign: 'EA1', vesselType: 'fishing', gearType: 'set_longlines',
  });
  assert.equal(normalizePresenceRow(third, 'kerguelen').vesselType, 'cargo');
  assert.equal(normalizePresenceRow(third, 'kerguelen').vesselId, 'b');
  assert.equal(normalizePresenceRow(noId, 'kerguelen'), null);
});

test('agrège la densité en cellules de 0,5°', () => {
  const rows = [{ lat: -49.2, lon: 69.7, hours: 2 }, { lat: '-49.1', lon: 69.9, hours: 3 }, { lat: 'x', lon: 1, hours: 1 }];
  assert.deepEqual(densityCells(rows), [[69.75, -49.25, 5]]);
});

test('remet à l’échelle une densité exprimée en dixièmes de degré', () => {
  assert.deepEqual(densityCells([{ lat: -492, lon: 697, hours: 2 }]), [[69.75, -49.25, 2]]);
});

test('normalise les événements et ignore les invalides', () => {
  const { events, stubs } = normalizeEvents(fixture('events.json'), 'kerguelen');
  assert.deepEqual(events.map((e) => e.id), ['f1', 'n1', 'n1~2', 'g1', 'p1']);
  const fishing = events[0];
  assert.equal(fishing.lat, -49.21);
  assert.equal(fishing.durationHours, 9);
  assert.equal(fishing.zone, 'kerguelen');
  const [meet, mirror] = [events[1], events[2]];
  assert.equal(meet.otherVesselId, 'c');
  assert.equal(meet.otherVesselType, 'carrier');
  assert.equal(mirror.vesselId, 'c');
  assert.equal(mirror.otherVesselName, 'ALPHA');
  assert.equal(mirror.otherVesselType, 'fishing');
  assert.equal(events[3].durationHours, 18);
  assert.equal(events[4].anchorage, 'PORT-AUX-FRANCAIS');
  assert.deepEqual([...new Set(stubs.map((s) => s.id))].sort(), ['a', 'b', 'c']);
  assert.deepEqual(stubs.find((s) => s.id === 'c'), { id: 'c', name: 'CHARLIE', flag: 'PAN', mmsi: '351000001', vesselType: 'carrier' });
});

test('normalise une identité complète', () => {
  const [full] = fixture('identity.json').entries;
  assert.deepEqual(normalizeIdentity(full), {
    ids: ['a', 'a-old'], name: 'ALPHA', flag: 'ESP', imo: '9100001', callsign: 'EA1', selfReportedShiptype: 'FISHING',
    vesselType: 'fishing', gearType: 'set_longlines', owner: 'ARMADORA ALPHA SL', authorizations: ['CCAMLR', 'IOTC'],
  });
});

test('ignore un événement sans date valide et refuse une durée négative', () => {
  const vessel = { id: 'a', name: 'ALPHA', flag: 'ESP', ssvid: '224000001', type: 'FISHING' };
  const position = { lat: -49, lon: 70 };
  const { events } = normalizeEvents([
    { id: 'sans-date', type: 'fishing', position, vessel },
    { id: 'date-illisible', type: 'fishing', start: 'hier', position, vessel },
    { id: 'gap-negatif', type: 'gap', start: '2026-11-21T10:00:00Z', end: '2026-11-21T04:00:00Z', gap: { durationHours: -6 }, position, vessel },
  ], 'kerguelen');
  assert.deepEqual(events.map((e) => [e.id, e.durationHours]), [['gap-negatif', null]]);
});

test('normalise une identité minimale (selfReportedInfo en objet)', () => {
  const [, minimal] = fixture('identity.json').entries;
  const idt = normalizeIdentity(minimal);
  assert.deepEqual(idt.ids, ['m']);
  assert.equal(idt.selfReportedShiptype, 'MILITARY_OPS');
  assert.equal(idt.owner, null);
  assert.equal(idt.authorizations, null, 'champ absent : autorisations inconnues, pas « aucune »');
  assert.deepEqual(normalizeIdentity({ selfReportedInfo: [], registryPublicAuthorizations: [] }).authorizations, []);
  assert.equal(idt.vesselType, null);
});
