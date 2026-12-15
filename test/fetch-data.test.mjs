import { test } from 'node:test';
import assert from 'node:assert/strict';
import { computeWindow, checkRegions, collect, sameContent, main, failureLine, EVENT_DATASETS } from '../scripts/fetch-data.mjs';

test('en CI, l’échec est publié comme annotation GitHub, lisible sans connexion', () => {
  const err = new Error('Erreur 422 : 100% "body malformed"\nsuite');
  assert.equal(failureLine(err, {}), 'Échec de la collecte : Erreur 422 : 100% "body malformed"\nsuite');
  assert.equal(failureLine(err, { GITHUB_ACTIONS: 'true' }), '::error title=Collecte::Échec de la collecte : Erreur 422 : 100%25 "body malformed"%0Asuite');
});

const config = {
  regionDataset: 'public-eez-areas',
  districts: [{ key: 'kerguelen', name: 'Kerguelen' }, { key: 'adelie', name: 'Terre Adélie' }],
  zones: [
    { key: 'kerguelen', name: 'Kerguelen', district: 'kerguelen', regionId: 8387, label: [69.5, -49.3], note: null },
    { key: 'adelie', name: 'Terre Adélie', district: 'adelie', regionId: null, label: [140, -66.66], note: null, polygon: [[[136, -60], [142, -60], [142, -67.5], [136, -67.5], [136, -60]]] },
  ],
};

function fakeClient() {
  const calls = [];
  return {
    calls,
    async request(method, path, opts = {}) {
      calls.push({ method, path, ...opts });
      if (path.startsWith('/datasets/')) return [{ id: 8387, label: 'Kerguelen' }];
      if (path === '/4wings/report' && opts.query['group-by'] === 'VESSEL_ID') {
        return { entries: [{ vesselId: 'a', shipName: 'ALPHA', flag: 'ESP', vesselType: 'FISHING', date: '2026-11-20', hours: 5 }] };
      }
      if (path === '/4wings/report') return { entries: [{ lat: -49.2, lon: 69.7, hours: 3 }] };
      if (path === '/vessels') return { entries: [{ selfReportedInfo: { id: 'a', shipname: 'ALPHA', flag: 'ESP' }, registryOwners: [{ name: 'ARMADOR', dateTo: '2026-01-01' }] }] };
      throw new Error(`inattendu : ${path}`);
    },
    async paginate(method, path, opts = {}) {
      calls.push({ method, path, paginated: true, ...opts });
      if (opts.body.datasets[0] !== EVENT_DATASETS[0]) return [];
      return [{ id: `f-${calls.length}`, type: 'fishing', start: '2026-11-21T10:00:00Z', end: '2026-11-21T12:00:00Z', position: { lat: -49.1, lon: 70 }, vessel: { id: 'b', name: 'BRAVO', flag: 'FRA', type: 'fishing' } }];
    },
  };
}

test('calcule une fenêtre de 30 jours finissant 4 jours avant', () => {
  assert.deepEqual(computeWindow(new Date('2026-12-14T06:00:00Z')), { start: '2026-11-10', end: '2026-12-10' });
});

test('vérifie que les zones existent côté API', async () => {
  await checkRegions(fakeClient(), config);
  const broken = { ...config, zones: [...config.zones, { key: 'x', name: 'X', regionId: 1, label: [0, 0] }] };
  await assert.rejects(checkRegions(fakeClient(), broken), /x \(1\)/);
});

test('collecte présence, densité, événements et identités pour chaque zone', async () => {
  const client = fakeClient();
  const raw = await collect(client, config, { start: '2026-11-10', end: '2026-12-10' }, () => {});
  const reports = client.calls.filter((c) => c.path === '/4wings/report');
  assert.equal(reports.length, 4);
  const kerguelen = reports.find((c) => c.method === 'GET' && c.query['group-by'] === 'VESSEL_ID');
  assert.equal(kerguelen.query['region-id'], 8387);
  assert.equal(kerguelen.query['date-range'], '2026-11-10,2026-12-10');
  assert.deepEqual(kerguelen.query.datasets, ['public-global-presence:latest']);
  const density = reports.find((c) => c.method === 'GET' && c.query['group-by'] === undefined);
  assert.equal(density.query['spatial-resolution'], 'LOW');
  const adelie = reports.find((c) => c.method === 'POST' && c.query['group-by'] === 'VESSEL_ID');
  // L'API refuse un GeoJSON en texte (422 « body malformed », première collecte du 15/12/2026) : géométrie en objet.
  assert.deepEqual(adelie.body.geojson, { type: 'Polygon', coordinates: [[[136, -60], [142, -60], [142, -67.5], [136, -67.5], [136, -60]]] });
  const eventCalls = client.calls.filter((c) => c.paginated);
  assert.equal(eventCalls.length, EVENT_DATASETS.length * 2);
  assert.deepEqual(eventCalls[0].body.region, { dataset: 'public-eez-areas', id: 8387 });
  assert.equal(eventCalls.at(-1).body.geometry.type, 'Polygon');
  const identity = client.calls.find((c) => c.path === '/vessels');
  assert.deepEqual(identity.query.ids, ['a', 'b']);
  assert.equal(raw.presenceRows.length, 2);
  assert.deepEqual(raw.density, [[69.75, -49.25, 6]]);
  assert.equal(raw.events.length, 2);
  assert.equal(raw.identities[0].owner, 'ARMADOR');
});

test('sameContent ignore uniquement la date de collecte', () => {
  const a = { meta: { generatedAt: '1', dataEnd: 'x' }, vessels: [] };
  assert.ok(sameContent(a, { meta: { generatedAt: '2', dataEnd: 'x' }, vessels: [] }));
  assert.ok(!sameContent(a, { meta: { generatedAt: '1', dataEnd: 'y' }, vessels: [] }));
  assert.ok(!sameContent(null, a));
});

test('main explique comment obtenir un jeton s’il manque', async () => {
  await assert.rejects(main({ env: {}, log: () => {} }), /GFW_TOKEN absente/);
});
