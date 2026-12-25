import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fmtDate, fmtDateLong, fmtHours, fmtRelative, fmtNumber, plural, listFr } from '../site/js/format.js';

test('fmtDate écrit le jour et le mois en toutes lettres', () => {
  assert.equal(fmtDate('2026-11-21'), '21\u00a0novembre');
  assert.equal(fmtDate('2026-11-21T23:30:00Z'), '21\u00a0novembre');
  assert.equal(fmtDate('2026-12-01'), '1er\u00a0décembre');
  assert.equal(fmtDate(null), 'date inconnue');
  assert.equal(fmtDate('pas une date'), 'date inconnue');
});

test("fmtDateLong ajoute l'année", () => {
  assert.equal(fmtDateLong('2026-12-10'), '10\u00a0décembre 2026');
});

test('fmtHours arrondit et gère les petites durées', () => {
  assert.equal(fmtHours(9.4), '9\u00a0heures');
  assert.equal(fmtHours(1.2), '1\u00a0heure');
  assert.equal(fmtHours(0.5), 'moins d’une heure');
  assert.equal(fmtHours(null), 'durée inconnue');
});

test('fmtHours compte en jours à partir de trois jours', () => {
  assert.equal(fmtHours(59), '59\u00a0heures');
  assert.equal(fmtHours(72), '3\u00a0jours');
  assert.equal(fmtHours(2207), '92\u00a0jours');
});

test('fmtRelative exprime une durée écoulée', () => {
  const now = Date.parse('2026-12-14T08:00:00Z');
  assert.equal(fmtRelative('2026-12-14T07:50:00Z', now), 'il y a 10\u00a0minutes');
  assert.equal(fmtRelative('2026-12-14T06:00:00Z', now), 'il y a 2\u00a0heures');
  assert.equal(fmtRelative('2026-12-10T08:00:00Z', now), 'il y a 4\u00a0jours');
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

test('fmtNumber sépare les milliers par une espace insécable', () => {
  assert.equal(fmtNumber(1087), '1\u00a0087');
  assert.equal(fmtNumber(12), '12');
});
