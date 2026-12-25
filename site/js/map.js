import { CATEGORIES, EVENT_TYPES } from './categories.js';
import { fmtDate } from './format.js';
import { freeBoxes, latestEvents } from './model.js';
import { SHIPS } from './sprites.js';
import { shipCanvas } from './dom.js';

// La carte est calculée à la moitié de la définition de l'écran puis agrandie sans lissage, ce qui lui donne ses pixels.
const PIXEL_RATIO = 0.5;
const token = (name) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();
const EMPTY = { type: 'FeatureCollection', features: [] };
const NOTHING = ['==', ['get', 'vesselId'], ''];
const RANK = new Map(CATEGORIES.map((c, i) => [c.key, i]));

const line = (coordinates) => ({ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates } });
function graticule(step = 10) {
  const features = [];
  for (let lon = -180; lon <= 180; lon += step) features.push(line(Array.from({ length: 33 }, (_, i) => [lon, -80 + i * 5])));
  for (let lat = -80; lat <= 80; lat += step) features.push(line(Array.from({ length: 73 }, (_, i) => [-180 + i * 5, lat])));
  return { type: 'FeatureCollection', features };
}

const isIce = (feature) => feature.geometry.coordinates.flat(feature.geometry.type === 'Polygon' ? 1 : 2).every(([, lat]) => lat < -59);
const withIce = (geo) => ({ ...geo, features: geo.features.map((f) => ({ ...f, properties: { ...f.properties, ice: isIce(f) } })) });

const HALF_CELL = 0.25;
const cellSquare = ([lon, lat, hours]) => ({
  type: 'Feature',
  properties: { hours },
  geometry: { type: 'Polygon', coordinates: [[[lon - HALF_CELL, lat - HALF_CELL], [lon + HALF_CELL, lat - HALF_CELL], [lon + HALF_CELL, lat + HALF_CELL], [lon - HALF_CELL, lat + HALF_CELL], [lon - HALF_CELL, lat - HALF_CELL]]] },
});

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
  const [sea, water, foam, ink, sand] = ['--open-sea', '--light-water', '--foam', '--ink', '--sand'].map(token);
  const ship = { 'icon-image': ['concat', 'ship-', ['get', 'category'], ['case', ['get', 'alert'], '-flagged', '']] };
  return {
    version: 8,
    projection: { type: 'globe' },
    sources: {
      land: { type: 'geojson', data: withIce(landGeo) },
      zones: { type: 'geojson', data: zonesGeo },
      graticule: { type: 'geojson', data: graticule() },
      density: { type: 'geojson', data: EMPTY },
      events: { type: 'geojson', data: EMPTY },
    },
    layers: [
      { id: 'background', type: 'background', paint: { 'background-color': sea } },
      { id: 'graticule', type: 'line', source: 'graticule', paint: { 'line-color': water, 'line-opacity': 0.16, 'line-width': 2 } },
      { id: 'zones-fill', type: 'fill', source: 'zones', paint: { 'fill-color': water, 'fill-opacity': 0.18, 'fill-antialias': false } },
      { id: 'density', type: 'fill', source: 'density', paint: { 'fill-color': water, 'fill-antialias': false, 'fill-opacity': ['step', ['get', 'hours'], 0.14, 25, 0.28, 100, 0.45, 300, 0.65] } },
      { id: 'land', type: 'fill', source: 'land', paint: { 'fill-color': ['case', ['get', 'ice'], foam, sand], 'fill-antialias': false } },
      { id: 'zones-line', type: 'line', source: 'zones', paint: { 'line-color': foam, 'line-width': 2, 'line-dasharray': [3, 2] } },
      { id: 'events', type: 'circle', source: 'events', filter: ['!', ['get', 'latest']], paint: {
        'circle-radius': 4, 'circle-color': ['match', ['get', 'category'], ...CATEGORIES.flatMap((c) => [c.key, SHIPS[c.key].colors.h]), foam], 'circle-stroke-color': ink, 'circle-stroke-width': 2,
      } },
      // Les navires qui se chevauchent s'effacent, les plus importants d'abord visibles. Le zoom fait réapparaître les autres.
      { id: 'ships', type: 'symbol', source: 'events', filter: ['get', 'latest'], layout: { ...ship, 'icon-padding': 0, 'symbol-sort-key': ['get', 'rank'] } },
      { id: 'ship-selected', type: 'symbol', source: 'events', filter: NOTHING, layout: { ...ship, 'icon-allow-overlap': true, 'icon-ignore-placement': true } },
      { id: 'events-hit', type: 'circle', source: 'events', paint: { 'circle-radius': 16, 'circle-color': ink, 'circle-opacity': 0 } },
    ],
  };
}

