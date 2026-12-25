import { test } from 'node:test';
import assert from 'node:assert/strict';
import { countryName } from '../site/js/countries.js';

test('traduit les codes de pavillon en noms de pays français', () => {
  const expected = { FRA: 'France', ESP: 'Espagne', LBR: 'Libéria', MHL: 'Îles Marshall', PAN: 'Panama', HKG: 'Hong Kong', ATF: 'Terres australes françaises', REU: 'La Réunion', KOR: 'Corée du Sud', GBR: 'Royaume-Uni', SYC: 'Seychelles', TZA: 'Tanzanie' };
  for (const [code, name] of Object.entries(expected)) assert.equal(countryName(code), name, code);
});

test('garde le code quand il est inconnu et le dit quand il manque', () => {
  assert.equal(countryName('XXX'), 'XXX');
  assert.equal(countryName(null), 'Pavillon inconnu');
});
