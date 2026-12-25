import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const config = JSON.parse(readFileSync(new URL('../config/zones.json', import.meta.url), 'utf8'));

test('les 9 zones du cahier des charges sont présentes', () => {
  assert.deepEqual(config.zones.map((z) => z.key).sort(), [
    'adelie', 'amsterdam', 'bassas-da-india', 'crozet', 'europa', 'glorieuses', 'juan-de-nova', 'kerguelen', 'tromelin',
  ]);
});

test('chaque zone a une clé unique et un district déclaré', () => {
  const keys = config.zones.map((z) => z.key);
  assert.equal(new Set(keys).size, keys.length);
  const districts = new Set(config.districts.map((d) => d.key));
  for (const z of config.zones) assert.ok(districts.has(z.district), z.key);
});

test('une zone a soit un identifiant officiel, soit un polygone', () => {
  for (const z of config.zones) {
    assert.equal(z.regionId === null, Array.isArray(z.polygon), z.key);
    if (z.regionId !== null) assert.ok(Number.isInteger(z.regionId), z.key);
  }
});

test('les revendications sur les îles Éparses sont signalées, État par État', () => {
  const note = Object.fromEntries(config.zones.map((z) => [z.key, z.note ?? '']));
  assert.match(note.glorieuses, /Madagascar/);
  assert.match(note.glorieuses, /Comores/);
  for (const key of ['juan-de-nova', 'bassas-da-india', 'europa']) assert.match(note[key], /Madagascar/, key);
  assert.match(note.tromelin, /Maurice/);
  assert.doesNotMatch(note.tromelin, /Madagascar/);
});

test("les points d'étiquette sont des coordonnées valides", () => {
  for (const z of config.zones) {
    const [lon, lat] = z.label;
    assert.ok(lon >= -180 && lon <= 180 && lat >= -90 && lat <= 90, z.key);
  }
});

test('les notes et les noms suivent la typographie du site', () => {
  for (const text of [...config.zones.flatMap((z) => [z.name, z.note]), ...config.districts.map((d) => d.name)].filter(Boolean)) assert.doesNotMatch(text, /[–—·;']|St-/, text);
});
