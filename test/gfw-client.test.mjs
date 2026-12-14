import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createClient, GfwError } from '../scripts/lib/gfw-client.mjs';

const reply = (status, body) => ({ ok: status >= 200 && status < 300, status, json: async () => body, text: async () => JSON.stringify(body) });

function fakeFetch(responses) {
  const calls = [];
  const fetchImpl = async (url, init) => {
    calls.push({ url: String(url), init });
    const next = responses.shift();
    if (next instanceof Error) throw next;
    return next;
  };
  return { calls, fetchImpl };
}

const sleeps = [];
const options = (fetchImpl, extra = {}) => ({ token: 'jeton', fetchImpl, sleep: async (ms) => { sleeps.push(ms); }, baseDelayMs: 10, retries: 2, ...extra });

test('refuse de démarrer sans jeton', () => {
  assert.throws(() => createClient({ token: '' }), /GFW_TOKEN/);
});

test('encode les tableaux avec des index et envoie le jeton', async () => {
  const { calls, fetchImpl } = fakeFetch([reply(200, { ok: 1 })]);
  const client = createClient(options(fetchImpl));
  assert.deepEqual(await client.request('GET', '/vessels', { query: { datasets: ['d1'], ids: ['a', 'b'], 'registries-info-data': 'ALL' } }), { ok: 1 });
  const url = new URL(calls[0].url);
  assert.equal(url.origin + url.pathname, 'https://gateway.api.globalfishingwatch.org/v3/vessels');
  assert.match(calls[0].url, /datasets\[0\]=d1/);
  assert.equal(url.searchParams.get('ids[1]'), 'b');
  assert.equal(url.searchParams.get('registries-info-data'), 'ALL');
  assert.equal(calls[0].init.headers.Authorization, 'Bearer jeton');
});

test('envoie un corps JSON en POST', async () => {
  const { calls, fetchImpl } = fakeFetch([reply(200, {})]);
  await createClient(options(fetchImpl)).request('POST', '/events', { body: { datasets: ['x'] } });
  assert.equal(calls[0].init.method, 'POST');
  assert.equal(calls[0].init.headers['Content-Type'], 'application/json');
  assert.equal(calls[0].init.body, '{"datasets":["x"]}');
});

test('réessaie après un 429 puis réussit', async () => {
  sleeps.length = 0;
  const { calls, fetchImpl } = fakeFetch([reply(429, {}), reply(503, {}), reply(200, { done: true })]);
  assert.deepEqual(await createClient(options(fetchImpl)).request('GET', '/x'), { done: true });
  assert.equal(calls.length, 3);
  assert.deepEqual(sleeps, [10, 20]);
});

test('réessaie après une erreur réseau', async () => {
  const { fetchImpl } = fakeFetch([new Error('ECONNRESET'), reply(200, { ok: true })]);
  assert.deepEqual(await createClient(options(fetchImpl)).request('GET', '/x'), { ok: true });
});

test('abandonne après le dernier réessai', async () => {
  const { calls, fetchImpl } = fakeFetch([reply(503, {}), reply(503, {}), reply(503, { m: 'down' })]);
  await assert.rejects(createClient(options(fetchImpl)).request('GET', '/x'), (err) => err instanceof GfwError && err.status === 503);
  assert.equal(calls.length, 3);
});

test('s’arrête net sur un refus d’accès', async () => {
  const { calls, fetchImpl } = fakeFetch([reply(401, {})]);
  await assert.rejects(createClient(options(fetchImpl)).request('GET', '/x'), /GFW_TOKEN/);
  assert.equal(calls.length, 1);
});

test('suit la pagination jusqu’au total', async () => {
  const { calls, fetchImpl } = fakeFetch([
    reply(200, { entries: [1, 2], nextOffset: 2, total: 3 }),
    reply(200, { entries: [3], nextOffset: null, total: 3 }),
  ]);
  const all = await createClient(options(fetchImpl)).paginate('POST', '/events', { body: { a: 1 }, limit: 2 });
  assert.deepEqual(all, [1, 2, 3]);
  assert.equal(new URL(calls[1].url).searchParams.get('offset'), '2');
  assert.equal(new URL(calls[1].url).searchParams.get('limit'), '2');
});

test('appelle le crochet d’enregistrement', async () => {
  const recorded = [];
  const { fetchImpl } = fakeFetch([reply(200, { v: 1 })]);
  await createClient(options(fetchImpl, { record: async (...args) => recorded.push(args) })).request('GET', '/x');
  assert.deepEqual(recorded, [['GET', '/x', { v: 1 }]]);
});
