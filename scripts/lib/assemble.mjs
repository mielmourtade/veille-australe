import { classify } from './classify.mjs';
import { preciseType } from './normalize.mjs';

const GFW_VESSEL_URL = 'https://globalfishingwatch.org/map/fishing-activity/default-public/vessel/';
const IDENTITY_FIELDS = ['name', 'flag', 'mmsi', 'imo', 'callsign', 'vesselType', 'gearType'];

function emptyVessel(id) {
  return {
    id, name: null, flag: null, mmsi: null, imo: null, callsign: null, vesselType: null, gearType: null,
    selfReportedShiptype: null, owner: null, authorizations: null, zones: new Set(), presenceHours: 0, days: new Set(),
  };
}

function fill(target, source, fields) {
  for (const field of fields) if (target[field] == null && source?.[field] != null) target[field] = source[field];
}

const cleanFlag = (flag) => (typeof flag === 'string' && /^[A-Za-z]{3}$/.test(flag) ? flag.toUpperCase() : null);
const round1 = (x) => Math.round(x * 10) / 10;

export function assembleDataset({
  zones, districts, window, generatedAt, demo = false,
  presenceRows = [], events = [], stubs = [], identities = [], density = [], knownVessels = [],
}) {
  const vessels = new Map();
  const get = (id) => {
    if (!vessels.has(id)) vessels.set(id, emptyVessel(id));
    return vessels.get(id);
  };

  for (const row of presenceRows) {
    const v = get(row.vesselId);
    fill(v, row, IDENTITY_FIELDS);
    v.zones.add(row.zone);
    v.presenceHours += row.hours;
    if (row.date) v.days.add(row.date.slice(0, 10));
  }

  const seen = new Set();
  const uniqueEvents = events.filter((e) => (seen.has(e.id) ? false : seen.add(e.id)));
  for (const stub of stubs) fill(get(stub.id), stub, IDENTITY_FIELDS);
  for (const e of uniqueEvents) {
    const v = get(e.vesselId);
    v.zones.add(e.zone);
    if (e.start) v.days.add(e.start.slice(0, 10));
  }

  const identityById = new Map();
  for (const identity of identities) for (const id of identity.ids) identityById.set(id, identity);
  for (const v of vessels.values()) {
    const identity = identityById.get(v.id);
    if (!identity) continue;
    fill(v, identity, IDENTITY_FIELDS);
    v.selfReportedShiptype = identity.selfReportedShiptype;
    v.owner = identity.owner;
    v.authorizations = identity.authorizations;
  }

  const zoneNames = Object.fromEntries(zones.map((z) => [z.key, z.name]));
  const approximateZones = zones.filter((z) => z.regionId === null).map((z) => z.key);
  const outVessels = [...vessels.values()].map((v) => {
    const days = [...v.days].sort();
    const record = {
      id: v.id, name: v.name, flag: cleanFlag(v.flag), mmsi: v.mmsi, imo: v.imo, callsign: v.callsign,
      vesselType: preciseType(v.vesselType, v.gearType), gearType: v.gearType, owner: v.owner, authorizations: v.authorizations,
      zones: [...v.zones].sort(), presenceHours: round1(v.presenceHours),
      firstSeen: days[0] ?? null, lastSeen: days[days.length - 1] ?? null,
      gfwUrl: GFW_VESSEL_URL + encodeURIComponent(v.id),
    };
    const verdict = classify({ ...record, selfReportedShiptype: v.selfReportedShiptype }, uniqueEvents, { knownVessels, zoneNames, approximateZones });
    return { ...record, ...verdict };
  });
  outVessels.sort((a, b) => String(b.lastSeen).localeCompare(String(a.lastSeen)) || String(a.name).localeCompare(String(b.name)));

  const outEvents = uniqueEvents
    .map(({ id, vesselId, type, start, end, lat, lon, zone, durationHours, otherVesselId, otherVesselName, anchorage }) => (
      { id, vesselId, type, start, end, lat, lon, zone, durationHours, otherVesselId, otherVesselName, anchorage }))
    .sort((a, b) => String(a.start).localeCompare(String(b.start)));

  return {
    meta: {
      generatedAt, dataStart: window.start, dataEnd: window.end, demo, source: 'Global Fishing Watch',
      zones: zones.map(({ key, name, district, label, note, regionId }) => ({ key, name, district, label, note, approximate: regionId === null })),
      districts,
    },
    vessels: outVessels,
    events: outEvents,
    density,
  };
}
