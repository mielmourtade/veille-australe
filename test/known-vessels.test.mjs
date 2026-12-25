import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { CATEGORY_KEYS } from '../site/js/categories.js';
import { classify } from '../scripts/lib/classify.mjs';

const list = JSON.parse(readFileSync(new URL('../config/known-vessels.json', import.meta.url), 'utf8'));

test('chaque navire connu est identifiable et sourcé', () => {
  assert.ok(Array.isArray(list));
  for (const k of list) {
    assert.equal(typeof k.name, 'string', JSON.stringify(k));
    assert.ok(k.mmsi || k.imo, `${k.name} : MMSI ou IMO requis`);
    if (k.mmsi) assert.match(k.mmsi, /^\d{9}$/, k.name);
    if (k.imo) assert.match(k.imo, /^\d{7}$/, k.name);
    assert.ok(CATEGORY_KEYS.includes(k.category), k.name);
    assert.equal(typeof k.operator, 'string', k.name);
    assert.match(k.source, /^https:\/\//, k.name);
  }
});

test('le Xue Long, déclaré comme cargo, est reconnu comme navire de recherche', () => {
  const vessel = { name: 'XUE LONG', flag: 'CHN', mmsi: '412018330', imo: '8877899', vesselType: 'cargo_or_tanker', zones: ['adelie'], presenceHours: 9 };
  const r = classify(vessel, [], { knownVessels: list, zoneNames: { adelie: 'Terre Adélie' }, approximateZones: ['adelie'] });
  assert.equal(r.category, 'recherche');
  assert.equal(r.confidence, 'haute');
  assert.deepEqual(r.reasons, ['Ce navire connu est exploité par l’Institut chinois de recherche polaire.']);
});
