import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validateDataset, assertValid } from '../scripts/lib/validate.mjs';

function dataset() {
  return {
    meta: {
      generatedAt: '2026-12-14T06:00:00Z', dataStart: '2026-11-10', dataEnd: '2026-12-10', demo: false, source: 'Global Fishing Watch',
      zones: [{ key: 'kerguelen', name: 'Kerguelen', district: 'kerguelen', label: [69.5, -49.3], note: null, approximate: false }],
      districts: [{ key: 'kerguelen', name: 'Kerguelen' }],
    },
    vessels: [{
      id: 'v1', name: 'TEST', flag: 'FRA', mmsi: '1', imo: null, callsign: null, vesselType: 'fishing', gearType: null,
      owner: null, authorizations: [], zones: ['kerguelen'], presenceHours: 12, firstSeen: '2026-11-20', lastSeen: '2026-11-21',
      gfwUrl: 'https://globalfishingwatch.org', category: 'peche_active', confidence: 'haute', reasons: ['raison'], alerts: [],
    }],
    events: [{
      id: 'e1', vesselId: 'v1', type: 'fishing', start: '2026-11-21T10:00:00Z', end: '2026-11-21T19:00:00Z',
      lat: -49.2, lon: 69.8, zone: 'kerguelen', durationHours: 9, otherVesselId: null, otherVesselName: null, anchorage: null,
    }],
    density: [[69.75, -49.25, 120]],
  };
}

test('un jeu de données correct est accepté', () => {
  assert.deepEqual(validateDataset(dataset()), []);
});

test('des autorisations inconnues (null) sont acceptées, une valeur absurde non', () => {
  const d = dataset();
  d.vessels[0].authorizations = null;
  assert.deepEqual(validateDataset(d), []);
  d.vessels[0].authorizations = 'IOTC';
  assert.deepEqual(validateDataset(d), ['vessels[0].authorizations invalide']);
});

test('un jeu sans navire ni événement est valide', () => {
  const d = dataset();
  d.vessels = []; d.events = []; d.density = [];
  assert.deepEqual(validateDataset(d), []);
});

test('détecte une catégorie inconnue', () => {
  const d = dataset(); d.vessels[0].category = 'pirate';
  assert.match(validateDataset(d).join('\n'), /category inconnue/);
});

test('détecte un événement rattaché à un navire inconnu', () => {
  const d = dataset(); d.events[0].vesselId = 'fantome';
  assert.match(validateDataset(d).join('\n'), /vesselId inconnu/);
});

test('détecte des coordonnées impossibles', () => {
  const d = dataset(); d.events[0].lat = 125;
  assert.match(validateDataset(d).join('\n'), /coordonnées invalides/);
});

test('détecte un identifiant de navire en double', () => {
  const d = dataset(); d.vessels.push({ ...d.vessels[0] });
  assert.match(validateDataset(d).join('\n'), /en double/);
});

test('détecte un pavillon mal formé et une zone inconnue', () => {
  const d = dataset(); d.vessels[0].flag = 'fr'; d.vessels[0].zones = ['lune'];
  const errors = validateDataset(d).join('\n');
  assert.match(errors, /flag invalide/);
  assert.match(errors, /zones invalide/);
});

test('détecte une densité mal formée', () => {
  const d = dataset(); d.density = [[1, 2]];
  assert.match(validateDataset(d).join('\n'), /density invalide/);
});

test('assertValid lève une erreur explicite', () => {
  const d = dataset(); d.meta.demo = 'non';
  assert.throws(() => assertValid(d), /Jeu de données invalide[\s\S]*meta\.demo/);
  assert.equal(assertValid(dataset()).meta.source, 'Global Fishing Watch');
});
