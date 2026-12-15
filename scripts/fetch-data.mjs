import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createClient } from './lib/gfw-client.mjs';
import { densityCells, flattenReportEntries, normalizeEvents, normalizeIdentity, normalizePresenceRow } from './lib/normalize.mjs';
import { assembleDataset } from './lib/assemble.mjs';
import { assertValid } from './lib/validate.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const OUTPUT = join(ROOT, 'site', 'data', 'latest.json');
const RECORD_DIR = join(ROOT, 'test', 'fixtures', 'recorded');
const PRESENCE_DATASET = 'public-global-presence:latest';
const IDENTITY_DATASET = 'public-global-vessel-identity:latest';
export const EVENT_DATASETS = [
  'public-global-fishing-events:latest',
  'public-global-encounters-events:latest',
  'public-global-loitering-events:latest',
  'public-global-port-visits-events:latest',
  'public-global-gaps-events:latest',
];

export function computeWindow(today = new Date()) {
  const end = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate() - 4));
  const start = new Date(end.getTime() - 30 * 86_400_000);
  const iso = (d) => d.toISOString().slice(0, 10);
  return { start: iso(start), end: iso(end) };
}

const zoneGeometry = (zone) => ({ type: 'Polygon', coordinates: zone.polygon });

function presenceReport(client, zone, regionDataset, window, extra) {
  const query = { datasets: [PRESENCE_DATASET], 'date-range': `${window.start},${window.end}`, format: 'JSON', ...extra };
  if (zone.regionId !== null) {
    return client.request('GET', '/4wings/report', { query: { ...query, 'region-id': zone.regionId, 'region-dataset': regionDataset } });
  }
  // Géométrie en objet, comme dans la documentation actuelle : en texte, l'API répond 422 « body malformed ».
  return client.request('POST', '/4wings/report', { query, body: { geojson: zoneGeometry(zone) } });
}

export async function checkRegions(client, config) {
  const list = await client.request('GET', `/datasets/${config.regionDataset}/context-layers`);
  const known = new Set((Array.isArray(list) ? list : list?.entries ?? []).map((r) => String(r.id)));
  const missing = config.zones.filter((z) => z.regionId !== null && !known.has(String(z.regionId)));
  if (missing.length > 0) {
    throw new Error(`Zones absentes de ${config.regionDataset} : ${missing.map((z) => `${z.key} (${z.regionId})`).join(', ')}`);
  }
}

export async function collect(client, config, window, log = console.log) {
  const presenceRows = [];
  const densityRows = [];
  const batches = [];
  for (const zone of config.zones) {
    log(`Présence : ${zone.name}`);
    const presence = await presenceReport(client, zone, config.regionDataset, window, {
      'temporal-resolution': 'DAILY', 'group-by': 'VESSEL_ID', 'spatial-aggregation': 'true',
    });
    for (const row of flattenReportEntries(presence)) {
      const normalized = normalizePresenceRow(row, zone.key);
      if (normalized) presenceRows.push(normalized);
    }
    log(`Densité : ${zone.name}`);
    const density = await presenceReport(client, zone, config.regionDataset, window, {
      'temporal-resolution': 'ENTIRE', 'spatial-aggregation': 'false', 'spatial-resolution': 'LOW',
    });
    densityRows.push(...flattenReportEntries(density));
    for (const dataset of EVENT_DATASETS) {
      log(`Événements ${dataset} : ${zone.name}`);
      const area = zone.regionId !== null
        ? { region: { dataset: config.regionDataset, id: zone.regionId } }
        : { geometry: zoneGeometry(zone) };
      const raw = await client.paginate('POST', '/events', { body: { datasets: [dataset], startDate: window.start, endDate: window.end, ...area } });
      batches.push(normalizeEvents(raw, zone.key));
    }
  }
  const events = batches.flatMap((b) => b.events);
  const stubs = batches.flatMap((b) => b.stubs);
  const ids = [...new Set([...presenceRows.map((r) => r.vesselId), ...stubs.map((s) => s.id)])];
  const identities = [];
  for (let i = 0; i < ids.length; i += 20) {
    log(`Identités ${i + 1}-${Math.min(i + 20, ids.length)} sur ${ids.length}`);
    const json = await client.request('GET', '/vessels', {
      query: { datasets: [IDENTITY_DATASET], ids: ids.slice(i, i + 20), 'registries-info-data': 'ALL' },
    });
    identities.push(...(json?.entries ?? []).map(normalizeIdentity));
  }
  return { presenceRows, density: densityCells(densityRows), events, stubs, identities };
}

async function readJson(path, fallback) {
  try {
    return JSON.parse(await readFile(path, 'utf8'));
  } catch (err) {
    if (err.code === 'ENOENT' && fallback !== undefined) return fallback;
    throw err;
  }
}

export function sameContent(a, b) {
  if (!a || !b) return false;
  const strip = (d) => JSON.stringify({ ...d, meta: { ...d.meta, generatedAt: null } });
  return strip(a) === strip(b);
}

function recorder() {
  let n = 0;
  return async (method, path, json) => {
    await mkdir(RECORD_DIR, { recursive: true });
    const slug = path.replace(/[^a-z0-9]+/gi, '-').replace(/^-|-$/g, '');
    await writeFile(join(RECORD_DIR, `${String(++n).padStart(3, '0')}-${method}-${slug}.json`), JSON.stringify(json, null, 2));
  };
}

export async function main({ env = process.env, now = new Date(), log = console.log } = {}) {
  if (!env.GFW_TOKEN) {
    throw new Error('Variable GFW_TOKEN absente : créez un jeton sur https://globalfishingwatch.org/our-apis/ et ajoutez-le aux secrets du dépôt.');
  }
  const config = await readJson(join(ROOT, 'config', 'zones.json'));
  const knownVessels = await readJson(join(ROOT, 'config', 'known-vessels.json'), []);
  const client = createClient({ token: env.GFW_TOKEN, log, record: env.GFW_RECORD === '1' ? recorder() : null });
  const window = computeWindow(now);
  log(`Fenêtre : ${window.start} → ${window.end}`);
  await checkRegions(client, config);
  const raw = await collect(client, config, window, log);
  const data = assertValid(assembleDataset({
    zones: config.zones, districts: config.districts, window, generatedAt: now.toISOString(), demo: false, knownVessels, ...raw,
  }));
  const previous = await readJson(OUTPUT, null);
  if (sameContent(previous, data)) {
    log('Aucun changement dans les données.');
    return { written: false, data };
  }
  await writeFile(OUTPUT, `${JSON.stringify(data)}\n`);
  log(`${data.vessels.length} navires et ${data.events.length} événements écrits dans site/data/latest.json`);
  return { written: true, data };
}

// Dans GitHub Actions, la ligne devient une annotation : l'erreur se lit alors par l'API publique, sans télécharger les journaux.
export function failureLine(err, env = process.env) {
  const text = `Échec de la collecte : ${err.message}`;
  if (env.GITHUB_ACTIONS !== 'true') return text;
  return `::error title=Collecte::${text.replaceAll('%', '%25').replaceAll('\r', '%0D').replaceAll('\n', '%0A')}`;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((err) => {
    console.error(failureLine(err));
    process.exitCode = 1;
  });
}
