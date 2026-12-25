import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CATEGORY_KEYS } from '../site/js/categories.js';
import { SHIPS, FLAG, colorOf } from '../site/js/sprites.js';

test('chaque catégorie a son navire en pixels', () => {
  assert.deepEqual(Object.keys(SHIPS).sort(), [...CATEGORY_KEYS].sort());
});

test('les dessins sont rectangulaires et toutes leurs couleurs sont définies', () => {
  for (const [key, sprite] of [...Object.entries(SHIPS), ['fanion', FLAG]]) {
    for (const row of sprite.rows) {
      assert.equal(row.length, sprite.rows[0].length, key);
      for (const letter of row) if (letter !== '.') assert.match(colorOf(sprite, letter) ?? '', /^#[0-9a-f]{6}$/, `${key} ${letter}`);
    }
  }
  for (const sprite of Object.values(SHIPS)) assert.equal(sprite.rows.length, 14);
});
