import { CATEGORIES, CONFIDENCE_LABELS, authorizationLabel, categoryInSentence, categoryOf, gearLabel, vesselTypeLabel } from './categories.js';
import { countryName } from './countries.js';
import { fmtDate, fmtDateLong, fmtHours, fmtNumber, fmtRelative, listFr, plural } from './format.js';
import { UNKNOWN_FLAG, buildHash, countSummary, eventSentence, filterVessels, flagCounts, groupEventsByVessel, isStale, parseHash, resolveSelection, sortVessels, summarySentence, zonesIndex } from './model.js';
import { createMap } from './map.js';
import { flagIcon, h, shipIcon } from './dom.js';

const PAGE_SIZE = 40;
// Un animal emblématique par district, dessiné en pixels. La largeur est celle du dessin.
const ALL_ZONES = { key: null, name: 'Toutes les zones' };
const ANIMALS = {
  all: { file: 'baleine-a-bosse', width: 110, height: 56 },
  kerguelen: { file: 'elephant-de-mer', width: 88, height: 38 },
  crozet: { file: 'manchots-royaux', width: 98, height: 60 },
  amsterdam: { file: 'langouste', width: 94, height: 41 },
  eparses: { file: 'tortue-verte', width: 72, height: 52 },
  adelie: { file: 'manchots-adelie', width: 76, height: 47 },
};

