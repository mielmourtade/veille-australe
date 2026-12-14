import { CATEGORIES, EVENT_TYPES } from './categories.js';
import { fmtDate } from './format.js';

const OCEAN = '#06182a';
const EMPTY = { type: 'FeatureCollection', features: [] };

const line = (coordinates) => ({ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates } });
function graticule(step = 10) {
  const features = [];
  for (let lon = -180; lon <= 180; lon += step) features.push(line(Array.from({ length: 33 }, (_, i) => [lon, -80 + i * 5])));
  for (let lat = -80; lat <= 80; lat += step) features.push(line(Array.from({ length: 73 }, (_, i) => [-180 + i * 5, lat])));
  return { type: 'FeatureCollection', features };
}

function makeIcon(category, ratio = 2, size = 16) {
  const px = size * ratio;
  const canvas = document.createElement('canvas');
  canvas.width = px;
  canvas.height = px;
  const ctx = canvas.getContext('2d');
  ctx.scale(ratio, ratio);
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  const path = new Path2D(category.shape.d);
  if (category.shape.mode === 'fill') {
    ctx.fillStyle = category.color;
    ctx.fill(path);
    ctx.strokeStyle = OCEAN;
    ctx.lineWidth = 1;
    ctx.stroke(path);
  } else {
    ctx.strokeStyle = OCEAN;
    ctx.lineWidth = 4;
    ctx.stroke(path);
    ctx.strokeStyle = category.color;
    ctx.lineWidth = 2.2;
    ctx.stroke(path);
  }
  return ctx.getImageData(0, 0, px, px);
}

const emptyBounds = () => [Infinity, Infinity, -Infinity, -Infinity];
function extendBounds(b, coords) {
  if (typeof coords[0] === 'number') {
    b[0] = Math.min(b[0], coords[0]); b[1] = Math.min(b[1], coords[1]);
    b[2] = Math.max(b[2], coords[0]); b[3] = Math.max(b[3], coords[1]);
  } else {
    for (const c of coords) extendBounds(b, c);
  }
  return b;
}

function buildStyle(zonesGeo, landGeo) {
  return {
    version: 8,
    projection: { type: 'globe' },
    sources: {
      land: { type: 'geojson', data: landGeo },
      zones: { type: 'geojson', data: zonesGeo },
      graticule: { type: 'geojson', data: graticule() },
      density: { type: 'geojson', data: EMPTY },
      events: { type: 'geojson', data: EMPTY },
    },
    layers: [
      { id: 'background', type: 'background', paint: { 'background-color': OCEAN } },
      { id: 'graticule', type: 'line', source: 'graticule', paint: { 'line-color': '#123a5c', 'line-width': 0.5 } },
      { id: 'density', type: 'circle', source: 'density', paint: {
        'circle-color': '#1D9E75', 'circle-opacity': 0.22, 'circle-blur': 0.6,
        'circle-radius': ['interpolate', ['linear'], ['zoom'], 2, ['interpolate', ['linear'], ['get', 'hours'], 0, 2, 400, 8], 6, ['interpolate', ['linear'], ['get', 'hours'], 0, 8, 400, 30]],
      } },
      { id: 'land', type: 'fill', source: 'land', paint: { 'fill-color': '#26313d' } },
      { id: 'zones-fill', type: 'fill', source: 'zones', paint: { 'fill-color': '#378ADD', 'fill-opacity': 0.07 } },
      { id: 'zones-line', type: 'line', source: 'zones', paint: { 'line-color': '#85B7EB', 'line-width': 1, 'line-dasharray': [3, 2] } },
      { id: 'events-alert', type: 'circle', source: 'events', filter: ['==', ['get', 'alert'], true], paint: {
        'circle-radius': 9, 'circle-color': 'rgba(0,0,0,0)', 'circle-stroke-color': '#E24B4A', 'circle-stroke-width': 1.5,
      } },
      { id: 'events', type: 'symbol', source: 'events', layout: {
        'icon-image': ['concat', 'shape-', ['get', 'category']], 'icon-allow-overlap': true, 'icon-ignore-placement': true,
      } },
      { id: 'selected', type: 'circle', source: 'events', filter: ['==', ['get', 'vesselId'], ''], paint: {
        'circle-radius': 13, 'circle-color': 'rgba(0,0,0,0)', 'circle-stroke-color': '#FFFFFF', 'circle-stroke-width': 1.5,
      } },
      { id: 'events-hit', type: 'circle', source: 'events', paint: { 'circle-radius': 14, 'circle-color': '#000000', 'circle-opacity': 0.01 } },
    ],
  };
}

