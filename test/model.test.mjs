import { test } from 'node:test';
import assert from 'node:assert/strict';
import { zonesIndex, filterVessels, countSummary, sortVessels, groupEventsByVessel, flagCounts, UNKNOWN_FLAG, summarySentence, latestEvents, eventSentence, freeBoxes, parseHash, buildHash, resolveSelection, isStale } from '../site/js/model.js';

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
  assert.deepEqual(filterVessels(vessels, { flag: UNKNOWN_FLAG }, zoneIndex).map((x) => x.id), ['c']);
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

test('compte les pavillons, pavillon absent compris', () => {
  assert.deepEqual(flagCounts(vessels), [['FRA', 2], ['ESP', 1], [UNKNOWN_FLAG, 1]]);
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

test('résume la sélection en une phrase', () => {
  assert.equal(summarySentence({ total: 1087, fishing: 12, alerts: 9 }), '1\u00a0087 navires observés, dont 12 de pêche et 9 à vérifier.');
  assert.equal(summarySentence({ total: 6, fishing: 5, alerts: 0 }), '6 navires observés, dont 5 de pêche.');
  assert.equal(summarySentence({ total: 3, fishing: 0, alerts: 1 }), '3 navires observés, dont 1 à vérifier.');
  assert.equal(summarySentence({ total: 1, fishing: 0, alerts: 0 }), '1 navire observé.');
  assert.equal(summarySentence({ total: 12, fishing: 12, alerts: 3 }), '12 navires de pêche observés, dont 3 à vérifier.');
  assert.equal(summarySentence({ total: 1, fishing: 1, alerts: 1 }), '1 navire de pêche observé et à vérifier.');
  assert.equal(summarySentence({ total: 0, fishing: 0, alerts: 0 }), 'Aucun navire ne correspond à ces filtres.');
});

test('repère le dernier événement de chaque navire', () => {
  const events = [
    { id: 1, vesselId: 'a', start: '2026-12-01T00:00:00Z' }, { id: 2, vesselId: 'a', start: '2026-12-05T00:00:00Z' }, { id: 3, vesselId: 'b', start: '2026-11-30T00:00:00Z' },
  ];
  assert.deepEqual([...latestEvents(events)].sort(), [2, 3]);
});

test('décrit chaque événement en une phrase', () => {
  assert.equal(eventSentence({ type: 'fishing', durationHours: 9 }), 'Activité de pêche pendant 9\u00a0heures');
  assert.equal(eventSentence({ type: 'encounter', durationHours: 4, otherVesselName: 'ALPHA' }), 'Rencontre en mer avec ALPHA pendant 4\u00a0heures');
  assert.equal(eventSentence({ type: 'encounter', durationHours: null, otherVesselName: null }), 'Rencontre en mer avec un navire non identifié');
  assert.equal(eventSentence({ type: 'port_visit', durationHours: 20, anchorage: 'PORT-AUX-FRANÇAIS' }), 'Escale à PORT-AUX-FRANÇAIS pendant 20\u00a0heures');
});

test('ne garde que les étiquettes qui n’en recouvrent pas une autre', () => {
  const box = (left, top, right, bottom) => ({ left, top, right, bottom });
  assert.deepEqual(freeBoxes([box(0, 0, 10, 10), box(5, 5, 15, 15), box(20, 0, 30, 10)]), [true, false, true]);
  assert.deepEqual(freeBoxes([box(0, 0, 10, 10), box(5, 5, 15, 15), box(12, 12, 20, 20)]), [true, false, true]);
  assert.deepEqual(freeBoxes([]), []);
});
