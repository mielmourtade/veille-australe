import { CATEGORIES, CONFIDENCE_LABELS, EVENT_TYPES, categoryOf, vesselTypeLabel } from './categories.js';
import { fmtDate, fmtDateLong, fmtHours, fmtRelative, plural } from './format.js';
import { buildHash, countSummary, filterVessels, flagCounts, groupEventsByVessel, isStale, parseHash, resolveSelection, sortVessels, zonesIndex } from './model.js';
import { createMap } from './map.js';
import { h, shapeIcon } from './dom.js';

const $ = (id) => document.getElementById(id);
const mobile = window.matchMedia('(max-width: 767px)');
const state = {
  data: null, zoneIndex: new Map(), vesselsById: new Map(), eventsByVessel: new Map(),
  district: null, categories: new Set(CATEGORIES.map((c) => c.key)), flag: '', selected: null, map: null,
};

class HttpError extends Error {
  constructor(status, url) {
    super(`${url} : HTTP ${status}`);
    this.status = status;
  }
}

async function getJson(url) {
  const res = await fetch(url, { cache: 'no-cache' });
  if (!res.ok) throw new HttpError(res.status, url);
  return res.json();
}

async function loadData() {
  if (new URLSearchParams(location.search).has('demo')) return { data: await getJson('data/demo.json') };
  try {
    return { data: await getJson('data/latest.json') };
  } catch (err) {
    if (err instanceof HttpError && err.status === 404) return { data: await getJson('data/demo.json') };
    return { error: err };
  }
}

function showBanner(kind, ...content) {
  const banner = $('banner');
  banner.className = `banner banner-${kind}`;
  banner.replaceChildren(...content);
  banner.hidden = false;
}

const zoneNames = (keys) => keys.map((k) => state.zoneIndex.get(k)?.name ?? k).join(', ');
const stat = (label, value, cls = '') => h('div', { class: `stat ${cls}` }, h('span', { class: 'stat-label' }, label), h('span', { class: 'stat-value' }, String(value)));

function renderMeta() {
  const { meta } = state.data;
  $('meta').replaceChildren(`Données du ${fmtDate(meta.dataStart)} au ${fmtDateLong(meta.dataEnd)}`, h('br'), `Collecte ${fmtRelative(meta.generatedAt)}`);
}

function renderStats(vessels) {
  const s = countSummary(vessels);
  $('stats').replaceChildren(stat('Navires', s.total), stat('Pêche', s.fishing), stat('Alertes', s.alerts, s.alerts > 0 ? 'stat-alert' : ''));
}

function renderDistricts() {
  const items = [{ key: null, name: 'Toutes' }, ...state.data.meta.districts];
  $('districts').replaceChildren(...items.map((d) => h('button', {
    type: 'button', class: 'chip', 'aria-pressed': String(state.district === d.key), onclick: () => setDistrict(d.key),
  }, d.name)));
}

function renderCategories(counts) {
  $('categories').replaceChildren(...CATEGORIES.filter((c) => counts.has(c.key)).map((c) => h('button', {
    type: 'button', class: 'chip chip-cat', 'aria-pressed': String(state.categories.has(c.key)), onclick: () => toggleCategory(c.key),
  }, shapeIcon(c), c.label, h('span', { class: 'chip-count' }, String(counts.get(c.key))))));
}

function renderFlags(vessels) {
  const select = $('flag');
  select.replaceChildren(
    h('option', { value: '' }, 'Tous les pavillons'),
    ...flagCounts(vessels).map(([flag, n]) => h('option', { value: flag }, `${flag} (${n})`)),
  );
  select.value = state.flag;
}

function renderList(vessels) {
  if (vessels.length === 0) {
    $('list').replaceChildren(h('li', { class: 'empty' }, 'Aucun navire ne correspond à ces filtres.'));
    return;
  }
  $('list').replaceChildren(...sortVessels(vessels).map((v) => {
    const cat = categoryOf(v.category);
    const alerts = v.alerts.length;
    return h('li', {}, h('button', { type: 'button', class: 'vessel', 'aria-current': state.selected === v.id ? 'true' : null, onclick: () => selectVessel(v.id) },
      h('span', { class: 'vessel-top' },
        h('span', { class: 'vessel-name' }, v.name ?? 'Nom inconnu'),
        alerts > 0 ? h('span', { class: 'alert-dot', role: 'img', 'aria-label': `${alerts} ${plural(alerts, "signal d'attention", "signaux d'attention")}` }, '!') : null,
        h('span', { class: 'vessel-flag' }, v.flag ?? '—')),
      h('span', { class: 'vessel-sub' }, shapeIcon(cat, 12), `${cat.label} · ${zoneNames(v.zones)}`)));
  }));
}