function zoneLabel(zone) {
  const el = document.createElement('div');
  el.className = 'zone-label';
  el.textContent = zone.name;
  return el;
}

export function createMap(container, { zonesGeo, landGeo, zones, onSelect, padding }) {
  return new Promise((resolve, reject) => {
    let map;
    try {
      map = new maplibregl.Map({
        container, style: buildStyle(zonesGeo, landGeo), center: [62, -38], zoom: 2, minZoom: 1, maxZoom: 9,
        attributionControl: false, renderWorldCopies: false,
      });
    } catch (err) {
      reject(err);
      return;
    }
    map.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'top-right');
    map.addControl(new maplibregl.AttributionControl({
      compact: true,
      customAttribution: 'Global Fishing Watch · Marine Regions (CC BY 4.0) · Natural Earth',
    }), 'bottom-right');

    const fit = (b, maxZoom) => {
      if (!Number.isFinite(b[0])) return;
      if (b[0] === b[2] && b[1] === b[3]) map.flyTo({ center: [b[0], b[1]], zoom: 6, padding: padding() });
      else map.fitBounds([[b[0], b[1]], [b[2], b[3]]], { padding: padding(), maxZoom, duration: 900 });
    };

    map.once('load', () => {
      for (const c of CATEGORIES) map.addImage(`shape-${c.key}`, makeIcon(c), { pixelRatio: 2 });
      for (const z of zones) new maplibregl.Marker({ element: zoneLabel(z), anchor: 'left', offset: [-3, 0] }).setLngLat(z.label).addTo(map);

      const popup = new maplibregl.Popup({ closeButton: false, closeOnClick: false, offset: 12, className: 'map-popup' });
      map.on('mousemove', 'events-hit', (e) => {
        const f = e.features?.[0];
        if (!f) return;
        map.getCanvas().style.cursor = 'pointer';
        const box = document.createElement('div');
        const title = document.createElement('strong');
        title.textContent = f.properties.name;
        const sub = document.createElement('div');
        sub.textContent = `${EVENT_TYPES[f.properties.type] ?? f.properties.type} · ${fmtDate(f.properties.start)}`;
        box.append(title, sub);
        popup.setLngLat(f.geometry.coordinates).setDOMContent(box).addTo(map);
      });
      map.on('mouseleave', 'events-hit', () => {
        map.getCanvas().style.cursor = '';
        popup.remove();
      });
      map.on('click', 'events-hit', (e) => {
        const f = e.features?.[0];
        if (f) onSelect(f.properties.vesselId);
      });

      resolve({
        setEvents(events, vesselsById) {
          map.getSource('events').setData({
            type: 'FeatureCollection',
            features: events.map((e) => {
              const v = vesselsById.get(e.vesselId);
              return {
                type: 'Feature',
                geometry: { type: 'Point', coordinates: [e.lon, e.lat] },
                properties: { id: e.id, vesselId: e.vesselId, type: e.type, start: e.start, name: v?.name ?? 'Nom inconnu', category: v?.category ?? 'indetermine', alert: (v?.alerts.length ?? 0) > 0 },
              };
            }),
          });
        },
        setDensity(cells) {
          map.getSource('density').setData({
            type: 'FeatureCollection',
            features: cells.map(([lon, lat, hours]) => ({ type: 'Feature', geometry: { type: 'Point', coordinates: [lon, lat] }, properties: { hours } })),
          });
        },
        highlight(vesselId) {
          const id = vesselId ?? '';
          map.setFilter('selected', ['==', ['get', 'vesselId'], id]);
          map.setPaintProperty('events', 'icon-opacity', id ? ['case', ['==', ['get', 'vesselId'], id], 1, 0.25] : 1);
          map.setPaintProperty('events-alert', 'circle-stroke-opacity', id ? ['case', ['==', ['get', 'vesselId'], id], 1, 0.25] : 1);
        },
        fitEvents(events, zoneKeys = []) {
          const b = emptyBounds();
          if (events.length > 0) events.forEach((e) => extendBounds(b, [e.lon, e.lat]));
          else zonesGeo.features.filter((f) => zoneKeys.includes(f.properties.key)).forEach((f) => extendBounds(b, f.geometry.coordinates));
          fit(b, 6);
        },
        fitDistrict(districtKey) {
          const b = emptyBounds();
          zonesGeo.features
            .filter((f) => (districtKey ? f.properties.district === districtKey : f.properties.district !== 'adelie'))
            .forEach((f) => extendBounds(b, f.geometry.coordinates));
          fit(b, 7);
        },
      });
    });
  });
}
