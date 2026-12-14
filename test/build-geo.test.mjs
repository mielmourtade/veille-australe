import { test } from 'node:test';
import assert from 'node:assert/strict';
import { simplifyLine, simplifyGeometry } from '../scripts/build-geo.mjs';

test('supprime les points presque alignés', () => {
  assert.deepEqual(simplifyLine([[0, 0], [1, 0.0001], [2, 0], [2, 2]], 0.01), [[0, 0], [2, 0], [2, 2]]);
});

test('garde les points significatifs', () => {
  assert.deepEqual(simplifyLine([[0, 0], [1, 1], [2, 0]], 0.01), [[0, 0], [1, 1], [2, 0]]);
});

test('simplifie un polygone, arrondit et referme les anneaux', () => {
  const g = simplifyGeometry({ type: 'Polygon', coordinates: [[[0, 0], [1, 0.00001], [2, 0], [2, 2], [0, 2], [0, 0]]] }, 0.01);
  assert.deepEqual(g, { type: 'Polygon', coordinates: [[[0, 0], [2, 0], [2, 2], [0, 2], [0, 0]]] });
});

test('élimine les anneaux trop petits et les polygones vides', () => {
  const tiny = [[[0, 0], [0.001, 0], [0.001, 0.001], [0, 0]]];
  const big = [[[10, 10], [12, 10], [12, 12], [10, 10]]];
  const g = simplifyGeometry({ type: 'MultiPolygon', coordinates: [tiny, big] }, 0.01);
  assert.deepEqual(g.coordinates, [big]);
  assert.equal(simplifyGeometry({ type: 'Polygon', coordinates: tiny }, 0.01), null);
  assert.equal(simplifyGeometry({ type: 'Point', coordinates: [0, 0] }, 0.01), null);
});
