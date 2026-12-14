import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fmtDate, fmtDateLong, fmtHours, fmtRelative, plural, listFr } from '../site/js/format.js';

test('fmtDate formate une date courte en français', () => {
  assert.equal(fmtDate('2026-11-21'), '21 nov.');
  assert.equal(fmtDate('2026-11-21T23:30:00Z'), '21 nov.');
  assert.equal(fmtDate(null), '—');
  assert.equal(fmtDate('pas une date'), '—');
});

test("fmtDateLong ajoute l'année", () => {
  assert.equal(fmtDateLong('2026-12-10'), '10 déc. 2026');
});

test('fmtHours arrondit et gère les petites durées', () => {
  assert.equal(fmtHours(9.4), '9 h');
  assert.equal(fmtHours(0.5), "moins d'une heure");
  assert.equal(fmtHours(null), '—');
});

test('fmtRelative exprime une durée écoulée', () => {
  const now = Date.parse('2026-12-14T08:00:00Z');
  assert.equal(fmtRelative('2026-12-14T07:50:00Z', now), 'il y a 10 min');
  assert.equal(fmtRelative('2026-12-14T06:00:00Z', now), 'il y a 2 h');
  assert.equal(fmtRelative('2026-12-10T08:00:00Z', now), 'il y a 4 j');
});

test('plural suit la règle française (0 et 1 au singulier)', () => {
  assert.equal(plural(0, 'épisode', 'épisodes'), 'épisode');
  assert.equal(plural(1, 'épisode', 'épisodes'), 'épisode');
  assert.equal(plural(3, 'épisode', 'épisodes'), 'épisodes');
});

test('listFr joint avec des virgules et « et »', () => {
  assert.equal(listFr([]), '');
  assert.equal(listFr(['A']), 'A');
  assert.equal(listFr(['A', 'B', 'C']), 'A, B et C');
});