function renderDetail(v) {
  const cat = categoryOf(v.category);
  const events = [...(state.eventsByVessel.get(v.id) ?? [])].sort((a, b) => Date.parse(b.start) - Date.parse(a.start));
  const ids = [v.mmsi && `MMSI ${v.mmsi}`, v.imo && `IMO ${v.imo}`, v.callsign && `Indicatif ${v.callsign}`].filter(Boolean).join(' · ');
  const facts = [
    ['Type', `${vesselTypeLabel(v.vesselType)}${v.gearType ? ` (${v.gearType.replaceAll('_', ' ')})` : ''}`],
    ['Pavillon', v.flag ?? 'Inconnu'],
    ['Armateur', v.owner ?? 'Non renseigné'],
    ['Autorisations publiques', v.authorizations === null ? 'Non disponible' : v.authorizations.length > 0 ? v.authorizations.join(', ') : 'Aucune connue'],
    ['Présence', v.presenceHours > 0 ? `${fmtHours(v.presenceHours)}, du ${fmtDate(v.firstSeen)} au ${fmtDate(v.lastSeen)}` : `Non mesurée (vu le ${fmtDate(v.lastSeen)})`],
    ['Zones', zoneNames(v.zones)],
    ['Identifiants', ids || '—'],
  ];
  $('detail').replaceChildren(...[
    h('button', { type: 'button', class: 'back', onclick: () => selectVessel(null) }, '← Retour à la liste'),
    h('h2', { tabindex: '-1' }, v.name ?? 'Nom inconnu'),
    h('p', { class: 'verdict' },
      h('span', { class: 'badge', style: `--cat: ${cat.color}` }, shapeIcon(cat, 12), cat.label),
      h('span', { class: 'confidence' }, CONFIDENCE_LABELS[v.confidence])),
    h('div', { class: 'reasons' }, h('h3', {}, 'Pourquoi'), ...v.reasons.map((r) => h('p', {}, r))),
    v.alerts.length > 0 ? h('div', { class: 'alerts' },
      h('h3', {}, "Signaux d'attention"),
      h('ul', {}, ...v.alerts.map((a) => h('li', {}, a.text))),
      h('p', { class: 'hint' }, 'Ce sont des faits observés dans les données, pas des accusations.')) : null,
    h('dl', { class: 'facts' }, ...facts.flatMap(([k, val]) => [h('dt', {}, k), h('dd', {}, val)])),
    h('h3', {}, 'Chronologie'),
    events.length > 0
      ? h('ol', { class: 'timeline' }, ...events.map((e) => h('li', {},
        h('span', { class: 'when' }, fmtDate(e.start)), ` ${EVENT_TYPES[e.type]}`,
        e.durationHours !== null ? ` · ${fmtHours(e.durationHours)}` : '',
        e.otherVesselName ? ` · avec ${e.otherVesselName}` : '',
        e.anchorage ? ` · ${e.anchorage}` : '')))
      : h('p', { class: 'hint' }, 'Aucun événement localisé : on sait seulement que le navire était présent dans la zone.'),
    state.data.meta.demo ? null : h('a', { class: 'gfw-link', href: v.gfwUrl, target: '_blank', rel: 'noopener' }, 'Voir sur Global Fishing Watch ↗'),
  ].filter(Boolean));
}

function renderLegend() {
  const present = new Set(state.data.vessels.map((v) => v.category));
  $('legend').replaceChildren(
    ...CATEGORIES.filter((c) => present.has(c.key)).map((c) => h('span', { class: 'legend-item' }, shapeIcon(c, 12), c.label)),
    h('span', { class: 'legend-item' }, h('span', { class: 'legend-ring' }), "Signal d'attention"),
    h('span', { class: 'legend-item' }, h('span', { class: 'legend-zone' }), 'Zone maritime'),
  );
}

function renderSourceLink() {
  const { hostname, pathname } = location;
  if (!hostname.endsWith('.github.io')) return;
  const user = hostname.split('.')[0];
  const repo = pathname.split('/').filter(Boolean)[0];
  $('source-link').replaceChildren(h('a', { href: `https://github.com/${user}${repo ? `/${repo}` : ''}`, target: '_blank', rel: 'noopener' }, 'Code source'), '.');
}

