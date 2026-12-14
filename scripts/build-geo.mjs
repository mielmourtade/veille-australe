import { readFile, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const LAND_URL = 'https://raw.githubusercontent.com/nvkelso/natural-earth-vector/v5.1.2/geojson/ne_50m_land.geojson';
const eezUrl = (ids) => `https://geo.vliz.be/geoserver/MarineRegions/wfs?service=WFS&version=1.0.0&request=GetFeature&typeName=MarineRegions:eez&cql_filter=${encodeURIComponent(`mrgid IN (${ids.join(',')})`)}&outputFormat=application/json`;

function segmentDistance2(p, a, b) {
  let [x, y] = a;
  let dx = b[0] - x;
  let dy = b[1] - y;
  if (dx !== 0 || dy !== 0) {
    const t = ((p[0] - x) * dx + (p[1] - y) * dy) / (dx * dx + dy * dy);
    if (t > 1) [x, y] = b;
    else if (t > 0) { x += dx * t; y += dy * t; }
  }
  dx = p[0] - x;
  dy = p[1] - y;
  return dx * dx + dy * dy;
}

export function simplifyLine(points, tolerance) {
  if (points.length <= 2) return points.slice();
  const keep = new Uint8Array(points.length);
  keep[0] = 1;
  keep[points.length - 1] = 1;
  const tol2 = tolerance * tolerance;
  const stack = [[0, points.length - 1]];
  while (stack.length > 0) {
    const [first, last] = stack.pop();
    let maxDist = 0;
    let index = -1;
    for (let i = first + 1; i < last; i++) {
      const d = segmentDistance2(points[i], points[first], points[last]);
      if (d > maxDist) { maxDist = d; index = i; }
    }
    if (index !== -1 && maxDist > tol2) {
      keep[index] = 1;
      stack.push([first, index], [index, last]);
    }
  }
  return points.filter((_, i) => keep[i]);
}

export function simplifyGeometry(geometry, tolerance, decimals = 3) {
  const f = 10 ** decimals;
  const ring = (coords) => {
    const pts = simplifyLine(coords, tolerance).map(([x, y]) => [Math.round(x * f) / f, Math.round(y * f) / f]);
    const out = pts.filter((p, i) => i === 0 || p[0] !== pts[i - 1][0] || p[1] !== pts[i - 1][1]);
    if (out.length > 0 && (out[0][0] !== out[out.length - 1][0] || out[0][1] !== out[out.length - 1][1])) out.push([...out[0]]);
    return out.length >= 4 ? out : null;
  };
  const polygon = (rings) => {
    const out = rings.map(ring);
    return out[0] ? out.filter(Boolean) : null;
  };
  if (geometry?.type === 'Polygon') {
    const p = polygon(geometry.coordinates);
    return p ? { type: 'Polygon', coordinates: p } : null;
  }
  if (geometry?.type === 'MultiPolygon') {
    const ps = geometry.coordinates.map(polygon).filter(Boolean);
    return ps.length > 0 ? { type: 'MultiPolygon', coordinates: ps } : null;
  }
  return null;
}

async function download(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Téléchargement impossible (${res.status}) : ${url}`);
  return res.json();
}

const zoneProps = (z) => ({ key: z.key, name: z.name, district: z.district, approximate: z.regionId === null });

export async function main() {
  const config = JSON.parse(await readFile(join(ROOT, 'config', 'zones.json'), 'utf8'));
  const byId = new Map(config.zones.filter((z) => z.regionId !== null).map((z) => [z.regionId, z]));
  const eez = await download(eezUrl([...byId.keys()]));
  const features = [];
  for (const feature of eez.features ?? []) {
    const zone = byId.get(Number(feature.properties?.mrgid));
    const geometry = zone ? simplifyGeometry(feature.geometry, 0.01) : null;
    if (geometry) features.push({ type: 'Feature', properties: zoneProps(zone), geometry });
  }
  for (const zone of config.zones.filter((z) => z.polygon)) {
    features.push({ type: 'Feature', properties: zoneProps(zone), geometry: { type: 'Polygon', coordinates: zone.polygon } });
  }
  const missing = config.zones.filter((z) => !features.some((f) => f.properties.key === z.key));
  if (missing.length > 0) throw new Error(`Contours manquants : ${missing.map((z) => z.key).join(', ')}`);
  const land = await download(LAND_URL);
  const landFeatures = (land.features ?? [])
    .map((f) => simplifyGeometry(f.geometry, 0.02))
    .filter(Boolean)
    .map((geometry) => ({ type: 'Feature', properties: {}, geometry }));
  await writeFile(join(ROOT, 'site', 'data', 'zones.geojson'), `${JSON.stringify({ type: 'FeatureCollection', features })}\n`);
  await writeFile(join(ROOT, 'site', 'data', 'land.geojson'), `${JSON.stringify({ type: 'FeatureCollection', features: landFeatures })}\n`);
  console.log(`${features.length} zones et ${landFeatures.length} terres écrites dans site/data/`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((err) => {
    console.error(err.message);
    process.exitCode = 1;
  });
}
