import { test } from 'node:test';
import assert from 'node:assert/strict';
import { zonesIndex, filterVessels, countSummary, sortVessels, groupEventsByVessel, flagCounts, parseHash, buildHash, resolveSelection, isStale } from '../site/js/model.js';

const zoneIndex = zonesIndex([{ key: 'kerguelen', district: 'kerguelen' }, { key: 'europa', district: 'eparses' }, { key: 'tromelin', district: 'eparses' }]);
const v = (id, o = {}) => ({ id, name: id, flag: 'FRA', zones: ['kerguelen'], category: 'commerce', presenceHours: 10, alerts: [], ...o });
const vessels = [
  v('a'),
  v('b', { zones: ['europa'], category: 'peche_active', flag: 'ESP' }),
  v('c', { zones: ['tromelin'], flag: null, alerts: [{ type: 'gap', text: 'x' }] }),
  v('d', { category: 'peche_transit', presenceHours: 50 }),
];

test('filtre par district, catégorie et pavillon', () => {
  assert.deepEqual(filterVessels(vessels, { district: 'eparses' }, zoneIndex).map((x) => x.id), ['b', 'c']);
  assert.deepEqual(filterVessels(vessels, { categories: new Set(['peche_active', 'peche_transit']) }, zoneIndex).map((x) => x.id), ['b', 'd']);
  assert.deepEqual(filterVessels(vessels, { flag: '—' }, zoneIndex).map((x) => x.id), ['c']);
  assert.equal(filterVessels(vessels, {}, zoneIndex).length, 4);
});

test('compte navires, pêche et alertes, y compris sans navire', () => {
  assert.deepEqual(countSummary(vessels), { total: 4, fishing: 2, alerts: 1 });
  assert.deepEqual(countSummary([]), { total: 0, fishing: 0, alerts: 0 });
});

test('trie : alertes, puis catégorie, puis durée de présence', () => {
  assert.deepEqual(sortVessels(vessels).map((x) => x.id), ['c', 'b', 'd', 'a']);
});

test('regroupe les événements par navire', () => {
  const m = groupEventsByVessel([{ vesselId: 'a', id: 1 }, { vesselId: 'b', id: 2 }, { vesselId: 'a', id: 3 }]);
  assert.deepEqual(m.get('a').map((e) => e.id), [1, 3]);
});

test('compte les pavillons, pavillon absent noté —', () => {
  assert.deepEqual(flagCounts(vessels), [['FRA', 2], ['ESP', 1], ['—', 1]]);
});

test('lit et écrit l’adresse partageable', () => {
  assert.deepEqual(parseHash('#z=eparses&v=b'), { vessel: 'b', district: 'eparses' });
  assert.deepEqual(parseHash(''), { vessel: null, district: null });
  assert.equal(buildHash({ vessel: 'b', district: 'eparses' }), '#z=eparses&v=b');
  assert.equal(buildHash({}), '');
});

test('ignore un navire ou un district inconnus dans l’adresse', () => {
  const data = { vessels, meta: { districts: [{ key: 'eparses' }] } };
  assert.deepEqual(resolveSelection({ vessel: 'zzz', district: 'lune' }, data), { vessel: null, district: null });
  assert.deepEqual(resolveSelection({ vessel: 'a', district: 'eparses' }, data), { vessel: 'a', district: 'eparses' });
});

test('signale des données trop anciennes', () => {
  const now = Date.parse('2026-12-14T08:00:00Z');
  assert.equal(isStale('2026-12-14T06:00:00Z', now), false);
  assert.equal(isStale('2026-12-11T06:00:00Z', now), true);
  assert.equal(isStale('n’importe quoi', now), true);
});