function refresh() {
  const inDistrict = filterVessels(state.data.vessels, { district: state.district }, state.zoneIndex);
  if (state.flag && !inDistrict.some((v) => (v.flag ?? '—') === state.flag)) state.flag = '';
  const counts = new Map();
  for (const v of inDistrict) counts.set(v.category, (counts.get(v.category) ?? 0) + 1);
  const visible = filterVessels(state.data.vessels, { district: state.district, categories: state.categories, flag: state.flag || null }, state.zoneIndex);
  renderStats(visible);
  renderDistricts();
  renderCategories(counts);
  renderFlags(inDistrict);
  renderList(visible);
  if (state.map) {
    const ids = new Set(visible.map((v) => v.id));
    if (state.selected) ids.add(state.selected);
    state.map.setEvents(state.data.events.filter((e) => ids.has(e.vesselId)), state.vesselsById);
  }
}

function updateHash() {
  const hash = buildHash({ vessel: state.selected, district: state.district });
  history.replaceState(null, '', hash || `${location.pathname}${location.search}`);
}

function selectVessel(id, { updateUrl = true } = {}) {
  state.selected = id && state.vesselsById.has(id) ? id : null;
  if (updateUrl) updateHash();
  const v = state.selected ? state.vesselsById.get(state.selected) : null;
  $('list-view').hidden = Boolean(v);
  $('detail').hidden = !v;
  if (v) {
    renderDetail(v);
    $('panel').scrollTop = 0;
    $('panel').classList.add('expanded');
    $('detail').querySelector('h2').focus();
  }
  refresh();
  state.map?.highlight(state.selected);
  if (v) state.map?.fitEvents(state.eventsByVessel.get(v.id) ?? [], v.zones);
}

function setDistrict(key) {
  state.district = key;
  state.selected = null;
  updateHash();
  selectVessel(null, { updateUrl: false });
  state.map?.fitDistrict(key);
}

function toggleCategory(key) {
  if (state.categories.has(key)) state.categories.delete(key);
  else state.categories.add(key);
  refresh();
}

function applyHash() {
  const selection = resolveSelection(parseHash(location.hash), state.data);
  state.district = selection.district;
  selectVessel(selection.vessel, { updateUrl: false });
  if (!selection.vessel) state.map?.fitDistrict(selection.district);
}

const mapPadding = () => (mobile.matches ? { top: 60, bottom: Math.round(window.innerHeight * 0.5), left: 30, right: 30 } : 60);

async function init() {
  const loaded = await loadData();
  if (loaded.error) {
    console.error(loaded.error);
    showBanner('error', "Les données n'ont pas pu être chargées. ", h('a', { href: '?demo=1' }, 'Afficher la démonstration'));
    return;
  }
  state.data = loaded.data;
  state.zoneIndex = zonesIndex(state.data.meta.zones);
  state.vesselsById = new Map(state.data.vessels.map((v) => [v.id, v]));
  state.eventsByVessel = groupEventsByVessel(state.data.events);
  if (state.data.meta.demo) showBanner('demo', 'Démonstration — données fictives');
  else if (isStale(state.data.meta.generatedAt)) showBanner('warning', `Mise à jour en retard : dernière collecte ${fmtRelative(state.data.meta.generatedAt)}.`);
  renderMeta();
  renderLegend();
  renderSourceLink();
  $('flag').addEventListener('change', (e) => { state.flag = e.target.value; refresh(); });
  $('sheet-toggle').addEventListener('click', () => $('panel').classList.toggle('expanded'));
  applyHash();
  window.addEventListener('hashchange', applyHash);
  try {
    const [zonesGeo, landGeo] = await Promise.all([getJson('data/zones.geojson'), getJson('data/land.geojson')]);
    state.map = await createMap($('map'), { zonesGeo, landGeo, zones: state.data.meta.zones, onSelect: (id) => selectVessel(id), padding: mapPadding });
    state.map.setDensity(state.data.density);
    applyHash();
  } catch (err) {
    console.error(err);
    showBanner('error', "La carte n'a pas pu s'afficher (WebGL indisponible ?). La liste des navires reste utilisable.");
  }
}

init().catch((err) => {
  console.error(err);
  showBanner('error', `Erreur au démarrage : ${err.message}`);
});
