import { readFile, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { assembleDataset } from './lib/assemble.mjs';
import { densityCells, normalizeEvents, normalizePresenceRow } from './lib/normalize.mjs';
import { assertValid } from './lib/validate.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const WINDOW = { start: '2026-11-10', end: '2026-12-10' };
const GENERATED_AT = '2026-12-14T06:00:00Z';

const SEA = {
  kerguelen: [71.2, -48.3], crozet: [52.9, -45.7], amsterdam: [77.0, -37.3], glorieuses: [47.9, -11.1],
  europa: [41.0, -22.9], tromelin: [55.2, -15.5], adelie: [139.6, -65.0],
};

const FLEET = [
  { id: 'demo-01', name: 'CAP FICTIF', flag: 'FRA', mmsi: '000000101', type: 'fishing', gear: 'set_longlines', zone: 'kerguelen', hours: 312, fishing: 6, owner: 'Armement fictif', auth: ['CCAMLR'] },
  { id: 'demo-02', name: 'AUSTRAL DÉMO', flag: 'FRA', mmsi: '000000102', type: 'fishing', gear: 'set_longlines', zone: 'crozet', hours: 190, fishing: 2, owner: 'Armement fictif', auth: ['CCAMLR'] },
  { id: 'demo-03', name: 'MARE DÉMO', flag: 'XXX', mmsi: '000000103', type: 'fishing', gear: 'trawlers', zone: 'kerguelen', hours: 41, fishing: 1, encounterWith: 'demo-04', gap: 18 },
  { id: 'demo-04', name: 'FRIGO EXEMPLE', flag: 'YYY', mmsi: '000000104', type: 'carrier', zone: 'kerguelen', hours: 22, loitering: 10 },
  { id: 'demo-05', name: 'PATROUILLEUR EXEMPLE', flag: 'FRA', mmsi: '000000105', type: 'other', zone: 'kerguelen', hours: 120 },
  { id: 'demo-06', name: 'RAVITAILLEUR DÉMO', flag: 'FRA', mmsi: '000000106', type: 'cargo', zone: 'amsterdam', hours: 30, port: 'Mouillage fictif' },
  { id: 'demo-07', name: 'OCEAN SAMPLE', flag: 'ZZZ', mmsi: '000000107', type: 'cargo', zone: 'amsterdam', hours: 14 },
  { id: 'demo-08', name: 'ATÚN PRUEBA', flag: 'ZZZ', mmsi: '000000108', type: 'fishing', gear: 'tuna_purse_seines', zone: 'glorieuses', hours: 55, fishing: 4 },
  { id: 'demo-09', name: 'SONDE FICTIVE', flag: 'XXX', mmsi: '000000109', type: 'research', zone: 'europa', hours: 26 },
  { id: 'demo-10', name: 'PASSAGE EXEMPLE', flag: 'YYY', mmsi: '000000110', type: 'tanker', zone: 'tromelin', hours: 4 },
  { id: 'demo-11', name: 'NORD SAMPLE', flag: 'XXX', mmsi: '000000111', type: 'fishing', gear: 'set_longlines', zone: 'crozet', hours: 33 },
  { id: 'demo-12', name: 'GLACE DÉMO', flag: 'FRA', mmsi: '000000112', type: 'other', zone: 'adelie', hours: 60 },
];

export const DEMO_KNOWN_VESSELS = [
  { name: 'PATROUILLEUR EXEMPLE', mmsi: '000000105', imo: null, category: 'etat', operator: 'un exploitant fictif', source: 'https://example.org/demo' },
  { name: 'GLACE DÉMO', mmsi: '000000112', imo: null, category: 'logistique', operator: 'un exploitant fictif', source: 'https://example.org/demo' },
];

function mulberry32(seed) {
  let s = seed;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function buildDemo(config) {
  const random = mulberry32(20261214);
  const between = (a, b) => a + (b - a) * random();
  const round = (x, d = 3) => Math.round(x * 10 ** d) / 10 ** d;
  const day = (offset) => new Date(Date.parse(`${WINDOW.start}T00:00:00Z`) + offset * 86_400_000).toISOString();
  const position = (zone) => ({ lon: String(round(SEA[zone][0] + between(-1.2, 1.2))), lat: String(round(SEA[zone][1] + between(-0.7, 0.7))) });
  const rawVessel = (v) => ({ id: v.id, name: v.name, flag: v.flag, ssvid: v.mmsi, type: v.type });
  let counter = 0;
  const rawEvent = (type, v, { hours = between(3, 14), fields = {} } = {}) => {
    const start = day(Math.floor(between(0, 28)) + between(0, 0.5));
    return { id: `demo-event-${++counter}`, type, start, end: new Date(Date.parse(start) + hours * 3_600_000).toISOString(), position: position(v.zone), vessel: rawVessel(v), ...fields };
  };

  const presenceRows = [];
  const rawByZone = new Map();
  const push = (zone, raw) => {
    if (!rawByZone.has(zone)) rawByZone.set(zone, []);
    rawByZone.get(zone).push(raw);
  };
  for (const v of FLEET) {
    const days = Math.max(1, Math.ceil(v.hours / 16));
    const first = Math.floor(between(0, 30 - days));
    for (let d = 0; d < days; d++) {
      presenceRows.push(normalizePresenceRow({
        vesselId: v.id, shipName: v.name, flag: v.flag, mmsi: v.mmsi, vesselType: v.type.toUpperCase(),
        geartype: v.gear ? v.gear.toUpperCase() : null, date: day(first + d).slice(0, 10), hours: v.hours / days,
      }, v.zone));
    }
    for (let i = 0; i < (v.fishing ?? 0); i++) push(v.zone, rawEvent('fishing', v));
    if (v.gap) push(v.zone, rawEvent('gap', v, { hours: v.gap, fields: { gap: { durationHours: v.gap } } }));
    if (v.port) push(v.zone, rawEvent('port_visit', v, { hours: 20, fields: { port_visit: { startAnchorage: { name: v.port } } } }));
    if (v.loitering) push(v.zone, rawEvent('loitering', v, { hours: v.loitering }));
    if (v.encounterWith) {
      const other = FLEET.find((o) => o.id === v.encounterWith);
      push(v.zone, rawEvent('encounter', v, { hours: 4, fields: { encounter: { vessel: rawVessel(other) } } }));
    }
  }
  const batches = [...rawByZone.entries()].map(([zone, raws]) => normalizeEvents(raws, zone));
  const identities = FLEET.filter((v) => v.owner || v.auth).map((v) => ({
    ids: [v.id], name: null, flag: null, imo: null, callsign: null, selfReportedShiptype: null,
    vesselType: null, gearType: null, owner: v.owner ?? null, authorizations: v.auth ?? [],
  }));
  const densityRows = [];
  for (const [lon, lat] of Object.values(SEA)) {
    for (let i = 0; i < 14; i++) densityRows.push({ lon: lon + between(-1.5, 1.5), lat: lat + between(-1, 1), hours: between(5, 400) });
  }
  return assembleDataset({
    zones: config.zones, districts: config.districts, window: WINDOW, generatedAt: GENERATED_AT, demo: true,
    presenceRows, events: batches.flatMap((b) => b.events), stubs: batches.flatMap((b) => b.stubs),
    identities, density: densityCells(densityRows), knownVessels: DEMO_KNOWN_VESSELS,
  });
}

async function main() {
  const config = JSON.parse(await readFile(join(ROOT, 'config', 'zones.json'), 'utf8'));
  const data = assertValid(buildDemo(config));
  await writeFile(join(ROOT, 'site', 'data', 'demo.json'), `${JSON.stringify(data)}\n`);
  console.log(`Démo : ${data.vessels.length} navires, ${data.events.length} événements`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((err) => {
    console.error(err.message);
    process.exitCode = 1;
  });
}
