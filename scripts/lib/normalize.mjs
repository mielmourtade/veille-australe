const lower = (v) => (typeof v === 'string' && v ? v.toLowerCase() : null);
const str = (v) => (v === null || v === undefined || v === '' ? null : String(v));
const num = (v) => {
  const n = typeof v === 'number' ? v : Number.parseFloat(v);
  return Number.isFinite(n) ? n : null;
};

const VAGUE_TYPES = new Set(['other_non_fishing', 'other']);
const PRECISE_TYPES = new Set(['cargo', 'tanker', 'cargo_or_tanker', 'passenger', 'bunker', 'carrier', 'support', 'research', 'seismic_vessel']);

// Global Fishing Watch range les pétroliers parmi les « autres navires » et ne donne leur vrai type que dans la catégorie détaillée.
export function preciseType(vesselType, gearType) {
  return VAGUE_TYPES.has(vesselType) && PRECISE_TYPES.has(gearType) ? gearType : vesselType;
}

export function flattenReportEntries(json) {
  const rows = [];
  for (const entry of json?.entries ?? []) {
    if (!entry || typeof entry !== 'object') continue;
    const nested = Object.values(entry).filter(Array.isArray);
    if (nested.length > 0 && !('hours' in entry)) nested.forEach((list) => rows.push(...list));
    else rows.push(entry);
  }
  return rows;
}

export function normalizePresenceRow(row, zone) {
  const vesselId = str(row?.vesselId ?? row?.vessel_id);
  if (!vesselId) return null;
  return {
    vesselId,
    zone,
    date: str(row.date),
    hours: num(row.hours) ?? 0,
    name: str(row.shipName ?? row.shipname),
    flag: str(row.flag),
    mmsi: str(row.mmsi),
    imo: str(row.imo),
    callsign: str(row.callsign),
    vesselType: lower(row.vesselType ?? row.vessel_type),
    gearType: lower(row.geartype ?? row.gearType),
  };
}

export function densityCells(rows, cellSize = 0.5) {
  const points = rows
    .map((r) => [num(r?.lon), num(r?.lat), num(r?.hours)])
    .filter(([lon, lat, hours]) => lon !== null && lat !== null && hours !== null);
  const scale = points.some(([lon, lat]) => Math.abs(lat) > 90 || Math.abs(lon) > 180) ? 0.1 : 1;
  const cells = new Map();
  for (const [lon, lat, hours] of points) {
    const cx = Math.floor((lon * scale) / cellSize) * cellSize + cellSize / 2;
    const cy = Math.floor((lat * scale) / cellSize) * cellSize + cellSize / 2;
    const key = `${cx}|${cy}`;
    if (!cells.has(key)) cells.set(key, [cx, cy, 0]);
    cells.get(key)[2] += hours;
  }
  return [...cells.values()]
    .map(([x, y, h]) => [x, y, Math.round(h * 10) / 10])
    .sort((a, b) => a[0] - b[0] || a[1] - b[1]);
}

const TYPE_MAP = { fishing: 'fishing', encounter: 'encounter', loitering: 'loitering', gap: 'gap', gap_start: 'gap', port_visit: 'port_visit', port: 'port_visit' };

function hoursBetween(start, end) {
  const s = Date.parse(start);
  const e = Date.parse(end);
  return Number.isFinite(s) && Number.isFinite(e) && e >= s ? Math.round(((e - s) / 3_600_000) * 10) / 10 : null;
}

function vesselStub(v) {
  if (!v?.id) return null;
  return { id: String(v.id), name: str(v.name), flag: str(v.flag), mmsi: str(v.ssvid), vesselType: lower(v.type) };
}

export function normalizeEvents(rawEvents, zone) {
  const events = [];
  const stubs = [];
  for (const raw of rawEvents ?? []) {
    const type = TYPE_MAP[lower(raw?.type)];
    const lat = num(raw?.position?.lat);
    const lon = num(raw?.position?.lon);
    const main = vesselStub(raw?.vessel);
    if (!type || !raw.id || !main || lat === null || lon === null) continue;
    if (Math.abs(lat) > 90 || Math.abs(lon) > 180) continue;
    // Un événement sans date lisible ferait rejeter tout le fichier : on l'écarte seul.
    if (str(raw.start) === null || Number.isNaN(Date.parse(str(raw.start)))) continue;
    const gapHours = num(raw.gap?.durationHours);
    const base = {
      type,
      start: str(raw.start),
      end: str(raw.end),
      lat,
      lon,
      zone,
      durationHours: type === 'gap' && gapHours !== null && gapHours >= 0 ? gapHours : hoursBetween(raw.start, raw.end),
      anchorage: str(raw.port_visit?.startAnchorage?.name ?? raw.port_visit?.intermediateAnchorage?.name ?? raw.port_visit?.endAnchorage?.name),
    };
    const other = type === 'encounter' ? vesselStub(raw.encounter?.vessel) : null;
    stubs.push(main);
    events.push({ id: String(raw.id), vesselId: main.id, ...base, otherVesselId: other?.id ?? null, otherVesselName: other?.name ?? null, otherVesselType: other?.vesselType ?? null });
    if (other) {
      stubs.push(other);
      events.push({ id: `${raw.id}~2`, vesselId: other.id, ...base, otherVesselId: main.id, otherVesselName: main.name, otherVesselType: main.vesselType });
    }
  }
  return { events, stubs };
}

const latestBy = (list, field) => [...(list ?? [])].sort((a, b) => String(b?.[field] ?? '').localeCompare(String(a?.[field] ?? '')))[0] ?? null;
const latestName = (list) => lower([...(list ?? [])].sort((a, b) => Number(b?.yearTo ?? 0) - Number(a?.yearTo ?? 0))[0]?.name);

export function normalizeIdentity(entry) {
  const selfList = Array.isArray(entry?.selfReportedInfo) ? entry.selfReportedInfo : entry?.selfReportedInfo ? [entry.selfReportedInfo] : [];
  const self = latestBy(selfList, 'transmissionDateTo');
  const registry = (entry?.registryInfo ?? []).find((r) => r?.latestVesselInfo) ?? entry?.registryInfo?.[0] ?? null;
  const combined = entry?.combinedSourcesInfo?.[0] ?? null;
  const owner = latestBy(entry?.registryOwners, 'dateTo');
  return {
    ids: selfList.map((s) => str(s?.id)).filter(Boolean),
    name: str(registry?.shipname ?? self?.shipname),
    flag: str(registry?.flag ?? self?.flag),
    imo: str(registry?.imo ?? self?.imo),
    callsign: str(registry?.callsign ?? self?.callsign),
    selfReportedShiptype: str(self?.shiptype),
    vesselType: latestName(combined?.shiptypes),
    gearType: latestName(combined?.geartypes),
    owner: str(owner?.name),
    // Champ absent = information indisponible (null), à ne pas confondre avec « aucune autorisation » ([]).
    authorizations: Array.isArray(entry?.registryPublicAuthorizations)
      ? [...new Set(entry.registryPublicAuthorizations.map((a) => str(a?.sourceCode)).filter(Boolean))].sort()
      : null,
  };
}