const $ = (id) => document.getElementById(id);
const mobile = window.matchMedia('(max-width: 767px)');
const state = {
  data: null, zoneIndex: new Map(), vesselsById: new Map(), eventsByVessel: new Map(),
  district: null, categories: new Set(CATEGORIES.map((c) => c.key)), flag: '', selected: null, map: null, shown: PAGE_SIZE,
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

const zoneNames = (keys) => listFr(keys.map((k) => state.zoneIndex.get(k)?.name ?? k));

function renderMeta() {
  const { meta } = state.data;
  $('meta').textContent = `Les données vont du ${fmtDate(meta.dataStart)} au ${fmtDateLong(meta.dataEnd)} et ont été collectées ${fmtRelative(meta.generatedAt)}.`;
}

function renderStats(vessels) {
  $('stats').textContent = summarySentence(countSummary(vessels));
}

function renderDistricts() {
  $('districts').replaceChildren(...[ALL_ZONES, ...state.data.meta.districts].map((d) => {
    const animal = ANIMALS[d.key ?? 'all'];
    const n = filterVessels(state.data.vessels, { district: d.key }, state.zoneIndex).length;
    return h('button', { type: 'button', class: 'district', 'aria-pressed': String(state.district === d.key), 'data-district': d.key ?? '', onclick: () => setDistrict(d.key) },
      animal ? h('img', { src: `img/${animal.file}.png`, width: animal.width, height: animal.height, style: `--w: ${animal.width}`, alt: '' }) : null,
      h('span', { class: 'district-label' },
        h('span', { class: 'district-name' }, d.name),
        h('span', { class: 'district-count' }, `${fmtNumber(n)}\u00a0${plural(n, 'navire', 'navires')}`)));
  }));
}

function updateDistricts() {
  const strip = $('districts');
  for (const button of strip.children) {
    const active = (state.district ?? '') === button.dataset.district;
    button.setAttribute('aria-pressed', String(active));
    // Quand la bande défile, la zone choisie vient au milieu.
    if (active) strip.scrollLeft = button.offsetLeft - (strip.clientWidth - button.offsetWidth) / 2;
  }
}

function renderCategories(counts) {
  // Le bouton actif garde le clavier après un clic, même si la liste des catégories est redessinée.
  const focused = document.activeElement?.dataset?.category;
  $('categories').replaceChildren(...CATEGORIES.filter((c) => counts.has(c.key)).map((c) => h('button', {
    type: 'button', class: 'chip-cat', 'data-category': c.key, 'aria-pressed': String(state.categories.has(c.key)), onclick: () => toggleCategory(c.key),
  }, shipIcon(c.key), h('span', { class: 'chip-label' }, c.label), h('span', { class: 'chip-count' }, fmtNumber(counts.get(c.key))))));
  if (focused) $('categories').querySelector(`[data-category="${focused}"]`)?.focus();
}

function renderFlags(vessels) {
  const select = $('flag');
  select.replaceChildren(
    h('option', { value: '' }, 'Tous les pavillons'),
    ...flagCounts(vessels).map(([flag, n]) => h('option', { value: flag }, `${flag === UNKNOWN_FLAG ? 'Pavillon inconnu' : countryName(flag)} (${fmtNumber(n)})`)),
  );
  select.value = state.flag;
}

function vesselRow(v) {
  return h('li', {}, h('button', { type: 'button', class: 'vessel', 'data-vessel': v.id, onclick: () => selectVessel(v.id) },
    shipIcon(v.category, 48),
    h('span', { class: 'vessel-text' },
      h('span', { class: 'vessel-name' }, v.name ?? 'Nom inconnu'),
      h('span', { class: 'vessel-sub' }, `${countryName(v.flag)}, ${categoryInSentence(v.category)}`)),
    v.alerts.length > 0 ? h('span', { class: 'to-check' }, 'À vérifier') : null));
}

function renderList(vessels) {
  const sorted = sortVessels(vessels);
  $('list').replaceChildren(...sorted.slice(0, state.shown).map(vesselRow));
  $('more').hidden = sorted.length <= state.shown;
  $('more').onclick = () => {
    const first = sorted[state.shown];
    state.shown += PAGE_SIZE;
    renderList(vessels);
    $('list').querySelector(`[data-vessel="${CSS.escape(first.id)}"]`)?.focus();
  };
}

function presenceSentence(v) {
  if (!(v.presenceHours > 0)) return `La durée n’a pas été mesurée, mais le navire a été vu le ${fmtDate(v.lastSeen)}.`;
  const when = v.firstSeen === v.lastSeen ? `le ${fmtDate(v.lastSeen)}` : `entre le ${fmtDate(v.firstSeen)} et le ${fmtDate(v.lastSeen)}`;
  return `${fmtHours(v.presenceHours)} ${when}`;
}

function vesselFacts(v) {
  const gear = v.vesselType === 'fishing' ? gearLabel(v.gearType) : null;
  return [
    ['Pavillon', countryName(v.flag)],
    ['Type', gear ? `${vesselTypeLabel(v.vesselType)} (${gear})` : vesselTypeLabel(v.vesselType)],
    ['Armateur', v.owner ?? 'Non renseigné'],
    ['Présence', presenceSentence(v)],
    ['Zones', zoneNames(v.zones)],
    ['Autorisations de pêche', v.authorizations === null ? 'Information non disponible' : v.authorizations.length > 0 ? v.authorizations.map(authorizationLabel).join(', ') : 'Aucune autorisation publique connue'],
    v.mmsi && ['Numéro MMSI', v.mmsi],
    v.imo && ['Numéro IMO', v.imo],
    v.callsign && ['Indicatif radio', v.callsign],
  ].filter(Boolean);
}

function renderDetail(v) {
  const events = [...(state.eventsByVessel.get(v.id) ?? [])].sort((a, b) => Date.parse(b.start) - Date.parse(a.start));
  $('detail').replaceChildren(...[
    h('button', { type: 'button', class: 'button', onclick: () => selectVessel(null) }, 'Revenir à la liste'),
    h('div', { class: 'hero-ship' }, shipIcon(v.category, 144)),
    h('h2', { tabindex: '-1' }, v.name ?? 'Nom inconnu'),
    h('p', { class: 'verdict' }, h('strong', {}, categoryOf(v.category).label), h('span', {}, CONFIDENCE_LABELS[v.confidence])),
    ...v.reasons.map((r) => h('p', {}, r)),
    v.alerts.length > 0 ? h('div', { class: 'alerts' },
      h('h3', {}, 'À vérifier'),
      ...v.alerts.map((a) => h('p', {}, a.text)),
      h('p', {}, 'Ces signaux décrivent des faits observés et ne constituent jamais des accusations.')) : null,
    h('dl', { class: 'facts' }, ...vesselFacts(v).map(([k, val]) => h('div', {}, h('dt', {}, k), h('dd', {}, val)))),
    h('div', {},
      h('h3', {}, 'Événements observés'),
      events.length > 0
        ? h('ol', { class: 'timeline' }, ...events.map((e) => h('li', {}, h('span', { class: 'when' }, fmtDate(e.start)), h('span', {}, eventSentence(e)))))
        : h('p', {}, 'Aucun événement n’a été localisé. On sait seulement que le navire est passé dans la zone.')),
    state.data.meta.demo ? null : h('a', { href: v.gfwUrl, target: '_blank', rel: 'noopener' }, 'Voir ce navire sur Global Fishing Watch'),
  ].filter(Boolean));
}

function renderLegend() {
  const item = (key, label) => h('span', { class: 'legend-item' }, key, h('span', {}, label));
  // La légende ne s'ouvre d'elle-même que si la carte est assez large pour ne pas être cachée.
  $('legend').open = $('map').clientWidth >= 1000;
  $('legend').replaceChildren(
    h('summary', {}, 'Légende de la carte'),
    item(shipIcon('commerce', 24), 'Dernière position connue'),
    item(h('span', { class: 'key-dot' }), 'Position précédente'),
    item(flagIcon(20), 'Navire à vérifier'),
    item(h('span', { class: 'key-traffic' }), 'Passage fréquent'),
    item(h('span', { class: 'key-zone' }), 'Limite de la zone maritime'),
  );
}

function renderSourceLink() {
  const { hostname, pathname } = location;
  if (!hostname.endsWith('.github.io')) return;
  const user = hostname.split('.')[0];
  const repo = pathname.split('/').filter(Boolean)[0];
  $('source-link').replaceChildren('Le code du site est ', h('a', { href: `https://github.com/${user}${repo ? `/${repo}` : ''}`, target: '_blank', rel: 'noopener' }, 'publié sur GitHub'), '.');
}

function refresh() {
  const inDistrict = filterVessels(state.data.vessels, { district: state.district }, state.zoneIndex);
  if (state.flag && !inDistrict.some((v) => (v.flag ?? UNKNOWN_FLAG) === state.flag)) state.flag = '';
  const counts = new Map();
  for (const v of inDistrict) counts.set(v.category, (counts.get(v.category) ?? 0) + 1);
  const visible = filterVessels(state.data.vessels, { district: state.district, categories: state.categories, flag: state.flag || null }, state.zoneIndex);
  renderStats(visible);
  updateDistricts();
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
  $('panel').classList.toggle('has-detail', Boolean(v));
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
  state.shown = PAGE_SIZE;
  state.selected = null;
  updateHash();
  selectVessel(null, { updateUrl: false });
  // Sur téléphone, le panneau se replie pour laisser voir la zone choisie sur la carte.
  $('panel').classList.remove('expanded');
  state.map?.fitDistrict(key);
}

function toggleCategory(key) {
  if (state.categories.has(key)) state.categories.delete(key);
  else state.categories.add(key);
  state.shown = PAGE_SIZE;
  refresh();
}

function applyHash() {
  const selection = resolveSelection(parseHash(location.hash), state.data);
  state.district = selection.district;
  selectVessel(selection.vessel, { updateUrl: false });
  if (!selection.vessel) state.map?.fitDistrict(selection.district);
}

const mapPadding = () => (mobile.matches ? { top: 130, bottom: Math.round(window.innerHeight * 0.48), left: 30, right: 30 } : 60);

async function init() {
  const loaded = await loadData();
  if (loaded.error) {
    console.error(loaded.error);
    showBanner('error', 'Les données n’ont pas pu être chargées. ', h('a', { href: '?demo=1' }, 'Ouvrir la démonstration'));
    return;
  }
  state.data = loaded.data;
  state.zoneIndex = zonesIndex(state.data.meta.zones);
  state.vesselsById = new Map(state.data.vessels.map((v) => [v.id, v]));
  state.eventsByVessel = groupEventsByVessel(state.data.events);
  if (state.data.meta.demo) showBanner('demo', 'Cette démonstration montre des navires fictifs.');
  else if (isStale(state.data.meta.generatedAt)) showBanner('warning', `La mise à jour a pris du retard et la dernière collecte a eu lieu ${fmtRelative(state.data.meta.generatedAt)}.`);
  renderMeta();
  renderDistricts();
  renderLegend();
  renderSourceLink();
  $('flag').addEventListener('change', (e) => { state.flag = e.target.value; state.shown = PAGE_SIZE; refresh(); });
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
    showBanner('error', 'La carte n’a pas pu s’afficher sur cet appareil, mais la liste des navires reste utilisable.');
  }
}

init().catch((err) => {
  console.error(err);
  showBanner('error', `Le site n’a pas pu démarrer (${err.message}).`);
});
