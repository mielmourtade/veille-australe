import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { validateDataset } from '../scripts/lib/validate.mjs';
import { buildDemo } from '../scripts/make-demo.mjs';

const config = JSON.parse(readFileSync(new URL('../config/zones.json', import.meta.url), 'utf8'));
const demo = JSON.parse(readFileSync(new URL('../site/data/demo.json', import.meta.url), 'utf8'));

test('la démo publiée est valide et marquée comme démo', () => {
  assert.deepEqual(validateDataset(demo), []);
  assert.equal(demo.meta.demo, true);
});

test('la démo publiée correspond au générateur (déterministe)', () => {
  assert.deepEqual(buildDemo(config), demo);
});

test('tous les navires de démo sont fictifs', () => {
  for (const v of demo.vessels) assert.match(v.mmsi, /^000000\d{3}$/, v.name);
});

test('la démo illustre chaque catégorie utile et des signaux', () => {
  const categories = new Set(demo.vessels.map((v) => v.category));
  for (const c of ['peche_active', 'peche_transit', 'transbordement', 'logistique', 'etat', 'recherche', 'commerce']) assert.ok(categories.has(c), c);
  const alertTypes = new Set(demo.vessels.flatMap((v) => v.alerts.map((a) => a.type)));
  for (const t of ['gap', 'encounter', 'foreign_fishing']) assert.ok(alertTypes.has(t), t);
});
