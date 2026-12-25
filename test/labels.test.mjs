import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CATEGORIES, authorizationLabel, gearLabel, vesselTypeLabel } from '../site/js/categories.js';

test('les types et les engins sont écrits en français', () => {
  assert.equal(vesselTypeLabel('tanker'), 'Pétrolier');
  assert.equal(vesselTypeLabel('cargo_or_tanker'), 'Navire de commerce');
  assert.equal(vesselTypeLabel('inactive'), 'Type inconnu');
  assert.equal(gearLabel('set_longlines'), 'palangre de fond');
  assert.equal(gearLabel('cargo'), null);
});

test('les autorisations de pêche portent le nom français de leur organisation', () => {
  assert.equal(authorizationLabel('IOTC'), 'Commission des thons de l’océan Indien');
  assert.equal(authorizationLabel('ZZZ'), 'ZZZ');
});

test('les catégories reprennent les termes du README', () => {
  assert.deepEqual(CATEGORIES.map((c) => c.label), ['Pêche active', 'Pêche en transit', 'Transbordement possible', 'Logistique des bases', 'État ou armée', 'Recherche scientifique', 'Commerce en transit', 'Indéterminé']);
});

test('garde la majuscule de l’État au milieu d’une phrase', async () => {
  const { categoryInSentence } = await import('../site/js/categories.js');
  assert.equal(categoryInSentence('etat'), 'État ou armée');
  assert.equal(categoryInSentence('peche_active'), 'pêche active');
  assert.equal(categoryInSentence('inexistante'), 'indéterminé');
});