// Les îles du canal du Mozambique sont si proches que leurs noms se placent à l'ouest, chacun à sa hauteur.
const LABEL_BELOW = { anchor: 'top', offset: [0, 16] };
const LABEL_PLACES = {
  'juan-de-nova': { anchor: 'right', offset: [-34, 0] },
  'bassas-da-india': { anchor: 'bottom-right', offset: [-34, 0] },
  europa: { anchor: 'top-right', offset: [-34, 6] },
};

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
        attributionControl: false, renderWorldCopies: false, pixelRatio: PIXEL_RATIO, fadeDuration: 0,
        locale: { 'NavigationControl.ZoomIn': 'Rapprocher', 'NavigationControl.ZoomOut': 'Éloigner', 'Map.Title': 'Carte des navires' },
      });
    } catch (err) {
      reject(err);
      return;
    }
    map.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'top-right');
    const fit = (b, maxZoom) => {
      if (!Number.isFinite(b[0])) return;
      // Un point unique devient un petit rectangle. « flyTo » garderait la marge en mémoire et elle s'ajouterait au cadrage suivant.
      const [west, south, east, north] = b[0] === b[2] && b[1] === b[3] ? [b[0] - 0.5, b[1] - 0.5, b[2] + 0.5, b[3] + 0.5] : b;
      map.fitBounds([[west, south], [east, north]], { padding: padding(), maxZoom, duration: 900 });
    };

    map.once('load', () => {
      for (const c of CATEGORIES) {
        for (const flagged of [false, true]) {
          const canvas = shipCanvas(c.key, { flagged });
          const image = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height);
          map.addImage(`ship-${c.key}${flagged ? '-flagged' : ''}`, image, { pixelRatio: PIXEL_RATIO });
        }
      }
      const labels = zones.map((z) => {
        const element = zoneLabel(z);
        new maplibregl.Marker({ element, ...(LABEL_PLACES[z.key] ?? LABEL_BELOW) }).setLngLat(z.label).addTo(map);
        return element;
      });
      const declutter = () => {
        const free = freeBoxes(labels.map((label) => label.getBoundingClientRect()));
        labels.forEach((label, i) => label.classList.toggle('is-covered', !free[i]));
      };
      map.on('move', declutter);
      map.on('resize', declutter);
      declutter();

      const popup = new maplibregl.Popup({ closeButton: false, closeOnClick: false, offset: 20, className: 'map-popup' });
      map.on('mousemove', 'events-hit', (e) => {
        const f = e.features?.[0];
        if (!f) return;
        map.getCanvas().style.cursor = 'pointer';
        const box = document.createElement('div');
        const title = document.createElement('strong');
        title.textContent = f.properties.name;
        const sub = document.createElement('div');
        sub.textContent = `${EVENT_TYPES[f.properties.type] ?? 'Événement'} le ${fmtDate(f.properties.start)}`;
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
          const latest = latestEvents(events);
          map.getSource('events').setData({
            type: 'FeatureCollection',
            features: events.map((e) => {
              const v = vesselsById.get(e.vesselId);
              return {
                type: 'Feature',
                geometry: { type: 'Point', coordinates: [e.lon, e.lat] },
                properties: { id: e.id, vesselId: e.vesselId, type: e.type, start: e.start, name: v?.name ?? 'Nom inconnu', category: v?.category ?? 'indetermine', alert: (v?.alerts.length ?? 0) > 0, latest: latest.has(e.id), rank: (RANK.get(v?.category) ?? 9) - ((v?.alerts.length ?? 0) > 0 ? 10 : 0) },
              };
            }),
          });
        },
        setDensity(cells) {
          map.getSource('density').setData({
            type: 'FeatureCollection',
            features: cells.map(cellSquare),
          });
        },
        highlight(vesselId) {
          const id = vesselId ?? '';
          map.setFilter('ship-selected', id ? ['all', ['get', 'latest'], ['==', ['get', 'vesselId'], id]] : NOTHING);
          map.setPaintProperty('ships', 'icon-opacity', id ? 0.25 : 1);
          for (const property of ['circle-opacity', 'circle-stroke-opacity']) {
            map.setPaintProperty('events', property, id ? ['case', ['==', ['get', 'vesselId'], id], 1, 0.15] : 1);
          }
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
