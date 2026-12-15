# Veille australe — plan de construction

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Un site statique publié sur GitHub Pages. Il affiche sur un globe les navires présents dans les eaux des TAAF au cours des 30 derniers jours, avec leur provenance, leur type et leur raison probable. GitHub Actions l'alimente toutes les 6 h depuis l'API Global Fishing Watch.

**Architecture:**
- Un script Node sans dépendance (`scripts/fetch-data.mjs`) interroge l'API. Il normalise, classe et valide les données, puis écrit `site/data/latest.json`.
- Le site (`site/`) est en HTML, CSS et JS, sans compilation. Il utilise MapLibre GL JS en projection globe, chargé depuis un CDN.
- Les éléments partagés (catégories, formats) vivent dans `site/js/`. Le site et les scripts les importent tous les deux.

**Tech Stack:** Node ≥ 20 (fetch et node:test natifs), MapLibre GL JS 5.24.1 (unpkg), GitHub Actions, GitHub Pages.

**Spec:** `docs/superpowers/specs/2026-12-14-veille-australe-design.md`

## Global Constraints

- Node ≥ 20 et modules ES (`"type": "module"`), **sans aucune dépendance npm**.
- Pas d'étape de compilation pour le site. MapLibre GL JS **5.24.1** est chargé depuis `https://unpkg.com/maplibre-gl@5.24.1/dist/`.
- Pas de tuiles de fond externes : les terres et les zones viennent de `site/data/*.geojson`.
- API : la base est `https://gateway.api.globalfishingwatch.org/v3`. Le jeton est lu dans la variable d'environnement `GFW_TOKEN` et n'est jamais écrit dans un fichier.
- Fenêtre de données : du jour J-34 au jour J-4, soit 30 jours.
- Catégories, avec ces clés exactes : `peche_active`, `peche_transit`, `transbordement`, `logistique`, `etat`, `recherche`, `commerce`, `indetermine`.
- Confiances : `haute`, `moyenne`, `faible`.
- Types d'événements : `fishing`, `encounter`, `loitering`, `gap`, `port_visit`. Types de signaux : `gap`, `encounter`, `foreign_fishing`.
- Libellés des catégories : Pêche active, Pêche en transit, Transbordement possible, Logistique des bases, État / militaire, Recherche scientifique, Commerce en transit, Indéterminé.
- Interface et textes en français ; identifiants de code en anglais.
- Tout texte venant de l'API est inséré dans la page comme texte (`textContent` ou nœuds texte), jamais comme HTML.
- Un fichier `latest.json` invalide n'est jamais écrit.
- Démonstration : noms inventés, MMSI de la forme `000000xxx`, `meta.demo = true`, bandeau « Démonstration — données fictives ».

## Review Focus

1. **Identité manquante.** Cas : l'API Vessels renvoie l'identifiant dans `idsNotFound`, ou le nom ou le pavillon manque, ou le pavillon est mal formé. Attendu : le navire reste affiché (« Nom inconnu », pavillon « — »), il est classé, et le fichier reste valide. Tests : Task 5 (assemblage) et Task 9 (filtre sur le pavillon « — »).
2. **Événement d'un navire absent du rapport de présence**, y compris le partenaire d'une rencontre. Attendu : le navire est créé à partir de l'événement et la validation des références passe. Test : Task 5.
3. **Zone ou période sans aucun navire.** Attendu : un jeu de données valide avec des tableaux vides, et l'interface affiche « Aucun navire ne correspond à ces filtres ». Tests : Task 3 (validation de tableaux vides) et Task 9 (`countSummary([])`).
4. **Rapport 4Wings imbriqué par jeu de données** (`entries: [{ "public-global-presence:v3.0": [...] }]`) au lieu du format plat documenté. Attendu : les deux formats sont aplatis de la même façon. Test : Task 4.
5. **Coordonnées problématiques :** en chaînes, hors limites, absentes, ou densité exprimée en dixièmes de degré. Attendu : les nombres sont convertis, les événements invalides ignorés et les cellules remises à l'échelle, sans plantage ni fichier invalide. Test : Task 4.

---

## Arborescence finale

```
config/zones.json            zones, districts, identifiants Marine Regions
config/known-vessels.json    navires d'État / logistique / recherche connus, sourcés
scripts/lib/gfw-client.mjs   HTTP + jeton + réessais + pagination + enregistrement
scripts/lib/normalize.mjs    réponses brutes → lignes de présence, événements, identités, densité
scripts/lib/classify.mjs     raison probable + signaux d'attention
scripts/lib/assemble.mjs     construit l'objet latest.json à partir des morceaux normalisés
scripts/lib/validate.mjs     vérifie latest.json
scripts/fetch-data.mjs       collecte réelle (point d'entrée GitHub Actions)
scripts/make-demo.mjs        génère site/data/demo.json (fictif, déterministe)
scripts/build-geo.mjs        génère site/data/zones.geojson et land.geojson (une fois)
scripts/serve.mjs            petit serveur local pour prévisualiser site/
site/index.html, site/style.css
site/js/categories.js        catégories, formes, libellés (partagé site + scripts)
site/js/format.js            formats de dates/heures/listes en français (partagé)
site/js/model.js             filtres, tris, compteurs, URL (pur, testé)
site/js/dom.js               h() et icônes de forme
site/js/map.js               carte MapLibre
site/js/app.js               orchestration de la page
site/data/                   latest.json, demo.json, zones.geojson, land.geojson
test/*.test.mjs, test/fixtures/*.json
.github/workflows/pages.yml
.claude/launch.json, package.json, .gitignore, LICENSE, README.md
```

---

### Task 1: Socle du projet, zones et éléments partagés

**Files:**
- Create: `package.json`, `.gitignore`, `LICENSE`, `config/zones.json`, `site/js/categories.js`, `site/js/format.js`
- Test: `test/config.test.mjs`, `test/format.test.mjs`

**Interfaces:**
- Produces: `config/zones.json` = `{ regionDataset, districts: [{key,name}], zones: [{key,name,district,regionId,label:[lon,lat],note,polygon?}] }`.
- Produces (`site/js/categories.js`): `CATEGORIES` (`{key,label,color,shape:{d,mode}}[]`), `CATEGORY_KEYS`, `categoryOf(key)`, `CONFIDENCE_LABELS`, `CONFIDENCES`, `EVENT_TYPES`, `EVENT_TYPE_KEYS`, `ALERT_TYPES`, `VESSEL_TYPE_LABELS`, `vesselTypeLabel(type)`.
- Produces (`site/js/format.js`): `fmtDate(v)`, `fmtDateLong(v)`, `fmtHours(h)`, `fmtRelative(v, now?)`, `plural(n, singular, pluralForm)`, `listFr(items)`.

- [ ] **Step 1: Créer `package.json`, `.gitignore`, `LICENSE`**

`package.json` :
```json
{
  "name": "veille-australe",
  "version": "0.1.0",
  "private": true,
  "description": "Carte des navires présents dans les eaux des Terres australes et antarctiques françaises, à partir de données ouvertes.",
  "type": "module",
  "engines": { "node": ">=20" },
  "scripts": {
    "test": "node --test",
    "fetch": "node scripts/fetch-data.mjs",
    "demo": "node scripts/make-demo.mjs",
    "build-geo": "node scripts/build-geo.mjs",
    "serve": "node scripts/serve.mjs"
  },
  "license": "MIT"
}
```

`.gitignore` :
```
node_modules/
.DS_Store
.claude/settings.local.json
test/fixtures/recorded/
```

`LICENSE`, généré avec le nom git de l'utilisateur :
```bash
cat > LICENSE <<EOF
MIT License

Copyright (c) 2026 $(git config user.name)

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
EOF
```

- [ ] **Step 2: Écrire les tests de configuration et de format (ils échouent)**

`test/config.test.mjs` :
```js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const config = JSON.parse(readFileSync(new URL('../config/zones.json', import.meta.url), 'utf8'));

test('les 9 zones du cahier des charges sont présentes', () => {
  assert.deepEqual(config.zones.map((z) => z.key).sort(), [
    'adelie', 'amsterdam', 'bassas-da-india', 'crozet', 'europa', 'glorieuses', 'juan-de-nova', 'kerguelen', 'tromelin',
  ]);
});

test('chaque zone a une clé unique et un district déclaré', () => {
  const keys = config.zones.map((z) => z.key);
  assert.equal(new Set(keys).size, keys.length);
  const districts = new Set(config.districts.map((d) => d.key));
  for (const z of config.zones) assert.ok(districts.has(z.district), z.key);
});

test('une zone a soit un identifiant officiel, soit un polygone', () => {
  for (const z of config.zones) {
    assert.equal(z.regionId === null, Array.isArray(z.polygon), z.key);
    if (z.regionId !== null) assert.ok(Number.isInteger(z.regionId), z.key);
  }
});

test("les points d'étiquette sont des coordonnées valides", () => {
  for (const z of config.zones) {
    const [lon, lat] = z.label;
    assert.ok(lon >= -180 && lon <= 180 && lat >= -90 && lat <= 90, z.key);
  }
});
```

`test/format.test.mjs` :
```js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fmtDate, fmtDateLong, fmtHours, fmtRelative, plural, listFr } from '../site/js/format.js';

test('fmtDate formate une date courte en français', () => {
  assert.equal(fmtDate('2026-11-21'), '21 nov.');
  assert.equal(fmtDate('2026-11-21T23:30:00Z'), '21 nov.');
  assert.equal(fmtDate(null), '—');
  assert.equal(fmtDate('pas une date'), '—');
});

test("fmtDateLong ajoute l'année", () => {
  assert.equal(fmtDateLong('2026-12-10'), '10 déc. 2026');
});

test('fmtHours arrondit et gère les petites durées', () => {
  assert.equal(fmtHours(9.4), '9 h');
  assert.equal(fmtHours(0.5), "moins d'une heure");
  assert.equal(fmtHours(null), '—');
});

test('fmtRelative exprime une durée écoulée', () => {
  const now = Date.parse('2026-12-14T08:00:00Z');
  assert.equal(fmtRelative('2026-12-14T07:50:00Z', now), 'il y a 10 min');
  assert.equal(fmtRelative('2026-12-14T06:00:00Z', now), 'il y a 2 h');
  assert.equal(fmtRelative('2026-12-10T08:00:00Z', now), 'il y a 4 j');
});

test('plural suit la règle française (0 et 1 au singulier)', () => {
  assert.equal(plural(0, 'épisode', 'épisodes'), 'épisode');
  assert.equal(plural(1, 'épisode', 'épisodes'), 'épisode');
  assert.equal(plural(3, 'épisode', 'épisodes'), 'épisodes');
});

test('listFr joint avec des virgules et « et »', () => {
  assert.equal(listFr([]), '');
  assert.equal(listFr(['A']), 'A');
  assert.equal(listFr(['A', 'B', 'C']), 'A, B et C');
});
```

- [ ] **Step 3: Lancer les tests et vérifier qu'ils échouent**

Run: `npm test`
Expected: FAIL, car `config/zones.json` et `site/js/format.js` sont introuvables.

- [ ] **Step 4: Créer `config/zones.json`**

```json
{
  "regionDataset": "public-eez-areas",
  "districts": [
    { "key": "kerguelen", "name": "Kerguelen" },
    { "key": "crozet", "name": "Crozet" },
    { "key": "amsterdam", "name": "St-Paul et Amsterdam" },
    { "key": "eparses", "name": "Îles Éparses" },
    { "key": "adelie", "name": "Terre Adélie" }
  ],
  "zones": [
    { "key": "kerguelen", "name": "Kerguelen", "district": "kerguelen", "regionId": 8387, "label": [69.5, -49.3], "note": null },
    { "key": "crozet", "name": "Crozet", "district": "crozet", "regionId": 8385, "label": [51.8, -46.4], "note": null },
    { "key": "amsterdam", "name": "Saint-Paul et Amsterdam", "district": "amsterdam", "regionId": 8386, "label": [77.55, -38.2], "note": null },
    { "key": "juan-de-nova", "name": "Juan de Nova", "district": "eparses", "regionId": 8339, "label": [42.71, -17.05], "note": null },
    { "key": "bassas-da-india", "name": "Bassas da India", "district": "eparses", "regionId": 8340, "label": [39.69, -21.48], "note": null },
    { "key": "europa", "name": "Europa", "district": "eparses", "regionId": 8341, "label": [40.36, -22.37], "note": null },
    { "key": "glorieuses", "name": "Glorieuses", "district": "eparses", "regionId": 48945, "label": [47.3, -11.55], "note": "Zone revendiquée aussi par Madagascar" },
    { "key": "tromelin", "name": "Tromelin", "district": "eparses", "regionId": 48946, "label": [54.52, -15.89], "note": "Zone revendiquée aussi par Maurice et Madagascar" },
    {
      "key": "adelie", "name": "Terre Adélie", "district": "adelie", "regionId": null, "label": [140.0, -66.66],
      "note": "Zone approximative : aucune zone économique reconnue (traité sur l'Antarctique)",
      "polygon": [[[136, -60], [142, -60], [142, -67.5], [136, -67.5], [136, -60]]]
    }
  ]
}
```

- [ ] **Step 5: Créer `site/js/categories.js`**

```js
export const CATEGORIES = [
  { key: 'peche_active', label: 'Pêche active', color: '#EF9F27', shape: { d: 'M8 2.5a5.5 5.5 0 1 0 0 11a5.5 5.5 0 1 0 0-11Z', mode: 'fill' } },
  { key: 'peche_transit', label: 'Pêche en transit', color: '#FAC775', shape: { d: 'M8 3a5 5 0 1 0 0 10a5 5 0 1 0 0-10Z', mode: 'stroke' } },
  { key: 'transbordement', label: 'Transbordement possible', color: '#F0997B', shape: { d: 'M8 2L14.5 13.5H1.5Z', mode: 'fill' } },
  { key: 'logistique', label: 'Logistique des bases', color: '#5DCAA5', shape: { d: 'M3 3H13V13H3Z', mode: 'fill' } },
  { key: 'etat', label: 'État / militaire', color: '#AFA9EC', shape: { d: 'M8 1.5L14.5 8L8 14.5L1.5 8Z', mode: 'fill' } },
  { key: 'recherche', label: 'Recherche scientifique', color: '#85B7EB', shape: { d: 'M8 1.5L13.6 4.75V11.25L8 14.5L2.4 11.25V4.75Z', mode: 'fill' } },
  { key: 'commerce', label: 'Commerce en transit', color: '#B4B2A9', shape: { d: 'M3.5 3.5H12.5V12.5H3.5Z', mode: 'stroke' } },
  { key: 'indetermine', label: 'Indéterminé', color: '#888780', shape: { d: 'M4 4L12 12M12 4L4 12', mode: 'stroke' } },
];

export const CATEGORY_KEYS = CATEGORIES.map((c) => c.key);
const BY_KEY = new Map(CATEGORIES.map((c) => [c.key, c]));
export function categoryOf(key) {
  return BY_KEY.get(key) ?? BY_KEY.get('indetermine');
}

export const CONFIDENCE_LABELS = { haute: 'Confiance élevée', moyenne: 'Confiance moyenne', faible: 'Confiance faible' };
export const CONFIDENCES = Object.keys(CONFIDENCE_LABELS);

export const EVENT_TYPES = {
  fishing: 'Pêche',
  encounter: 'Rencontre en mer',
  loitering: 'Arrêt prolongé en mer',
  gap: 'Balise coupée',
  port_visit: 'Escale',
};
export const EVENT_TYPE_KEYS = Object.keys(EVENT_TYPES);
export const ALERT_TYPES = ['gap', 'encounter', 'foreign_fishing'];

export const VESSEL_TYPE_LABELS = {
  fishing: 'Navire de pêche',
  carrier: 'Transporteur frigorifique',
  support: 'Navire de soutien',
  cargo: 'Cargo',
  tanker: 'Pétrolier',
  passenger: 'Navire à passagers',
  bunker: 'Navire de soutage',
  seismic_vessel: 'Navire sismique',
  research: 'Navire de recherche',
  gear: 'Engin de pêche balisé',
  other: 'Autre type',
  discrepancy: 'Type incohérent',
};
export function vesselTypeLabel(type) {
  return VESSEL_TYPE_LABELS[type] ?? 'Type inconnu';
}
```

- [ ] **Step 6: Créer `site/js/format.js`**

```js
const SHORT = new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'short', timeZone: 'UTC' });
const LONG = new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });

function toDate(value) {
  if (!value || typeof value !== 'string') return null;
  const d = new Date(/^\d{4}-\d{2}-\d{2}$/.test(value) ? `${value}T00:00:00Z` : value);
  return Number.isNaN(d.getTime()) ? null : d;
}

export function fmtDate(value) {
  const d = toDate(value);
  return d ? SHORT.format(d) : '—';
}

export function fmtDateLong(value) {
  const d = toDate(value);
  return d ? LONG.format(d) : '—';
}

export function fmtHours(hours) {
  if (typeof hours !== 'number' || !Number.isFinite(hours)) return '—';
  if (hours < 1) return "moins d'une heure";
  return `${Math.round(hours)} h`;
}

export function fmtRelative(value, now = Date.now()) {
  const d = toDate(value);
  if (!d) return '—';
  const minutes = Math.round((now - d.getTime()) / 60000);
  if (minutes < 60) return `il y a ${Math.max(minutes, 1)} min`;
  const hours = Math.round(minutes / 60);
  if (hours < 48) return `il y a ${hours} h`;
  return `il y a ${Math.round(hours / 24)} j`;
}

export function plural(n, singular, pluralForm) {
  return Math.abs(n) >= 2 ? pluralForm : singular;
}

export function listFr(items) {
  if (items.length === 0) return '';
  if (items.length === 1) return items[0];
  return `${items.slice(0, -1).join(', ')} et ${items[items.length - 1]}`;
}
```

- [ ] **Step 7: Lancer les tests et vérifier qu'ils passent**

Run: `npm test`
Expected: PASS (10 tests).

- [ ] **Step 8: Commit**

```bash
git add package.json .gitignore LICENSE config/zones.json site/js/categories.js site/js/format.js test/config.test.mjs test/format.test.mjs
git commit -m "Pose le socle : zones des TAAF, catégories et formats partagés"
```

---

### Task 2: Règles de « raison probable »

**Files:**
- Create: `scripts/lib/classify.mjs`
- Test: `test/classify.test.mjs`

**Interfaces:**
- Consumes: `fmtDate`, `fmtHours`, `listFr`, `plural` et `vesselTypeLabel` (Task 1).
- Produces: `classify(vessel, events, { knownVessels = [], zoneNames = {} } = {}) → { category, confidence, reasons: string[], alerts: {type, text}[] }`.
  - `vessel` : `{ id, flag, mmsi, imo, vesselType, selfReportedShiptype, zones: string[], presenceHours }`.
  - `events` : événements normalisés `{ id, vesselId, type, start, end, lat, lon, zone, durationHours, otherVesselId, otherVesselName, otherVesselType, anchorage }`. Seuls ceux où `vesselId === vessel.id` sont pris en compte.
  - `knownVessels` : `{ name, mmsi, imo, category, operator, source }[]`.

- [ ] **Step 1: Écrire les tests (ils échouent)**

`test/classify.test.mjs` :
```js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { classify } from '../scripts/lib/classify.mjs';

const zoneNames = { kerguelen: 'Kerguelen', crozet: 'Crozet', europa: 'Europa' };
const base = { id: 'v1', name: 'TEST', flag: 'FRA', mmsi: '111', imo: null, vesselType: 'fishing', selfReportedShiptype: null, zones: ['kerguelen'], presenceHours: 100 };
const vessel = (o = {}) => ({ ...base, ...o });
let n = 0;
const ev = (o = {}) => ({
  id: `e${++n}`, vesselId: 'v1', type: 'fishing', start: '2026-11-21T10:00:00Z', end: '2026-11-21T19:00:00Z',
  lat: -49, lon: 70, zone: 'kerguelen', durationHours: 9,
  otherVesselId: null, otherVesselName: null, otherVesselType: null, anchorage: null, ...o,
});
const run = (v, events = [], opts = {}) => classify(v, events, { zoneNames, ...opts });
const known = [{ name: 'NAVIRE CONNU', mmsi: '227000001', imo: '9000001', category: 'logistique', operator: 'Opérateur', source: 'https://example.org' }];

test('règle 1 : navire répertorié par MMSI', () => {
  const r = run(vessel({ vesselType: 'other', mmsi: '227000001' }), [], { knownVessels: known });
  assert.equal(r.category, 'logistique');
  assert.equal(r.confidence, 'haute');
  assert.equal(r.reasons[0], 'Navire répertorié : NAVIRE CONNU, Opérateur.');
});

test('règle 1 : navire répertorié par IMO', () => {
  const r = run(vessel({ vesselType: 'other', mmsi: '999', imo: '9000001' }), [], { knownVessels: known });
  assert.equal(r.category, 'logistique');
});

test('règle 2 : balise déclarant un navire militaire', () => {
  const r = run(vessel({ vesselType: 'other', selfReportedShiptype: 'MILITARY_OPS' }));
  assert.equal(r.category, 'etat');
  assert.equal(r.confidence, 'moyenne');
});

test('règles 3 et 4 : pêche active selon le nombre d’épisodes', () => {
  const r3 = run(vessel(), [ev(), ev(), ev()]);
  assert.equal(r3.category, 'peche_active');
  assert.equal(r3.confidence, 'haute');
  assert.equal(r3.reasons[0], 'Navire de pêche : 3 épisodes de pêche détectés (27 h) dans la zone de Kerguelen.');
  const r1 = run(vessel(), [ev()]);
  assert.equal(r1.confidence, 'moyenne');
  assert.equal(r1.reasons[0], 'Navire de pêche : 1 épisode de pêche détecté (9 h) dans la zone de Kerguelen.');
});

test('plusieurs zones et élision devant une voyelle', () => {
  assert.match(run(vessel(), [ev({ zone: 'kerguelen' }), ev({ zone: 'europa' })]).reasons[0], /dans les zones de Kerguelen et Europa\.$/);
  assert.match(run(vessel(), [ev({ zone: 'europa' })]).reasons[0], /dans la zone d'Europa\.$/);
});

test('règle 5 : navire de pêche sans épisode = transit', () => {
  const r = run(vessel());
  assert.equal(r.category, 'peche_transit');
  assert.equal(r.confidence, 'moyenne');
});

test('règle 6 : transporteur ayant rencontré un pêcheur', () => {
  const r = run(vessel({ vesselType: 'carrier' }), [ev({ type: 'encounter', otherVesselName: 'PECHEUR', otherVesselType: 'fishing' })]);
  assert.equal(r.category, 'transbordement');
  assert.equal(r.reasons[0], 'Transporteur frigorifique ayant rencontré en mer le navire de pêche PECHEUR (21 nov.).');
});

test('règle 6 : transporteur sans rencontre de pêcheur = indéterminé', () => {
  const r = run(vessel({ vesselType: 'carrier' }), [ev({ type: 'encounter', otherVesselType: 'cargo' })]);
  assert.equal(r.category, 'indetermine');
});

test('règle 7 : recherche et sismique', () => {
  assert.equal(run(vessel({ vesselType: 'research' })).category, 'recherche');
  assert.equal(run(vessel({ vesselType: 'seismic_vessel' })).category, 'recherche');
});

test('règle 8 : cargo avec escale = logistique', () => {
  const r = run(vessel({ vesselType: 'cargo' }), [ev({ type: 'port_visit', anchorage: 'PORT-AUX-FRANCAIS' })]);
  assert.equal(r.category, 'logistique');
  assert.match(r.reasons[0], /^Cargo ayant fait escale à PORT-AUX-FRANCAIS \(21 nov\.\)/);
});

test('règle 9 : cargo sans escale = commerce, confiance selon la durée', () => {
  assert.equal(run(vessel({ vesselType: 'tanker', presenceHours: 20 })).confidence, 'moyenne');
  const r = run(vessel({ vesselType: 'tanker', presenceHours: 4 }));
  assert.equal(r.category, 'commerce');
  assert.equal(r.confidence, 'faible');
  assert.equal(r.reasons[0], 'Pétrolier sans escale : passage de 4 h dans la zone de Kerguelen.');
});

test('règle 10 : type inconnu', () => {
  const r = run(vessel({ vesselType: null }));
  assert.equal(r.category, 'indetermine');
  assert.equal(r.confidence, 'faible');
  assert.match(r.reasons[0], /^Type inconnu/);
});

test('signal : balise coupée', () => {
  const r = run(vessel(), [ev({ type: 'gap', durationHours: 18 })]);
  assert.deepEqual(r.alerts, [{ type: 'gap', text: 'Balise coupée pendant 18 h dans la zone de Kerguelen (21 nov.).' }]);
});

test('signal : rencontre en mer, partenaire inconnu', () => {
  const r = run(vessel(), [ev({ type: 'encounter' })]);
  assert.deepEqual(r.alerts.map((a) => a.text), ['Rencontre en mer avec un navire non identifié (21 nov.).']);
});

test('signal : pêche apparente d’un navire étranger seulement', () => {
  const foreign = run(vessel({ flag: 'XXX' }), [ev()]);
  assert.ok(foreign.alerts.some((a) => a.type === 'foreign_fishing' && /ne prouve pas une infraction/.test(a.text)));
  assert.ok(!run(vessel({ flag: 'FRA' }), [ev()]).alerts.some((a) => a.type === 'foreign_fishing'));
  assert.ok(!run(vessel({ flag: 'XXX' })).alerts.some((a) => a.type === 'foreign_fishing'));
  assert.ok(!run(vessel({ flag: null }), [ev()]).alerts.some((a) => a.type === 'foreign_fishing'));
});

test('n’utilise que les événements du navire classé', () => {
  const r = run(vessel(), [ev({ vesselId: 'autre' }), ev({ vesselId: 'autre', type: 'gap' })]);
  assert.equal(r.category, 'peche_transit');
  assert.deepEqual(r.alerts, []);
});
```

- [ ] **Step 2: Lancer les tests et vérifier qu'ils échouent**

Run: `node --test test/classify.test.mjs`
Expected: FAIL (`Cannot find module '../scripts/lib/classify.mjs'`).

- [ ] **Step 3: Implémenter `scripts/lib/classify.mjs`**

```js
import { fmtDate, fmtHours, listFr, plural } from '../../site/js/format.js';
import { vesselTypeLabel } from '../../site/js/categories.js';

const STATE_SHIPTYPE = /MILITARY|LAW_ENFORCEMENT|NAVY|GOVERNMENT|COAST_GUARD/i;
const FREIGHT = new Set(['cargo', 'tanker', 'passenger', 'bunker']);
const RESEARCH = new Set(['research', 'seismic_vessel']);

const de = (name) => (/^[aeiouyàâéèêîôû]/i.test(name) ? `d'${name}` : `de ${name}`);

function zonePhrase(keys, zoneNames) {
  const names = [...new Set(keys)].map((k) => zoneNames[k] ?? k);
  if (names.length === 0) return 'la zone';
  if (names.length === 1) return `la zone ${de(names[0])}`;
  return `les zones de ${listFr(names)}`;
}

const sumHours = (events) => events.reduce((total, e) => total + (e.durationHours ?? 0), 0);

function findKnown(vessel, knownVessels) {
  const same = (a, b) => a != null && b != null && String(a) === String(b);
  return knownVessels.find((k) => same(k.mmsi, vessel.mmsi) || same(k.imo, vessel.imo)) ?? null;
}

function decide(vessel, own, knownVessels, zoneNames) {
  const known = findKnown(vessel, knownVessels);
  if (known) {
    return { category: known.category, confidence: 'haute', reasons: [`Navire répertorié : ${known.name}, ${known.operator}.`] };
  }
  if (STATE_SHIPTYPE.test(vessel.selfReportedShiptype ?? '')) {
    return { category: 'etat', confidence: 'moyenne', reasons: ["Sa balise AIS le déclare comme navire militaire ou d'autorité publique."] };
  }
  const type = vessel.vesselType;
  if (type === 'fishing') {
    const fishing = own.filter((e) => e.type === 'fishing');
    if (fishing.length > 0) {
      const n = fishing.length;
      return {
        category: 'peche_active',
        confidence: n >= 3 ? 'haute' : 'moyenne',
        reasons: [`Navire de pêche : ${n} ${plural(n, 'épisode', 'épisodes')} de pêche ${plural(n, 'détecté', 'détectés')} (${fmtHours(sumHours(fishing))}) dans ${zonePhrase(fishing.map((e) => e.zone), zoneNames)}.`],
      };
    }
    return { category: 'peche_transit', confidence: 'moyenne', reasons: ['Navire de pêche sans activité de pêche détectée dans la zone : probablement en transit.'] };
  }
  if (type === 'carrier') {
    const meeting = own.find((e) => e.type === 'encounter' && e.otherVesselType === 'fishing');
    if (meeting) {
      return {
        category: 'transbordement',
        confidence: 'moyenne',
        reasons: [`Transporteur frigorifique ayant rencontré en mer le navire de pêche ${meeting.otherVesselName ?? 'non identifié'} (${fmtDate(meeting.start)}).`],
      };
    }
  }
  if (RESEARCH.has(type)) {
    return { category: 'recherche', confidence: 'moyenne', reasons: [`${vesselTypeLabel(type)} : présence liée à des travaux scientifiques ou de prospection.`] };
  }
  if (FREIGHT.has(type)) {
    const port = own.find((e) => e.type === 'port_visit');
    if (port) {
      return {
        category: 'logistique',
        confidence: 'moyenne',
        reasons: [`${vesselTypeLabel(type)} ayant fait escale${port.anchorage ? ` à ${port.anchorage}` : ''} (${fmtDate(port.start)}) : desserte probable d'une base.`],
      };
    }
    const hours = vessel.presenceHours ?? 0;
    return {
      category: 'commerce',
      confidence: hours < 6 ? 'faible' : 'moyenne',
      reasons: [`${vesselTypeLabel(type)} sans escale : passage de ${fmtHours(hours)} dans ${zonePhrase(vessel.zones ?? [], zoneNames)}.`],
    };
  }
  return { category: 'indetermine', confidence: 'faible', reasons: [`${vesselTypeLabel(type)} : pas assez d'indices pour déduire la raison de sa présence.`] };
}

function alertsFor(vessel, own, zoneNames) {
  const alerts = [];
  for (const e of own) {
    if (e.type === 'gap') {
      alerts.push({ type: 'gap', text: `Balise coupée pendant ${fmtHours(e.durationHours)} dans ${zonePhrase([e.zone], zoneNames)} (${fmtDate(e.start)}).` });
    }
    if (e.type === 'encounter') {
      alerts.push({ type: 'encounter', text: `Rencontre en mer avec ${e.otherVesselName ?? 'un navire non identifié'} (${fmtDate(e.start)}).` });
    }
  }
  const fished = own.some((e) => e.type === 'fishing');
  if (vessel.vesselType === 'fishing' && fished && vessel.flag && vessel.flag !== 'FRA') {
    alerts.push({
      type: 'foreign_fishing',
      text: `Pêche apparente d'un navire étranger (pavillon ${vessel.flag}) dans une zone française : à vérifier, cela ne prouve pas une infraction.`,
    });
  }
  return alerts;
}

export function classify(vessel, events, { knownVessels = [], zoneNames = {} } = {}) {
  const own = events.filter((e) => e.vesselId === vessel.id);
  return { ...decide(vessel, own, knownVessels, zoneNames), alerts: alertsFor(vessel, own, zoneNames) };
}
```

- [ ] **Step 4: Lancer les tests et vérifier qu'ils passent**

Run: `node --test test/classify.test.mjs`
Expected: PASS (16 tests).

- [ ] **Step 5: Commit**

```bash
git add scripts/lib/classify.mjs test/classify.test.mjs
git commit -m "Ajoute les règles de raison probable et les signaux d'attention"
```

---

### Task 3: Validation de `latest.json`

**Files:**
- Create: `scripts/lib/validate.mjs`
- Test: `test/validate.test.mjs`

**Interfaces:**
- Consumes: `CATEGORY_KEYS`, `CONFIDENCES`, `EVENT_TYPE_KEYS`, `ALERT_TYPES` (Task 1).
- Produces: `validateDataset(data) → string[]` (vide si le fichier est valide) et `assertValid(data) → data` (lève une `Error` qui liste les problèmes).

- [ ] **Step 1: Écrire les tests (ils échouent)**

`test/validate.test.mjs` :
```js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validateDataset, assertValid } from '../scripts/lib/validate.mjs';

function dataset() {
  return {
    meta: {
      generatedAt: '2026-12-14T06:00:00Z', dataStart: '2026-11-10', dataEnd: '2026-12-10', demo: false, source: 'Global Fishing Watch',
      zones: [{ key: 'kerguelen', name: 'Kerguelen', district: 'kerguelen', label: [69.5, -49.3], note: null, approximate: false }],
      districts: [{ key: 'kerguelen', name: 'Kerguelen' }],
    },
    vessels: [{
      id: 'v1', name: 'TEST', flag: 'FRA', mmsi: '1', imo: null, callsign: null, vesselType: 'fishing', gearType: null,
      owner: null, authorizations: [], zones: ['kerguelen'], presenceHours: 12, firstSeen: '2026-11-20', lastSeen: '2026-11-21',
      gfwUrl: 'https://globalfishingwatch.org', category: 'peche_active', confidence: 'haute', reasons: ['raison'], alerts: [],
    }],
    events: [{
      id: 'e1', vesselId: 'v1', type: 'fishing', start: '2026-11-21T10:00:00Z', end: '2026-11-21T19:00:00Z',
      lat: -49.2, lon: 69.8, zone: 'kerguelen', durationHours: 9, otherVesselId: null, otherVesselName: null, anchorage: null,
    }],
    density: [[69.75, -49.25, 120]],
  };
}

test('un jeu de données correct est accepté', () => {
  assert.deepEqual(validateDataset(dataset()), []);
});

test('un jeu sans navire ni événement est valide', () => {
  const d = dataset();
  d.vessels = []; d.events = []; d.density = [];
  assert.deepEqual(validateDataset(d), []);
});

test('détecte une catégorie inconnue', () => {
  const d = dataset(); d.vessels[0].category = 'pirate';
  assert.match(validateDataset(d).join('\n'), /category inconnue/);
});

test('détecte un événement rattaché à un navire inconnu', () => {
  const d = dataset(); d.events[0].vesselId = 'fantome';
  assert.match(validateDataset(d).join('\n'), /vesselId inconnu/);
});

test('détecte des coordonnées impossibles', () => {
  const d = dataset(); d.events[0].lat = 125;
  assert.match(validateDataset(d).join('\n'), /coordonnées invalides/);
});

test('détecte un identifiant de navire en double', () => {
  const d = dataset(); d.vessels.push({ ...d.vessels[0] });
  assert.match(validateDataset(d).join('\n'), /en double/);
});

test('détecte un pavillon mal formé et une zone inconnue', () => {
  const d = dataset(); d.vessels[0].flag = 'fr'; d.vessels[0].zones = ['lune'];
  const errors = validateDataset(d).join('\n');
  assert.match(errors, /flag invalide/);
  assert.match(errors, /zones invalide/);
});

test('détecte une densité mal formée', () => {
  const d = dataset(); d.density = [[1, 2]];
  assert.match(validateDataset(d).join('\n'), /density invalide/);
});

test('assertValid lève une erreur explicite', () => {
  const d = dataset(); d.meta.demo = 'non';
  assert.throws(() => assertValid(d), /Jeu de données invalide[\s\S]*meta\.demo/);
  assert.equal(assertValid(dataset()).meta.source, 'Global Fishing Watch');
});
```

- [ ] **Step 2: Lancer les tests et vérifier qu'ils échouent**

Run: `node --test test/validate.test.mjs`
Expected: FAIL (module introuvable).

- [ ] **Step 3: Implémenter `scripts/lib/validate.mjs`**

```js
import { ALERT_TYPES, CATEGORY_KEYS, CONFIDENCES, EVENT_TYPE_KEYS } from '../../site/js/categories.js';

const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;
const isIso = (v) => typeof v === 'string' && !Number.isNaN(Date.parse(v));
const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
const isStrOrNull = (v) => v === null || typeof v === 'string';

export function validateDataset(data) {
  const errors = [];
  const err = (message) => { if (errors.length < 25) errors.push(message); };
  if (!data || typeof data !== 'object') return ['Le jeu de données doit être un objet'];
  const { meta, vessels, events, density } = data;

  if (!meta || typeof meta !== 'object') err('meta manquant');
  else {
    if (!isIso(meta.generatedAt)) err('meta.generatedAt invalide');
    if (!ISO_DAY.test(meta.dataStart ?? '')) err('meta.dataStart invalide');
    if (!ISO_DAY.test(meta.dataEnd ?? '')) err('meta.dataEnd invalide');
    if (typeof meta.demo !== 'boolean') err('meta.demo doit être un booléen');
    if (!Array.isArray(meta.zones) || meta.zones.length === 0) err('meta.zones vide');
    if (!Array.isArray(meta.districts) || meta.districts.length === 0) err('meta.districts vide');
  }

  const zoneKeys = new Set((meta?.zones ?? []).map((z) => z.key));
  const ids = new Set();
  if (!Array.isArray(vessels)) err('vessels doit être un tableau');
  else vessels.forEach((v, i) => {
    const at = `vessels[${i}]`;
    if (typeof v.id !== 'string' || !v.id) err(`${at}.id manquant`);
    else if (ids.has(v.id)) err(`${at}.id en double : ${v.id}`);
    else ids.add(v.id);
    if (!isStrOrNull(v.name)) err(`${at}.name invalide`);
    if (v.flag !== null && !/^[A-Z]{3}$/.test(v.flag ?? '')) err(`${at}.flag invalide`);
    if (!Array.isArray(v.zones) || v.zones.length === 0 || v.zones.some((z) => !zoneKeys.has(z))) err(`${at}.zones invalide`);
    if (!isNum(v.presenceHours) || v.presenceHours < 0) err(`${at}.presenceHours invalide`);
    if (!CATEGORY_KEYS.includes(v.category)) err(`${at}.category inconnue : ${v.category}`);
    if (!CONFIDENCES.includes(v.confidence)) err(`${at}.confidence inconnue : ${v.confidence}`);
    if (!Array.isArray(v.reasons) || v.reasons.length === 0 || v.reasons.some((r) => typeof r !== 'string')) err(`${at}.reasons invalide`);
    if (!Array.isArray(v.alerts) || v.alerts.some((a) => !ALERT_TYPES.includes(a?.type) || typeof a?.text !== 'string')) err(`${at}.alerts invalide`);
    if (!Array.isArray(v.authorizations)) err(`${at}.authorizations invalide`);
  });

  if (!Array.isArray(events)) err('events doit être un tableau');
  else events.forEach((e, i) => {
    const at = `events[${i}]`;
    if (typeof e.id !== 'string' || !e.id) err(`${at}.id manquant`);
    if (!ids.has(e.vesselId)) err(`${at}.vesselId inconnu : ${e.vesselId}`);
    if (!EVENT_TYPE_KEYS.includes(e.type)) err(`${at}.type inconnu : ${e.type}`);
    if (!isNum(e.lat) || e.lat < -90 || e.lat > 90 || !isNum(e.lon) || e.lon < -180 || e.lon > 180) err(`${at} coordonnées invalides`);
    if (!zoneKeys.has(e.zone)) err(`${at}.zone inconnue : ${e.zone}`);
    if (!isIso(e.start)) err(`${at}.start invalide`);
    if (e.durationHours !== null && (!isNum(e.durationHours) || e.durationHours < 0)) err(`${at}.durationHours invalide`);
  });

  if (!Array.isArray(density) || density.some((c) => !Array.isArray(c) || c.length !== 3 || !c.every(isNum))) err('density invalide');
  return errors;
}

export function assertValid(data) {
  const errors = validateDataset(data);
  if (errors.length > 0) throw new Error(`Jeu de données invalide :\n- ${errors.join('\n- ')}`);
  return data;
}
```

- [ ] **Step 4: Lancer les tests et vérifier qu'ils passent**

Run: `node --test test/validate.test.mjs`
Expected: PASS (9 tests).

- [ ] **Step 5: Commit**

```bash
git add scripts/lib/validate.mjs test/validate.test.mjs
git commit -m "Valide la forme des données avant toute écriture"
```

---

### Task 4: Normalisation des réponses de l'API

**Files:**
- Create: `scripts/lib/normalize.mjs`, `test/fixtures/report-flat.json`, `test/fixtures/report-nested.json`, `test/fixtures/events.json`, `test/fixtures/identity.json`
- Test: `test/normalize.test.mjs`

**Interfaces:**
- Produces:
  - `flattenReportEntries(json) → object[]`
  - `normalizePresenceRow(row, zoneKey) → { vesselId, zone, date, hours, name, flag, mmsi, imo, callsign, vesselType, gearType } | null`
  - `densityCells(rows, cellSize = 0.5) → [lon, lat, hours][]`
  - `normalizeEvents(rawEvents, zoneKey) → { events: Event[], stubs: { id, name, flag, mmsi, vesselType }[] }`, où `Event = { id, vesselId, type, start, end, lat, lon, zone, durationHours, otherVesselId, otherVesselName, otherVesselType, anchorage }`
  - `normalizeIdentity(entry) → { ids: string[], name, flag, imo, callsign, selfReportedShiptype, vesselType, gearType, owner, authorizations: string[] }`

Formats bruts d'après la documentation de l'API, à confirmer au premier appel réel (Task 13) :
- Rapport 4Wings : `entries[]` avec `vesselId`, `shipName`, `flag`, `mmsi`, `imo`, `callsign`, `vesselType`, `geartype`, `date`, `hours`, `lat`, `lon`.
- Événements : `entries[]` avec :
  - `id`, `type`, `start`, `end` ;
  - `position.{lat,lon}`, parfois en chaînes ;
  - `vessel.{id,name,flag,ssvid,type}` ;
  - `encounter.vessel`, `gap.durationHours` et `port_visit.startAnchorage.name`.
- Identités : `entries[]` avec :
  - `selfReportedInfo`, objet ou tableau ;
  - `registryInfo[]` ;
  - `combinedSourcesInfo[].shiptypes|geartypes` ;
  - `registryOwners[]` et `registryPublicAuthorizations[]`.

- [ ] **Step 1: Créer les fixtures**

`test/fixtures/report-flat.json` :
```json
{
  "entries": [
    { "vesselId": "a", "shipName": "ALPHA", "flag": "ESP", "mmsi": "224000001", "imo": "", "callsign": "EA1", "vesselType": "FISHING", "geartype": "SET_LONGLINES", "date": "2026-11-20", "hours": 12.5 },
    { "vesselId": "a", "shipName": "ALPHA", "flag": "ESP", "mmsi": "224000001", "imo": "", "callsign": "EA1", "vesselType": "FISHING", "geartype": "SET_LONGLINES", "date": "2026-11-21", "hours": 3 },
    { "vessel_id": "b", "shipName": "BRAVO", "flag": "FRA", "vessel_type": "CARGO", "date": "2026-11-21", "hours": 4 },
    { "shipName": "SANS ID", "hours": 1 }
  ],
  "limit": 0, "metadata": {}, "nextOffset": 0, "offset": 0, "total": 4
}
```

`test/fixtures/report-nested.json` :
```json
{
  "entries": [
    {
      "public-global-presence:v3.0": [
        { "vesselId": "a", "shipName": "ALPHA", "flag": "ESP", "mmsi": "224000001", "imo": "", "callsign": "EA1", "vesselType": "FISHING", "geartype": "SET_LONGLINES", "date": "2026-11-20", "hours": 12.5 },
        { "vesselId": "a", "shipName": "ALPHA", "flag": "ESP", "mmsi": "224000001", "imo": "", "callsign": "EA1", "vesselType": "FISHING", "geartype": "SET_LONGLINES", "date": "2026-11-21", "hours": 3 },
        { "vessel_id": "b", "shipName": "BRAVO", "flag": "FRA", "vessel_type": "CARGO", "date": "2026-11-21", "hours": 4 },
        { "shipName": "SANS ID", "hours": 1 }
      ]
    }
  ]
}
```

`test/fixtures/events.json` :
```json
[
  { "id": "f1", "type": "fishing", "start": "2026-11-21T10:00:00.000Z", "end": "2026-11-21T19:00:00.000Z", "position": { "lat": "-49.21", "lon": "69.8" }, "vessel": { "id": "a", "name": "ALPHA", "flag": "ESP", "ssvid": "224000001", "type": "fishing" } },
  { "id": "n1", "type": "encounter", "start": "2026-11-22T02:00:00.000Z", "end": "2026-11-22T06:00:00.000Z", "position": { "lat": -48.9, "lon": 70.4 }, "vessel": { "id": "a", "name": "ALPHA", "flag": "ESP", "ssvid": "224000001", "type": "fishing" }, "encounter": { "vessel": { "id": "c", "name": "CHARLIE", "flag": "PAN", "ssvid": "351000001", "type": "carrier" } } },
  { "id": "g1", "type": "gap", "start": "2026-11-23T00:00:00.000Z", "end": "2026-11-23T20:00:00.000Z", "position": { "lat": -49.5, "lon": 71 }, "vessel": { "id": "a", "name": "ALPHA", "flag": "ESP", "ssvid": "224000001", "type": "fishing" }, "gap": { "durationHours": 18 } },
  { "id": "p1", "type": "port_visit", "start": "2026-11-24T08:00:00.000Z", "end": "2026-11-25T08:00:00.000Z", "position": { "lat": -49.35, "lon": 70.22 }, "vessel": { "id": "b", "name": "BRAVO", "flag": "FRA", "ssvid": "227000002", "type": "cargo" }, "port_visit": { "startAnchorage": { "name": "PORT-AUX-FRANCAIS" } } },
  { "id": "x1", "type": "fishing", "start": "2026-11-21T10:00:00.000Z", "end": "2026-11-21T11:00:00.000Z", "position": { "lat": "abc", "lon": "69" }, "vessel": { "id": "a" } },
  { "id": "x2", "type": "loitering", "start": "2026-11-21T10:00:00.000Z", "end": "2026-11-21T11:00:00.000Z", "position": { "lat": "125.2089", "lon": "12.1" }, "vessel": { "id": "a" } },
  { "id": "x3", "type": "longline", "start": "2026-11-21T10:00:00.000Z", "end": "2026-11-21T11:00:00.000Z", "position": { "lat": -49, "lon": 69 }, "vessel": { "id": "a" } },
  { "id": "x4", "type": "fishing", "start": "2026-11-21T10:00:00.000Z", "end": "2026-11-21T11:00:00.000Z", "position": { "lat": -49, "lon": 69 } }
]
```

`test/fixtures/identity.json` :
```json
{
  "entries": [
    {
      "dataset": "public-global-vessel-identity:latest",
      "selfReportedInfo": [
        { "id": "a", "ssvid": "224000001", "shipname": "ALPHA", "flag": "ESP", "callsign": "EA1", "imo": null, "shiptype": "FISHING", "transmissionDateTo": "2026-12-01T00:00:00Z" },
        { "id": "a-old", "ssvid": "224000001", "shipname": "ALPHA VIEJO", "flag": "ESP", "callsign": "EA0", "imo": null, "shiptype": "FISHING", "transmissionDateTo": "2020-01-01T00:00:00Z" }
      ],
      "registryInfo": [{ "shipname": "ALPHA", "flag": "ESP", "imo": "9100001", "callsign": "EA1", "latestVesselInfo": true }],
      "combinedSourcesInfo": [{
        "shiptypes": [{ "name": "OTHER", "yearTo": "2020" }, { "name": "FISHING", "yearTo": "2026" }],
        "geartypes": [{ "name": "SET_LONGLINES", "yearTo": "2026" }]
      }],
      "registryOwners": [
        { "name": "ANCIEN ARMATEUR", "dateTo": "2019-01-01T00:00:00Z" },
        { "name": "ARMADORA ALPHA SL", "dateTo": "2026-11-01T00:00:00Z" }
      ],
      "registryPublicAuthorizations": [{ "sourceCode": "IOTC" }, { "sourceCode": "CCAMLR" }, { "sourceCode": "IOTC" }]
    },
    {
      "dataset": "public-global-vessel-identity:latest",
      "selfReportedInfo": { "id": "m", "ssvid": "227000009", "shipname": "MARINE", "flag": "FRA", "callsign": "FA1", "imo": null, "shiptype": "MILITARY_OPS" }
    }
  ]
}
```

- [ ] **Step 2: Écrire les tests (ils échouent)**

`test/normalize.test.mjs` :
```js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { flattenReportEntries, normalizePresenceRow, densityCells, normalizeEvents, normalizeIdentity } from '../scripts/lib/normalize.mjs';

const fixture = (name) => JSON.parse(readFileSync(new URL(`./fixtures/${name}`, import.meta.url), 'utf8'));

test('aplatit les rapports plats et imbriqués de la même façon', () => {
  const flat = flattenReportEntries(fixture('report-flat.json'));
  const nested = flattenReportEntries(fixture('report-nested.json'));
  assert.equal(flat.length, 4);
  assert.deepEqual(nested, flat);
  assert.deepEqual(flattenReportEntries(null), []);
});

test('normalise une ligne de présence', () => {
  const [first, , third, noId] = flattenReportEntries(fixture('report-flat.json'));
  assert.deepEqual(normalizePresenceRow(first, 'kerguelen'), {
    vesselId: 'a', zone: 'kerguelen', date: '2026-11-20', hours: 12.5, name: 'ALPHA', flag: 'ESP',
    mmsi: '224000001', imo: null, callsign: 'EA1', vesselType: 'fishing', gearType: 'set_longlines',
  });
  assert.equal(normalizePresenceRow(third, 'kerguelen').vesselType, 'cargo');
  assert.equal(normalizePresenceRow(third, 'kerguelen').vesselId, 'b');
  assert.equal(normalizePresenceRow(noId, 'kerguelen'), null);
});

test('agrège la densité en cellules de 0,5°', () => {
  const rows = [{ lat: -49.2, lon: 69.7, hours: 2 }, { lat: '-49.1', lon: 69.9, hours: 3 }, { lat: 'x', lon: 1, hours: 1 }];
  assert.deepEqual(densityCells(rows), [[69.75, -49.25, 5]]);
});

test('remet à l’échelle une densité exprimée en dixièmes de degré', () => {
  assert.deepEqual(densityCells([{ lat: -492, lon: 697, hours: 2 }]), [[69.75, -49.25, 2]]);
});

test('normalise les événements et ignore les invalides', () => {
  const { events, stubs } = normalizeEvents(fixture('events.json'), 'kerguelen');
  assert.deepEqual(events.map((e) => e.id), ['f1', 'n1', 'n1~2', 'g1', 'p1']);
  const fishing = events[0];
  assert.equal(fishing.lat, -49.21);
  assert.equal(fishing.durationHours, 9);
  assert.equal(fishing.zone, 'kerguelen');
  const [meet, mirror] = [events[1], events[2]];
  assert.equal(meet.otherVesselId, 'c');
  assert.equal(meet.otherVesselType, 'carrier');
  assert.equal(mirror.vesselId, 'c');
  assert.equal(mirror.otherVesselName, 'ALPHA');
  assert.equal(mirror.otherVesselType, 'fishing');
  assert.equal(events[3].durationHours, 18);
  assert.equal(events[4].anchorage, 'PORT-AUX-FRANCAIS');
  assert.deepEqual([...new Set(stubs.map((s) => s.id))].sort(), ['a', 'b', 'c']);
  assert.deepEqual(stubs.find((s) => s.id === 'c'), { id: 'c', name: 'CHARLIE', flag: 'PAN', mmsi: '351000001', vesselType: 'carrier' });
});

test('normalise une identité complète', () => {
  const [full] = fixture('identity.json').entries;
  assert.deepEqual(normalizeIdentity(full), {
    ids: ['a', 'a-old'], name: 'ALPHA', flag: 'ESP', imo: '9100001', callsign: 'EA1', selfReportedShiptype: 'FISHING',
    vesselType: 'fishing', gearType: 'set_longlines', owner: 'ARMADORA ALPHA SL', authorizations: ['CCAMLR', 'IOTC'],
  });
});

test('normalise une identité minimale (selfReportedInfo en objet)', () => {
  const [, minimal] = fixture('identity.json').entries;
  const idt = normalizeIdentity(minimal);
  assert.deepEqual(idt.ids, ['m']);
  assert.equal(idt.selfReportedShiptype, 'MILITARY_OPS');
  assert.equal(idt.owner, null);
  assert.deepEqual(idt.authorizations, []);
  assert.equal(idt.vesselType, null);
});
```

- [ ] **Step 3: Lancer les tests et vérifier qu'ils échouent**

Run: `node --test test/normalize.test.mjs`
Expected: FAIL (module introuvable).

- [ ] **Step 4: Implémenter `scripts/lib/normalize.mjs`**

```js
const lower = (v) => (typeof v === 'string' && v ? v.toLowerCase() : null);
const str = (v) => (v === null || v === undefined || v === '' ? null : String(v));
const num = (v) => {
  const n = typeof v === 'number' ? v : Number.parseFloat(v);
  return Number.isFinite(n) ? n : null;
};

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
    const gapHours = num(raw.gap?.durationHours);
    const base = {
      type,
      start: str(raw.start),
      end: str(raw.end),
      lat,
      lon,
      zone,
      durationHours: type === 'gap' && gapHours !== null ? gapHours : hoursBetween(raw.start, raw.end),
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
    authorizations: [...new Set((entry?.registryPublicAuthorizations ?? []).map((a) => str(a?.sourceCode)).filter(Boolean))].sort(),
  };
}
```

- [ ] **Step 5: Lancer les tests et vérifier qu'ils passent**

Run: `node --test test/normalize.test.mjs`
Expected: PASS (7 tests).

- [ ] **Step 6: Commit**

```bash
git add scripts/lib/normalize.mjs test/normalize.test.mjs test/fixtures
git commit -m "Normalise les réponses de Global Fishing Watch"
```

---

### Task 5: Assemblage du jeu de données

**Files:**
- Create: `scripts/lib/assemble.mjs`
- Test: `test/assemble.test.mjs`

**Interfaces:**
- Consumes: `classify` (Task 2) et les formes produites par Task 4.
- Produces: `assembleDataset({ zones, districts, window: {start, end}, generatedAt, demo = false, presenceRows = [], events = [], stubs = [], identities = [], density = [], knownVessels = [] }) → latest.json`. La forme suit la spec §5, avec en plus `meta.districts` et les champs `otherVesselName` et `anchorage` sur les événements.

- [ ] **Step 1: Écrire les tests (ils échouent)**

`test/assemble.test.mjs` :
```js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { assembleDataset } from '../scripts/lib/assemble.mjs';
import { validateDataset } from '../scripts/lib/validate.mjs';

const zones = [
  { key: 'kerguelen', name: 'Kerguelen', district: 'kerguelen', regionId: 8387, label: [69.5, -49.3], note: null },
  { key: 'adelie', name: 'Terre Adélie', district: 'adelie', regionId: null, label: [140, -66.66], note: 'approx', polygon: [[[136, -60], [142, -60], [142, -67.5], [136, -60]]] },
];
const districts = [{ key: 'kerguelen', name: 'Kerguelen' }, { key: 'adelie', name: 'Terre Adélie' }];
const presence = (o) => ({ vesselId: 'a', zone: 'kerguelen', date: '2026-11-20', hours: 12.5, name: 'ALPHA', flag: 'ESP', mmsi: '224000001', imo: null, callsign: null, vesselType: 'fishing', gearType: 'set_longlines', ...o });
const event = (o) => ({ id: 'f1', vesselId: 'a', type: 'fishing', start: '2026-11-21T10:00:00Z', end: '2026-11-21T19:00:00Z', lat: -49.2, lon: 69.8, zone: 'kerguelen', durationHours: 9, otherVesselId: null, otherVesselName: null, otherVesselType: null, anchorage: null, ...o });

function build(overrides = {}) {
  return assembleDataset({
    zones, districts, window: { start: '2026-11-10', end: '2026-12-10' }, generatedAt: '2026-12-14T06:00:00Z',
    presenceRows: [presence(), presence({ date: '2026-11-21', hours: 3 })],
    events: [
      event(),
      event(),
      event({ id: 'n1', type: 'encounter', start: '2026-11-22T02:00:00Z', otherVesselId: 'c', otherVesselName: 'CHARLIE', otherVesselType: 'carrier' }),
      event({ id: 'n1~2', vesselId: 'c', type: 'encounter', start: '2026-11-22T02:00:00Z', otherVesselId: 'a', otherVesselName: 'ALPHA', otherVesselType: 'fishing' }),
    ],
    stubs: [
      { id: 'a', name: 'ALPHA', flag: 'ESP', mmsi: '224000001', vesselType: 'fishing' },
      { id: 'c', name: null, flag: 'P4', mmsi: '351000001', vesselType: 'carrier' },
    ],
    identities: [{ ids: ['a'], name: 'ALPHA', flag: 'ESP', imo: '9100001', callsign: 'EA1', selfReportedShiptype: 'FISHING', vesselType: 'fishing', gearType: 'set_longlines', owner: 'ARMADORA ALPHA SL', authorizations: ['IOTC'] }],
    density: [[69.75, -49.25, 15.5]],
    ...overrides,
  });
}

test('produit un jeu de données valide', () => {
  assert.deepEqual(validateDataset(build()), []);
});

test('agrège la présence d’un navire sur plusieurs jours', () => {
  const a = build().vessels.find((v) => v.id === 'a');
  assert.equal(a.presenceHours, 15.5);
  assert.equal(a.firstSeen, '2026-11-20');
  assert.equal(a.lastSeen, '2026-11-22');
  assert.equal(a.owner, 'ARMADORA ALPHA SL');
  assert.equal(a.imo, '9100001');
  assert.deepEqual(a.authorizations, ['IOTC']);
  assert.equal(a.category, 'peche_active');
  assert.equal(a.gfwUrl, 'https://globalfishingwatch.org/map/fishing-activity/default-public/vessel/a');
  assert.ok(!('selfReportedShiptype' in a));
});

test('crée un navire connu seulement par un événement, sans identité', () => {
  const c = build().vessels.find((v) => v.id === 'c');
  assert.equal(c.presenceHours, 0);
  assert.deepEqual(c.zones, ['kerguelen']);
  assert.equal(c.name, null);
  assert.equal(c.flag, null);
  assert.equal(c.category, 'transbordement');
  assert.deepEqual(c.authorizations, []);
});

test('élimine les événements en double', () => {
  assert.deepEqual(build().events.map((e) => e.id), ['f1', 'n1', 'n1~2']);
});

test('les événements publiés n’exposent pas le type du partenaire', () => {
  assert.ok(!('otherVesselType' in build().events[0]));
});

test('remplit les métadonnées', () => {
  const { meta } = build();
  assert.equal(meta.dataStart, '2026-11-10');
  assert.equal(meta.demo, false);
  assert.deepEqual(meta.zones.map((z) => [z.key, z.approximate]), [['kerguelen', false], ['adelie', true]]);
  assert.deepEqual(meta.districts, districts);
});

test('applique les navires connus', () => {
  const data = build({ knownVessels: [{ name: 'CHARLIE', mmsi: '351000001', imo: null, category: 'etat', operator: 'Test', source: 'https://example.org' }] });
  assert.equal(data.vessels.find((v) => v.id === 'c').category, 'etat');
});
```

- [ ] **Step 2: Lancer les tests et vérifier qu'ils échouent**

Run: `node --test test/assemble.test.mjs`
Expected: FAIL (module introuvable).

- [ ] **Step 3: Implémenter `scripts/lib/assemble.mjs`**

```js
import { classify } from './classify.mjs';

const GFW_VESSEL_URL = 'https://globalfishingwatch.org/map/fishing-activity/default-public/vessel/';
const IDENTITY_FIELDS = ['name', 'flag', 'mmsi', 'imo', 'callsign', 'vesselType', 'gearType'];

function emptyVessel(id) {
  return {
    id, name: null, flag: null, mmsi: null, imo: null, callsign: null, vesselType: null, gearType: null,
    selfReportedShiptype: null, owner: null, authorizations: [], zones: new Set(), presenceHours: 0, days: new Set(),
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
  const outVessels = [...vessels.values()].map((v) => {
    const days = [...v.days].sort();
    const record = {
      id: v.id, name: v.name, flag: cleanFlag(v.flag), mmsi: v.mmsi, imo: v.imo, callsign: v.callsign,
      vesselType: v.vesselType, gearType: v.gearType, owner: v.owner, authorizations: v.authorizations,
      zones: [...v.zones].sort(), presenceHours: round1(v.presenceHours),
      firstSeen: days[0] ?? null, lastSeen: days[days.length - 1] ?? null,
      gfwUrl: GFW_VESSEL_URL + encodeURIComponent(v.id),
    };
    const verdict = classify({ ...record, selfReportedShiptype: v.selfReportedShiptype }, uniqueEvents, { knownVessels, zoneNames });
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
```

- [ ] **Step 4: Lancer les tests et vérifier qu'ils passent**

Run: `node --test test/assemble.test.mjs`
Expected: PASS (7 tests).

- [ ] **Step 5: Commit**

```bash
git add scripts/lib/assemble.mjs test/assemble.test.mjs
git commit -m "Assemble le jeu de données publié à partir des morceaux normalisés"
```

---

### Task 6: Client de l'API Global Fishing Watch

**Files:**
- Create: `scripts/lib/gfw-client.mjs`
- Test: `test/gfw-client.test.mjs`

**Interfaces:**
- Produces: `createClient({ token, fetchImpl, sleep, retries = 3, baseDelayMs = 10000, log, record }) → { request(method, path, { query, body }), paginate(method, path, { query, body, limit = 100, maxPages = 50 }) }`, ainsi que `GfwError` (`status`, `body`) et `GFW_BASE_URL`.
  - Les paramètres tableaux sont encodés en `nom[0]=…&nom[1]=…`, avec des crochets laissés tels quels comme dans la documentation.
  - Réessais sur 429, ≥ 500 et erreurs réseau, avec une attente de `baseDelayMs * 2^tentative`. Arrêt immédiat sur 401 et 403.
  - Si `record(method, path, json)` est fourni, il est appelé après chaque réponse réussie.

- [ ] **Step 1: Écrire les tests (ils échouent)**

`test/gfw-client.test.mjs` :
```js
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
```

- [ ] **Step 2: Lancer les tests et vérifier qu'ils échouent**

Run: `node --test test/gfw-client.test.mjs`
Expected: FAIL (module introuvable).

- [ ] **Step 3: Implémenter `scripts/lib/gfw-client.mjs`**

```js
export const GFW_BASE_URL = 'https://gateway.api.globalfishingwatch.org/v3';

export class GfwError extends Error {
  constructor(message, status, body = '') {
    super(message);
    this.name = 'GfwError';
    this.status = status;
    this.body = body;
  }
}

const defaultSleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

export function createClient({ token, fetchImpl = globalThis.fetch, sleep = defaultSleep, retries = 3, baseDelayMs = 10000, log = () => {}, record = null } = {}) {
  if (!token) throw new Error('GFW_TOKEN manquant : créez un jeton sur https://globalfishingwatch.org/our-apis/');

  function buildUrl(path, query = {}) {
    const params = new URLSearchParams();
    for (const [key, value] of Object.entries(query)) {
      if (Array.isArray(value)) value.forEach((item, i) => params.append(`${key}[${i}]`, String(item)));
      else if (value !== undefined && value !== null) params.set(key, String(value));
    }
    const url = new URL(GFW_BASE_URL + path);
    url.search = params.toString().replaceAll('%5B', '[').replaceAll('%5D', ']');
    return url;
  }

  async function request(method, path, { query, body } = {}) {
    const url = buildUrl(path, query);
    const headers = { Authorization: `Bearer ${token}` };
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    for (let attempt = 0; ; attempt++) {
      let res;
      try {
        res = await fetchImpl(url, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
      } catch (err) {
        if (attempt < retries) {
          log(`Réseau indisponible (${err.message}), nouvel essai…`);
          await sleep(baseDelayMs * 2 ** attempt);
          continue;
        }
        throw new GfwError(`Réseau indisponible pour ${method} ${path} : ${err.message}`, 0);
      }
      if (res.ok) {
        const json = await res.json();
        if (record) await record(method, path, json);
        return json;
      }
      const text = await res.text().catch(() => '');
      if (res.status === 401 || res.status === 403) {
        throw new GfwError(`Accès refusé par Global Fishing Watch (${res.status}) : vérifiez le jeton GFW_TOKEN.`, res.status, text);
      }
      if ((res.status === 429 || res.status >= 500) && attempt < retries) {
        log(`Réponse ${res.status} pour ${method} ${path}, nouvel essai…`);
        await sleep(baseDelayMs * 2 ** attempt);
        continue;
      }
      throw new GfwError(`Erreur ${res.status} pour ${method} ${path} : ${text.slice(0, 300)}`, res.status, text);
    }
  }

  async function paginate(method, path, { query = {}, body, limit = 100, maxPages = 50 } = {}) {
    const all = [];
    let offset = 0;
    for (let page = 0; page < maxPages; page++) {
      const json = await request(method, path, { query: { ...query, limit, offset }, body });
      const entries = json?.entries ?? [];
      all.push(...entries);
      const next = json?.nextOffset;
      const done = entries.length === 0 || !next || next <= offset || (typeof json?.total === 'number' && all.length >= json.total);
      if (done) return all;
      offset = next;
    }
    throw new GfwError(`Pagination interrompue après ${maxPages} pages pour ${path}`, 0);
  }

  return { request, paginate };
}
```

- [ ] **Step 4: Lancer les tests et vérifier qu'ils passent**

Run: `node --test test/gfw-client.test.mjs`
Expected: PASS (9 tests).

- [ ] **Step 5: Commit**

```bash
git add scripts/lib/gfw-client.mjs test/gfw-client.test.mjs
git commit -m "Ajoute le client de l'API Global Fishing Watch"
```

---

### Task 7: Script de collecte

**Files:**
- Create: `scripts/fetch-data.mjs`
- Test: `test/fetch-data.test.mjs`

**Interfaces:**
- Consumes: `createClient` (Task 6), les fonctions de Task 4, `assembleDataset` (Task 5) et `assertValid` (Task 3).
- Produces: `computeWindow(today) → { start, end }`, `checkRegions(client, config)`, `collect(client, config, window, log) → { presenceRows, density, events, stubs, identities }`, `sameContent(a, b)`, `main({ env, now, log }) → { written, data }` et `EVENT_DATASETS`.

- [ ] **Step 1: Écrire les tests (ils échouent)**

`test/fetch-data.test.mjs` :
```js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { computeWindow, checkRegions, collect, sameContent, main, EVENT_DATASETS } from '../scripts/fetch-data.mjs';

const config = {
  regionDataset: 'public-eez-areas',
  districts: [{ key: 'kerguelen', name: 'Kerguelen' }, { key: 'adelie', name: 'Terre Adélie' }],
  zones: [
    { key: 'kerguelen', name: 'Kerguelen', district: 'kerguelen', regionId: 8387, label: [69.5, -49.3], note: null },
    { key: 'adelie', name: 'Terre Adélie', district: 'adelie', regionId: null, label: [140, -66.66], note: null, polygon: [[[136, -60], [142, -60], [142, -67.5], [136, -67.5], [136, -60]]] },
  ],
};

function fakeClient() {
  const calls = [];
  return {
    calls,
    async request(method, path, opts = {}) {
      calls.push({ method, path, ...opts });
      if (path.startsWith('/datasets/')) return [{ id: 8387, label: 'Kerguelen' }];
      if (path === '/4wings/report' && opts.query['group-by'] === 'VESSEL_ID') {
        return { entries: [{ vesselId: 'a', shipName: 'ALPHA', flag: 'ESP', vesselType: 'FISHING', date: '2026-11-20', hours: 5 }] };
      }
      if (path === '/4wings/report') return { entries: [{ lat: -49.2, lon: 69.7, hours: 3 }] };
      if (path === '/vessels') return { entries: [{ selfReportedInfo: { id: 'a', shipname: 'ALPHA', flag: 'ESP' }, registryOwners: [{ name: 'ARMADOR', dateTo: '2026-01-01' }] }] };
      throw new Error(`inattendu : ${path}`);
    },
    async paginate(method, path, opts = {}) {
      calls.push({ method, path, paginated: true, ...opts });
      if (opts.body.datasets[0] !== EVENT_DATASETS[0]) return [];
      return [{ id: `f-${calls.length}`, type: 'fishing', start: '2026-11-21T10:00:00Z', end: '2026-11-21T12:00:00Z', position: { lat: -49.1, lon: 70 }, vessel: { id: 'b', name: 'BRAVO', flag: 'FRA', type: 'fishing' } }];
    },
  };
}

test('calcule une fenêtre de 30 jours finissant 4 jours avant', () => {
  assert.deepEqual(computeWindow(new Date('2026-12-14T06:00:00Z')), { start: '2026-11-10', end: '2026-12-10' });
});

test('vérifie que les zones existent côté API', async () => {
  await checkRegions(fakeClient(), config);
  const broken = { ...config, zones: [...config.zones, { key: 'x', name: 'X', regionId: 1, label: [0, 0] }] };
  await assert.rejects(checkRegions(fakeClient(), broken), /x \(1\)/);
});

test('collecte présence, densité, événements et identités pour chaque zone', async () => {
  const client = fakeClient();
  const raw = await collect(client, config, { start: '2026-11-10', end: '2026-12-10' }, () => {});
  const reports = client.calls.filter((c) => c.path === '/4wings/report');
  assert.equal(reports.length, 4);
  const kerguelen = reports.find((c) => c.method === 'GET' && c.query['group-by'] === 'VESSEL_ID');
  assert.equal(kerguelen.query['region-id'], 8387);
  assert.equal(kerguelen.query['date-range'], '2026-11-10,2026-12-10');
  assert.deepEqual(kerguelen.query.datasets, ['public-global-presence:latest']);
  const density = reports.find((c) => c.method === 'GET' && c.query['group-by'] === undefined);
  assert.equal(density.query['spatial-resolution'], 'LOW');
  const adelie = reports.find((c) => c.method === 'POST' && c.query['group-by'] === 'VESSEL_ID');
  assert.equal(JSON.parse(adelie.body.geojson).features[0].geometry.type, 'Polygon');
  const eventCalls = client.calls.filter((c) => c.paginated);
  assert.equal(eventCalls.length, EVENT_DATASETS.length * 2);
  assert.deepEqual(eventCalls[0].body.region, { dataset: 'public-eez-areas', id: 8387 });
  assert.equal(eventCalls.at(-1).body.geometry.type, 'Polygon');
  const identity = client.calls.find((c) => c.path === '/vessels');
  assert.deepEqual(identity.query.ids, ['a', 'b']);
  assert.equal(raw.presenceRows.length, 2);
  assert.deepEqual(raw.density, [[69.75, -49.25, 6]]);
  assert.equal(raw.events.length, 2);
  assert.equal(raw.identities[0].owner, 'ARMADOR');
});

test('sameContent ignore uniquement la date de collecte', () => {
  const a = { meta: { generatedAt: '1', dataEnd: 'x' }, vessels: [] };
  assert.ok(sameContent(a, { meta: { generatedAt: '2', dataEnd: 'x' }, vessels: [] }));
  assert.ok(!sameContent(a, { meta: { generatedAt: '1', dataEnd: 'y' }, vessels: [] }));
  assert.ok(!sameContent(null, a));
});

test('main explique comment obtenir un jeton s’il manque', async () => {
  await assert.rejects(main({ env: {}, log: () => {} }), /GFW_TOKEN absente/);
});
```

- [ ] **Step 2: Lancer les tests et vérifier qu'ils échouent**

Run: `node --test test/fetch-data.test.mjs`
Expected: FAIL (module introuvable).

- [ ] **Step 3: Implémenter `scripts/fetch-data.mjs`**

```js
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
  const collection = { type: 'FeatureCollection', features: [{ type: 'Feature', properties: {}, geometry: zoneGeometry(zone) }] };
  return client.request('POST', '/4wings/report', { query, body: { geojson: JSON.stringify(collection) } });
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

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((err) => {
    console.error(`Échec de la collecte : ${err.message}`);
    process.exitCode = 1;
  });
}
```

- [ ] **Step 4: Lancer les tests et vérifier qu'ils passent**

Run: `node --test test/fetch-data.test.mjs && npm test`
Expected: PASS, d'abord les 5 tests du fichier, puis toute la suite.

- [ ] **Step 5: Commit**

```bash
git add scripts/fetch-data.mjs test/fetch-data.test.mjs
git commit -m "Ajoute le script de collecte Global Fishing Watch"
```

---

### Task 8: Contours des zones et des terres

**Files:**
- Create: `scripts/build-geo.mjs`, ainsi que les fichiers générés `site/data/zones.geojson` et `site/data/land.geojson`
- Test: `test/build-geo.test.mjs`

**Interfaces:**
- Produces: `simplifyLine(points, tolerance)` et `simplifyGeometry(geometry, tolerance, decimals = 3) → Polygon | MultiPolygon | null`.
- Produces: `site/data/zones.geojson` (propriétés `key`, `name`, `district`, `approximate`) et `site/data/land.geojson`.

- [ ] **Step 1: Écrire les tests (ils échouent)**

`test/build-geo.test.mjs` :
```js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { simplifyLine, simplifyGeometry } from '../scripts/build-geo.mjs';

test('supprime les points presque alignés', () => {
  assert.deepEqual(simplifyLine([[0, 0], [1, 0.0001], [2, 0], [2, 2]], 0.01), [[0, 0], [2, 0], [2, 2]]);
});

test('garde les points significatifs', () => {
  assert.deepEqual(simplifyLine([[0, 0], [1, 1], [2, 0]], 0.01), [[0, 0], [1, 1], [2, 0]]);
});

test('simplifie un polygone, arrondit et referme les anneaux', () => {
  const g = simplifyGeometry({ type: 'Polygon', coordinates: [[[0, 0], [1, 0.00001], [2, 0], [2, 2], [0, 2], [0, 0]]] }, 0.01);
  assert.deepEqual(g, { type: 'Polygon', coordinates: [[[0, 0], [2, 0], [2, 2], [0, 2], [0, 0]]] });
});

test('élimine les anneaux trop petits et les polygones vides', () => {
  const tiny = [[[0, 0], [0.001, 0], [0.001, 0.001], [0, 0]]];
  const big = [[[10, 10], [12, 10], [12, 12], [10, 10]]];
  const g = simplifyGeometry({ type: 'MultiPolygon', coordinates: [tiny, big] }, 0.01);
  assert.deepEqual(g.coordinates, [big]);
  assert.equal(simplifyGeometry({ type: 'Polygon', coordinates: tiny }, 0.01), null);
  assert.equal(simplifyGeometry({ type: 'Point', coordinates: [0, 0] }, 0.01), null);
});
```

- [ ] **Step 2: Lancer les tests et vérifier qu'ils échouent**

Run: `node --test test/build-geo.test.mjs`
Expected: FAIL (module introuvable).

- [ ] **Step 3: Implémenter `scripts/build-geo.mjs`**

```js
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
```

- [ ] **Step 4: Lancer les tests et vérifier qu'ils passent**

Run: `node --test test/build-geo.test.mjs`
Expected: PASS (4 tests).

- [ ] **Step 5: Générer les fichiers et contrôler leur taille**

Run: `mkdir -p site/data && npm run build-geo && ls -la site/data`
Expected :
- la commande affiche « 9 zones et N terres écrites dans site/data/ » (9 = les 8 zones économiques plus la Terre Adélie) ;
- `zones.geojson` pèse moins de 300 Ko et `land.geojson` moins de 1,5 Mo.

Si une taille dépasse, augmenter la tolérance correspondante puis relancer : 0,01 → 0,02 pour les zones, 0,02 → 0,04 pour les terres.

- [ ] **Step 6: Commit**

```bash
git add scripts/build-geo.mjs test/build-geo.test.mjs site/data/zones.geojson site/data/land.geojson
git commit -m "Génère les contours simplifiés des zones et des terres"
```

---

### Task 9: Modèle de l'interface

**Files:**
- Create: `site/js/model.js`
- Test: `test/model.test.mjs`

**Interfaces:**
- Consumes: `CATEGORY_KEYS` (Task 1).
- Produces :
  - `zonesIndex(zones) → Map`
  - `filterVessels(vessels, { district, categories, flag }, zoneIndex)`
  - `countSummary(vessels) → { total, fishing, alerts }`
  - `sortVessels(vessels)`
  - `groupEventsByVessel(events) → Map`
  - `flagCounts(vessels) → [flag, n][]`, où un pavillon absent vaut `'—'`
  - `parseHash(hash) → { vessel, district }` et `buildHash({ vessel, district })`
  - `resolveSelection(hashState, data)`
  - `isStale(generatedAt, now, maxHours = 48)`

- [ ] **Step 1: Écrire les tests (ils échouent)**

`test/model.test.mjs` :
```js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { zonesIndex, filterVessels, countSummary, sortVessels, groupEventsByVessel, flagCounts, parseHash, buildHash, resolveSelection, isStale } from '../site/js/model.js';

const zoneIndex = zonesIndex([{ key: 'kerguelen', district: 'kerguelen' }, { key: 'europa', district: 'eparses' }, { key: 'tromelin', district: 'eparses' }]);
const v = (id, o = {}) => ({ id, name: id, flag: 'FRA', zones: ['kerguelen'], category: 'commerce', presenceHours: 10, alerts: [], ...o });
const vessels = [
  v('a'),
  v('b', { zones: ['europa'], category: 'peche_active', flag: 'ESP' }),
  v('c', { zones: ['tromelin'], flag: null, alerts: [{ type: 'gap', text: 'x' }] }),
  v('d', { category: 'peche_transit', presenceHours: 50 }),
];

test('filtre par district, catégorie et pavillon', () => {
  assert.deepEqual(filterVessels(vessels, { district: 'eparses' }, zoneIndex).map((x) => x.id), ['b', 'c']);
  assert.deepEqual(filterVessels(vessels, { categories: new Set(['peche_active', 'peche_transit']) }, zoneIndex).map((x) => x.id), ['b', 'd']);
  assert.deepEqual(filterVessels(vessels, { flag: '—' }, zoneIndex).map((x) => x.id), ['c']);
  assert.equal(filterVessels(vessels, {}, zoneIndex).length, 4);
});

test('compte navires, pêche et alertes, y compris sans navire', () => {
  assert.deepEqual(countSummary(vessels), { total: 4, fishing: 2, alerts: 1 });
  assert.deepEqual(countSummary([]), { total: 0, fishing: 0, alerts: 0 });
});

test('trie : alertes, puis catégorie, puis durée de présence', () => {
  assert.deepEqual(sortVessels(vessels).map((x) => x.id), ['c', 'b', 'd', 'a']);
});

test('regroupe les événements par navire', () => {
  const m = groupEventsByVessel([{ vesselId: 'a', id: 1 }, { vesselId: 'b', id: 2 }, { vesselId: 'a', id: 3 }]);
  assert.deepEqual(m.get('a').map((e) => e.id), [1, 3]);
});

test('compte les pavillons, pavillon absent noté —', () => {
  assert.deepEqual(flagCounts(vessels), [['FRA', 2], ['ESP', 1], ['—', 1]]);
});

test('lit et écrit l’adresse partageable', () => {
  assert.deepEqual(parseHash('#z=eparses&v=b'), { vessel: 'b', district: 'eparses' });
  assert.deepEqual(parseHash(''), { vessel: null, district: null });
  assert.equal(buildHash({ vessel: 'b', district: 'eparses' }), '#z=eparses&v=b');
  assert.equal(buildHash({}), '');
});

test('ignore un navire ou un district inconnus dans l’adresse', () => {
  const data = { vessels, meta: { districts: [{ key: 'eparses' }] } };
  assert.deepEqual(resolveSelection({ vessel: 'zzz', district: 'lune' }, data), { vessel: null, district: null });
  assert.deepEqual(resolveSelection({ vessel: 'a', district: 'eparses' }, data), { vessel: 'a', district: 'eparses' });
});

test('signale des données trop anciennes', () => {
  const now = Date.parse('2026-12-14T08:00:00Z');
  assert.equal(isStale('2026-12-14T06:00:00Z', now), false);
  assert.equal(isStale('2026-12-11T06:00:00Z', now), true);
  assert.equal(isStale('n’importe quoi', now), true);
});
```

- [ ] **Step 2: Lancer les tests et vérifier qu'ils échouent**

Run: `node --test test/model.test.mjs`
Expected: FAIL (module introuvable).

- [ ] **Step 3: Implémenter `site/js/model.js`**

```js
import { CATEGORY_KEYS } from './categories.js';

const NO_FLAG = '—';
const ORDER = new Map(CATEGORY_KEYS.map((key, i) => [key, i]));

export function zonesIndex(zones) {
  return new Map(zones.map((z) => [z.key, z]));
}

export function filterVessels(vessels, { district = null, categories = null, flag = null } = {}, zoneIndex = new Map()) {
  return vessels.filter((v) => {
    if (district && !v.zones.some((z) => zoneIndex.get(z)?.district === district)) return false;
    if (categories && !categories.has(v.category)) return false;
    if (flag && (v.flag ?? NO_FLAG) !== flag) return false;
    return true;
  });
}

export function countSummary(vessels) {
  return {
    total: vessels.length,
    fishing: vessels.filter((v) => v.category === 'peche_active' || v.category === 'peche_transit').length,
    alerts: vessels.filter((v) => v.alerts.length > 0).length,
  };
}

export function sortVessels(vessels) {
  return [...vessels].sort((a, b) =>
    Number(b.alerts.length > 0) - Number(a.alerts.length > 0)
    || (ORDER.get(a.category) ?? 99) - (ORDER.get(b.category) ?? 99)
    || b.presenceHours - a.presenceHours
    || (a.name ?? '').localeCompare(b.name ?? '', 'fr'));
}

export function groupEventsByVessel(events) {
  const byVessel = new Map();
  for (const e of events) {
    if (!byVessel.has(e.vesselId)) byVessel.set(e.vesselId, []);
    byVessel.get(e.vesselId).push(e);
  }
  return byVessel;
}

export function flagCounts(vessels) {
  const counts = new Map();
  for (const v of vessels) {
    const flag = v.flag ?? NO_FLAG;
    counts.set(flag, (counts.get(flag) ?? 0) + 1);
  }
  return [...counts.entries()].sort((a, b) => b[1] - a[1] || (a[0] === NO_FLAG) - (b[0] === NO_FLAG) || a[0].localeCompare(b[0]));
}

export function parseHash(hash) {
  const params = new URLSearchParams(String(hash ?? '').replace(/^#/, ''));
  return { vessel: params.get('v') || null, district: params.get('z') || null };
}

export function buildHash({ vessel = null, district = null } = {}) {
  const params = new URLSearchParams();
  if (district) params.set('z', district);
  if (vessel) params.set('v', vessel);
  const s = params.toString();
  return s ? `#${s}` : '';
}

export function resolveSelection(hashState, data) {
  const vessel = hashState.vessel && data.vessels.some((v) => v.id === hashState.vessel) ? hashState.vessel : null;
  const district = hashState.district && data.meta.districts.some((d) => d.key === hashState.district) ? hashState.district : null;
  return { vessel, district };
}

export function isStale(generatedAt, now = Date.now(), maxHours = 48) {
  const t = Date.parse(generatedAt);
  return !Number.isFinite(t) || now - t > maxHours * 3_600_000;
}
```

- [ ] **Step 4: Lancer les tests et vérifier qu'ils passent**

Run: `node --test test/model.test.mjs`
Expected: PASS (8 tests).

- [ ] **Step 5: Commit**

```bash
git add site/js/model.js test/model.test.mjs
git commit -m "Ajoute le modèle de l'interface : filtres, tris, adresse partageable"
```

---

### Task 10: Données de démonstration

**Files:**
- Create: `scripts/make-demo.mjs`, ainsi que le fichier généré `site/data/demo.json`
- Modify: `docs/superpowers/specs/2026-12-14-veille-australe-design.md` (§8, précision sur les pavillons)
- Test: `test/demo.test.mjs`

**Interfaces:**
- Consumes: `normalizePresenceRow`, `normalizeEvents`, `densityCells` (Task 4), `assembleDataset` (Task 5) et `assertValid` (Task 3).
- Produces: `buildDemo(config) → dataset` (déterministe), `DEMO_KNOWN_VESSELS` et le fichier `site/data/demo.json`.

- [ ] **Step 1: Écrire le test (il échoue)**

`test/demo.test.mjs` :
```js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { validateDataset } from '../scripts/lib/validate.mjs';
import { buildDemo } from '../scripts/make-demo.mjs';

const config = JSON.parse(readFileSync(new URL('../config/zones.json', import.meta.url), 'utf8'));
const demo = JSON.parse(readFileSync(new URL('../site/data/demo.json', import.meta.url), 'utf8'));

test('la démo publiée est valide et marquée comme démo', () => {
  assert.deepEqual(validateDataset(demo), []);
  assert.equal(demo.meta.demo, true);
});

test('la démo publiée correspond au générateur (déterministe)', () => {
  assert.deepEqual(buildDemo(config), demo);
});

test('tous les navires de démo sont fictifs', () => {
  for (const v of demo.vessels) assert.match(v.mmsi, /^000000\d{3}$/, v.name);
});

test('la démo illustre chaque catégorie utile et des signaux', () => {
  const categories = new Set(demo.vessels.map((v) => v.category));
  for (const c of ['peche_active', 'peche_transit', 'transbordement', 'logistique', 'etat', 'recherche', 'commerce']) assert.ok(categories.has(c), c);
  const alertTypes = new Set(demo.vessels.flatMap((v) => v.alerts.map((a) => a.type)));
  for (const t of ['gap', 'encounter', 'foreign_fishing']) assert.ok(alertTypes.has(t), t);
});
```

- [ ] **Step 2: Lancer le test et vérifier qu'il échoue**

Run: `node --test test/demo.test.mjs`
Expected: FAIL (`site/data/demo.json` introuvable).

- [ ] **Step 3: Implémenter `scripts/make-demo.mjs`**

```js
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
  { name: 'PATROUILLEUR EXEMPLE', mmsi: '000000105', imo: null, category: 'etat', operator: 'exploitant fictif', source: 'https://example.org/demo' },
  { name: 'GLACE DÉMO', mmsi: '000000112', imo: null, category: 'logistique', operator: 'exploitant fictif', source: 'https://example.org/demo' },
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
```

- [ ] **Step 4: Générer la démo et lancer les tests**

Run: `npm run demo && node --test test/demo.test.mjs`
Expected: « Démo : 12 navires, … événements », puis PASS (4 tests).

- [ ] **Step 5: Préciser la spec §8**

Dans `docs/superpowers/specs/2026-12-14-veille-australe-design.md`, remplacer ces deux lignes :
```
`demo.json` contient des navires et événements **fictifs** (noms inventés, pavillons
codés XXX/YYY/ZZZ, `meta.demo = true`). Le site l'utilise si `latest.json` est absent
```
par :
```
`demo.json` contient des navires et événements **fictifs** (noms inventés, MMSI
`000000xxx`, pavillon FRA pour les navires « français » fictifs et codes XXX/YYY/ZZZ
pour les étrangers, `meta.demo = true`), générés de façon déterministe par
`scripts/make-demo.mjs` avec la même chaîne que les données réelles. Le site l'utilise
si `latest.json` est absent
```

- [ ] **Step 6: Commit**

```bash
git add scripts/make-demo.mjs site/data/demo.json test/demo.test.mjs docs/superpowers/specs/2026-12-14-veille-australe-design.md
git commit -m "Génère des données de démonstration fictives"
```

---

### Task 11: Liste sourcée des navires connus

**Files:**
- Create: `config/known-vessels.json`
- Test: `test/known-vessels.test.mjs`

**Interfaces:**
- Produces: `config/known-vessels.json` = `[{ name, mmsi: string|null, imo: string|null, category, operator, source }]`, lu par `main()` (Task 7).

- [ ] **Step 1: Écrire le test (il échoue)**

`test/known-vessels.test.mjs` :
```js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { CATEGORY_KEYS } from '../site/js/categories.js';

const list = JSON.parse(readFileSync(new URL('../config/known-vessels.json', import.meta.url), 'utf8'));

test('chaque navire connu est identifiable et sourcé', () => {
  assert.ok(Array.isArray(list));
  for (const k of list) {
    assert.equal(typeof k.name, 'string', JSON.stringify(k));
    assert.ok(k.mmsi || k.imo, `${k.name} : MMSI ou IMO requis`);
    if (k.mmsi) assert.match(k.mmsi, /^\d{9}$/, k.name);
    if (k.imo) assert.match(k.imo, /^\d{7}$/, k.name);
    assert.ok(CATEGORY_KEYS.includes(k.category), k.name);
    assert.equal(typeof k.operator, 'string', k.name);
    assert.match(k.source, /^https:\/\//, k.name);
  }
});
```

- [ ] **Step 2: Lancer le test et vérifier qu'il échoue**

Run: `node --test test/known-vessels.test.mjs`
Expected: FAIL (fichier introuvable).

- [ ] **Step 3: Rechercher et remplir la liste**

Pour chacun des navires ci-dessous, trouver une page publique qui confirme **à la fois** son rôle dans les TAAF ou le sud de l'océan Indien **et** son numéro IMO ou MMSI. Sources acceptées : page de l'opérateur, de la Marine nationale, des TAAF, d'IFREMER ou d'un registre public.

| Navire | Rôle | Catégorie |
|---|---|---|
| Marion Dufresne | ravitaillement et recherche, TAAF / IFREMER | `logistique` |
| L'Astrolabe | navire polaire de la Marine nationale, desserte de la Terre Adélie | `etat` |
| Osiris II | patrouilleur des pêches des TAAF | `etat` |
| Champlain | bâtiment de soutien et d'assistance outre-mer, La Réunion | `etat` |
| Floréal et Nivôse | frégates de surveillance, La Réunion | `etat` |

Règles :
- N'ajouter une entrée que si le nom, le rôle **et** l'identifiant viennent d'une source citée dans `source`.
- Laisser de côté un navire dont l'identifiant n'est pas vérifiable.
- Une liste vide `[]` est valide.

Le fichier ne contient que des entrées vérifiées, sous cette forme :
```json
[
  { "name": "NOM DU NAVIRE", "mmsi": "<9 chiffres ou null>", "imo": "<7 chiffres ou null>", "category": "etat", "operator": "Exploitant", "source": "https://<page consultée>" }
]
```

Une fois le jeton disponible (Task 13), confirmer chaque identifiant avec la recherche de navires de l'API, puis compléter le MMSI : `GET /v3/vessels/search?query=<nom>&datasets[0]=public-global-vessel-identity:latest`.

- [ ] **Step 4: Lancer le test et vérifier qu'il passe**

Run: `node --test test/known-vessels.test.mjs`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add config/known-vessels.json test/known-vessels.test.mjs
git commit -m "Ajoute la liste sourcée des navires d'État et de logistique connus"
```

---

### Task 12: Interface web

**Files:**
- Create: `site/index.html`, `site/style.css`, `site/js/dom.js`, `site/js/map.js`, `site/js/app.js`, `scripts/serve.mjs`, `.claude/launch.json`

**Interfaces:**
- Consumes: `categories.js` et `format.js` (Task 1), `model.js` (Task 9), et les fichiers `site/data/*.json|geojson` (Tasks 8 et 10).
- Produces (`map.js`): `createMap(container, { zonesGeo, landGeo, zones, onSelect, padding }) → Promise<{ setEvents(events, vesselsById), setDensity(cells), highlight(vesselId|null), fitEvents(events, zoneKeys), fitDistrict(districtKey|null) }>`.
- Produces (`dom.js`): `h(tag, props, ...children)` et `shapeIcon(category, size = 14)`.

- [ ] **Step 1: Créer `scripts/serve.mjs` et `.claude/launch.json`**

`scripts/serve.mjs` :
```js
import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { extname, join, normalize, resolve, sep } from 'node:path';

const root = resolve(process.argv[2] ?? 'site');
const port = Number(process.env.PORT ?? 8080);
const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8', '.geojson': 'application/geo+json; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png',
};

createServer(async (req, res) => {
  try {
    let file = resolve(join(root, normalize(decodeURIComponent(new URL(req.url, 'http://local').pathname))));
    if (file !== root && !file.startsWith(root + sep)) {
      res.writeHead(403).end('Interdit');
      return;
    }
    if ((await stat(file)).isDirectory()) file = join(file, 'index.html');
    const body = await readFile(file);
    res.writeHead(200, { 'Content-Type': TYPES[extname(file)] ?? 'application/octet-stream', 'Cache-Control': 'no-cache' });
    res.end(body);
  } catch {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }).end('Introuvable');
  }
}).listen(port, () => console.log(`Veille australe : http://localhost:${port}`));
```

`.claude/launch.json` :
```json
{
  "version": "0.0.1",
  "configurations": [
    { "name": "site", "runtimeExecutable": "node", "runtimeArgs": ["scripts/serve.mjs"], "port": 8080 }
  ]
}
```

- [ ] **Step 2: Créer `site/index.html`**

```html
<!doctype html>
<html lang="fr">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>Veille australe</title>
  <meta name="description" content="Les navires présents dans les eaux des Terres australes et antarctiques françaises, d'après les données ouvertes de Global Fishing Watch.">
  <meta property="og:title" content="Veille australe">
  <meta property="og:description" content="Qui navigue dans les eaux des TAAF, d'où viennent ces navires et pourquoi ils sont là.">
  <link rel="icon" href="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 16 16'%3E%3Ccircle cx='8' cy='8' r='6' fill='%23EF9F27'/%3E%3C/svg%3E">
  <link rel="stylesheet" href="https://unpkg.com/maplibre-gl@5.24.1/dist/maplibre-gl.css">
  <link rel="stylesheet" href="style.css">
</head>
<body>
  <aside id="panel" class="panel" aria-label="Navires">
    <button id="sheet-toggle" class="sheet-toggle" type="button" aria-label="Agrandir ou réduire le panneau"></button>
    <header>
      <h1>Veille australe</h1>
      <p class="subtitle">Navires dans les eaux des TAAF · 30 jours</p>
      <p id="meta" class="meta"></p>
    </header>
    <div id="list-view" class="list-view">
      <div id="stats" class="stats"></div>
      <nav id="districts" class="chips" aria-label="Zones"></nav>
      <div id="categories" class="chips" role="group" aria-label="Catégories"></div>
      <label class="flag-filter">Pavillon <select id="flag"></select></label>
      <ul id="list" class="vessel-list"></ul>
    </div>
    <section id="detail" class="detail" hidden aria-live="polite"></section>
    <footer class="panel-footer">
      <details>
        <summary>Limites de cet outil</summary>
        <ul>
          <li>Les données ont environ 4 jours de retard : ce n'est pas du temps réel.</li>
          <li>Seuls les navires qui émettent une balise AIS sont visibles ; la plupart des navires militaires l'éteignent.</li>
          <li>La position n'est connue qu'au moment des événements : pêche, rencontre, arrêt, coupure de balise, escale.</li>
          <li>La « raison probable » est une déduction automatique, jamais une certitude.</li>
          <li>Les signaux d'attention sont des faits observés, pas des accusations.</li>
          <li>La zone de Terre Adélie est approximative : aucune zone économique n'y est reconnue.</li>
        </ul>
      </details>
      <p>
        Navires : <a href="https://globalfishingwatch.org" target="_blank" rel="noopener">Global Fishing Watch</a> (usage non commercial).
        Zones : <a href="https://www.marineregions.org" target="_blank" rel="noopener">Marine Regions</a>, CC BY 4.0.
        Terres : <a href="https://www.naturalearthdata.com" target="_blank" rel="noopener">Natural Earth</a>.
        <span id="source-link"></span>
      </p>
    </footer>
  </aside>
  <div class="map-wrap">
    <div id="map" class="map" role="region" aria-label="Carte des navires"></div>
    <div id="banner" class="banner" role="status" hidden></div>
    <div id="legend" class="legend" aria-label="Légende"></div>
  </div>
  <script src="https://unpkg.com/maplibre-gl@5.24.1/dist/maplibre-gl.js"></script>
  <script type="module" src="js/app.js"></script>
</body>
</html>
```

- [ ] **Step 3: Créer `site/style.css`**

```css
:root {
  --space: #030b14;
  --ocean: #06182a;
  --panel: #0a1d30;
  --panel-raised: #0f2740;
  --line: rgba(181, 212, 244, 0.14);
  --text: #e6eef6;
  --muted: #9fb3c8;
  --accent: #85b7eb;
  --danger: #f09595;
  --warning: #fac775;
  --radius: 10px;
  --panel-width: 380px;
  color-scheme: dark;
  font-family: system-ui, -apple-system, "Segoe UI", Roboto, "Helvetica Neue", sans-serif;
  font-size: 15px;
  line-height: 1.5;
}
* { box-sizing: border-box; }
html, body { height: 100%; margin: 0; }
body { display: grid; grid-template-columns: var(--panel-width) minmax(0, 1fr); height: 100dvh; overflow: hidden; background: var(--space); color: var(--text); }
a { color: var(--accent); }
button { font: inherit; color: inherit; }
:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }

.panel { position: relative; display: flex; flex-direction: column; gap: 16px; padding: 20px 18px; background: var(--panel); border-right: 1px solid var(--line); overflow-y: auto; z-index: 2; }
.panel h1 { margin: 0; font-size: 22px; font-weight: 650; letter-spacing: 0.01em; }
.subtitle { margin: 2px 0 0; color: var(--muted); }
.meta { margin: 8px 0 0; font-size: 13px; color: var(--muted); }
.sheet-toggle { display: none; }
.list-view { display: flex; flex-direction: column; gap: 14px; }

.stats { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; }
.stat { display: flex; flex-direction: column; padding: 8px 10px; background: var(--panel-raised); border-radius: var(--radius); }
.stat-label { font-size: 12px; color: var(--muted); }
.stat-value { font-size: 22px; font-weight: 600; font-variant-numeric: tabular-nums; }
.stat-alert .stat-value { color: var(--danger); }

.chips { display: flex; flex-wrap: wrap; gap: 6px; }
.chip { display: inline-flex; align-items: center; gap: 6px; padding: 4px 10px; border: 1px solid var(--line); border-radius: 999px; background: transparent; font-size: 13px; cursor: pointer; }
.chip:hover { border-color: var(--accent); }
.chip[aria-pressed="true"] { background: rgba(133, 183, 235, 0.16); border-color: var(--accent); }
.chip-cat[aria-pressed="false"] { opacity: 0.5; }
.chip-count { color: var(--muted); font-variant-numeric: tabular-nums; }
.flag-filter { display: flex; align-items: center; gap: 8px; font-size: 13px; color: var(--muted); }
.flag-filter select { flex: 1; padding: 6px 8px; border-radius: 8px; border: 1px solid var(--line); background: var(--panel-raised); color: var(--text); font: inherit; }

.vessel-list { list-style: none; margin: 0; padding: 0; border-top: 1px solid var(--line); }
.vessel { display: flex; flex-direction: column; gap: 2px; width: 100%; padding: 10px 6px; border: 0; border-bottom: 1px solid var(--line); background: none; text-align: left; cursor: pointer; }
.vessel:hover, .vessel[aria-current="true"] { background: rgba(133, 183, 235, 0.08); }
.vessel-top { display: flex; align-items: center; gap: 8px; }
.vessel-name { flex: 1; font-weight: 600; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.vessel-flag { font-size: 12px; color: var(--muted); font-variant-numeric: tabular-nums; }
.vessel-sub { display: flex; align-items: center; gap: 6px; font-size: 13px; color: var(--muted); }
.alert-dot { display: inline-grid; place-items: center; width: 18px; height: 18px; border-radius: 50%; background: rgba(226, 75, 74, 0.2); color: var(--danger); font-size: 12px; font-weight: 700; }
.empty { padding: 16px 4px; color: var(--muted); }

.detail h2 { margin: 8px 0 6px; font-size: 20px; }
.detail h2:focus { outline: none; }
.detail h3 { margin: 16px 0 6px; font-size: 12px; font-weight: 600; text-transform: uppercase; letter-spacing: 0.06em; color: var(--muted); }
.back { padding: 0; border: 0; background: none; color: var(--accent); cursor: pointer; }
.verdict { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; margin: 0; }
.badge { display: inline-flex; align-items: center; gap: 6px; padding: 3px 10px; border-radius: 999px; border: 1px solid var(--cat); color: var(--cat); font-size: 13px; }
.confidence { font-size: 13px; color: var(--muted); }
.reasons p { margin: 0 0 6px; }
.alerts ul { margin: 0; padding-left: 18px; color: var(--danger); }
.hint { font-size: 13px; color: var(--muted); }
.facts { display: grid; grid-template-columns: max-content 1fr; gap: 4px 12px; margin: 16px 0 0; font-size: 14px; }
.facts dt { color: var(--muted); }
.facts dd { margin: 0; }
.timeline { margin: 0; padding-left: 18px; font-size: 14px; }
.timeline .when { font-variant-numeric: tabular-nums; color: var(--muted); }
.gfw-link { display: inline-block; margin-top: 16px; }

.panel-footer { margin-top: auto; font-size: 12px; color: var(--muted); }
.panel-footer details { margin-bottom: 8px; }
.panel-footer summary { cursor: pointer; color: var(--text); }
.panel-footer ul { padding-left: 18px; }

.map-wrap { position: relative; min-width: 0; min-height: 0; }
.map { position: absolute; inset: 0; background: var(--space); }
.banner { position: absolute; top: 12px; left: 50%; transform: translateX(-50%); z-index: 3; max-width: min(640px, calc(100% - 24px)); padding: 8px 14px; border-radius: var(--radius); font-size: 14px; background: var(--panel-raised); border: 1px solid var(--line); }
.banner-demo, .banner-warning { border-color: var(--warning); color: var(--warning); }
.banner-error { border-color: var(--danger); color: var(--danger); }
.legend { position: absolute; left: 12px; bottom: 12px; z-index: 3; display: flex; flex-direction: column; gap: 4px; padding: 10px 12px; border-radius: var(--radius); background: rgba(10, 29, 48, 0.88); border: 1px solid var(--line); font-size: 12px; }
.legend:empty { display: none; }
.legend-item { display: flex; align-items: center; gap: 8px; }
.legend-ring { width: 12px; height: 12px; border-radius: 50%; border: 1.5px solid #e24b4a; }
.legend-zone { width: 14px; border-top: 1.5px dashed #85b7eb; }

.zone-label { display: flex; align-items: center; gap: 5px; color: #b5d4f4; font-size: 11px; white-space: nowrap; pointer-events: none; text-shadow: 0 1px 3px #000; }
.zone-label::before { content: ""; width: 5px; height: 5px; border-radius: 50%; background: #b5d4f4; }
.map-popup .maplibregl-popup-content { padding: 8px 10px; background: var(--panel-raised); color: var(--text); border: 1px solid var(--line); border-radius: 8px; font-size: 13px; }
.map-popup .maplibregl-popup-tip { display: none; }
.shape { flex: none; }

@media (max-width: 767px) {
  body { display: block; }
  .map-wrap { position: fixed; inset: 0; }
  .panel { position: fixed; left: 0; right: 0; bottom: 0; height: 45dvh; padding-top: 28px; border-right: 0; border-top: 1px solid var(--line); border-radius: 16px 16px 0 0; transition: height 0.25s ease; }
  .panel.expanded { height: 88dvh; }
  .sheet-toggle { display: block; position: absolute; top: 0; left: 50%; transform: translateX(-50%); width: 72px; height: 24px; border: 0; background: none; cursor: pointer; }
  .sheet-toggle::before { content: ""; display: block; width: 40px; height: 4px; margin: 10px auto 0; border-radius: 2px; background: var(--muted); }
  .legend { display: none; }
}
@media (prefers-reduced-motion: reduce) { .panel { transition: none; } }
```

- [ ] **Step 4: Créer `site/js/dom.js`**

```js
const SVG_NS = 'http://www.w3.org/2000/svg';

export function h(tag, props = {}, ...children) {
  const el = document.createElement(tag);
  for (const [key, value] of Object.entries(props ?? {})) {
    if (value === null || value === undefined || value === false) continue;
    if (key === 'class') el.className = value;
    else if (key.startsWith('on') && typeof value === 'function') el.addEventListener(key.slice(2).toLowerCase(), value);
    else el.setAttribute(key, value === true ? '' : String(value));
  }
  for (const child of children.flat()) {
    if (child === null || child === undefined || child === false) continue;
    el.append(child instanceof Node ? child : document.createTextNode(String(child)));
  }
  return el;
}

export function shapeIcon(category, size = 14) {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('viewBox', '0 0 16 16');
  svg.setAttribute('width', String(size));
  svg.setAttribute('height', String(size));
  svg.setAttribute('aria-hidden', 'true');
  svg.classList.add('shape');
  const path = document.createElementNS(SVG_NS, 'path');
  path.setAttribute('d', category.shape.d);
  if (category.shape.mode === 'fill') {
    path.setAttribute('fill', category.color);
  } else {
    path.setAttribute('fill', 'none');
    path.setAttribute('stroke', category.color);
    path.setAttribute('stroke-width', '2');
    path.setAttribute('stroke-linecap', 'round');
  }
  svg.append(path);
  return svg;
}
```

- [ ] **Step 5: Créer `site/js/map.js`**

```js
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
```

- [ ] **Step 6: Créer `site/js/app.js`**

```js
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
    ['Autorisations publiques', v.authorizations.length > 0 ? v.authorizations.join(', ') : 'Aucune connue'],
    ['Présence', v.presenceHours > 0 ? `${fmtHours(v.presenceHours)}, du ${fmtDate(v.firstSeen)} au ${fmtDate(v.lastSeen)}` : `Non mesurée (vu le ${fmtDate(v.lastSeen)})`],
    ['Zones', zoneNames(v.zones)],
    ['Identifiants', ids || '—'],
  ];
  $('detail').replaceChildren(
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
  );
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
```

- [ ] **Step 7: Vérifier la démo dans le navigateur**

Lancer le serveur avec `preview_start` et la configuration `site`, puis ouvrir `http://localhost:8080/?demo=1`. Vérifier les points suivants :
- La console ne montre aucune erreur (`read_console_messages`, `onlyErrors: true`).
- On voit le globe, les contours des zones en pointillés, les étiquettes des 9 zones et les terres.
- Les points ont des formes et des couleurs différentes selon la catégorie.
- Un anneau rouge entoure MARE DÉMO, FRIGO EXEMPLE et ATÚN PRUEBA.
- Le bandeau « Démonstration — données fictives » est affiché.
- Les compteurs indiquent « 12 / … / … ».
- Les boutons de zone, les filtres de catégorie et le filtre de pavillon réduisent la liste.
- Un clic sur « Îles Éparses » centre la carte sur le canal du Mozambique, et l'adresse contient `#z=eparses`.
- Un clic sur « Terre Adélie » emmène la vue au sud de l'Australie.
- Un clic sur MARE DÉMO ouvre la fiche : « Pêche active », justification, 3 signaux d'attention et chronologie. L'adresse contient `#v=demo-03`, et recharger la page rouvre la fiche.
- Un clic sur un point de la carte ouvre la fiche du bon navire. Au survol, une infobulle affiche le nom, l'événement et la date.
- En largeur téléphone (`resize_window`, preset `mobile`, puis recharger) : la carte est plein écran, le tiroir est en bas et la poignée l'agrandit. Revenir ensuite au preset `desktop`.

Corriger tout écart avant de continuer.

- [ ] **Step 8: Commit**

```bash
git add site/index.html site/style.css site/js/dom.js site/js/map.js site/js/app.js scripts/serve.mjs .claude/launch.json
git commit -m "Ajoute l'interface : globe, liste filtrable et fiche navire"
```

---

### Task 13: Publication sur GitHub et première collecte réelle

**Files:**
- Create: `.github/workflows/pages.yml`, `README.md`

**Interfaces:**
- Consumes: `npm test`, `scripts/fetch-data.mjs` (Task 7) et le dossier `site/`.

Les versions des actions GitHub ont été vérifiées le 14/12/2026 : checkout v7, setup-node v7, configure-pages v6, upload-pages-artifact v5, deploy-pages v5.

- [ ] **Step 1: Créer `.github/workflows/pages.yml`**

```yaml
name: Collecte et publication

on:
  schedule:
    - cron: '17 */6 * * *'
  workflow_dispatch:
  push:
    branches: [main]

permissions:
  contents: write
  pages: write
  id-token: write

concurrency:
  group: pages
  cancel-in-progress: false

jobs:
  build:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v7
      - uses: actions/setup-node@v7
        with:
          node-version: 24
      - name: Tests
        run: npm test
      - name: Collecte Global Fishing Watch
        if: github.event_name != 'push'
        env:
          GFW_TOKEN: ${{ secrets.GFW_TOKEN }}
        run: |
          if [ -z "$GFW_TOKEN" ]; then
            echo "::warning::Secret GFW_TOKEN absent : collecte ignorée, le site reste en démonstration."
            exit 0
          fi
          node scripts/fetch-data.mjs
      - name: Enregistrement des données
        if: github.event_name != 'push'
        run: |
          if [ -n "$(git status --porcelain site/data)" ]; then
            git config user.name "github-actions[bot]"
            git config user.email "41898282+github-actions[bot]@users.noreply.github.com"
            git add site/data
            git commit -m "Données du $(date -u +%Y-%m-%d)"
            git push
          fi
      - uses: actions/configure-pages@v6
      - uses: actions/upload-pages-artifact@v5
        with:
          path: site

  deploy:
    needs: build
    runs-on: ubuntu-latest
    environment:
      name: github-pages
      url: ${{ steps.deployment.outputs.page_url }}
    steps:
      - id: deployment
        uses: actions/deploy-pages@v5
```

- [ ] **Step 2: Créer `README.md`**

````markdown
# Veille australe

**Qui navigue dans les eaux des Terres australes et antarctiques françaises (TAAF), d'où viennent ces navires, et pourquoi sont-ils là ?**

Veille australe affiche sur un globe les navires détectés au cours des 30 derniers jours dans les zones maritimes de Kerguelen, de Crozet, de Saint-Paul-et-Amsterdam, des îles Éparses et de Terre Adélie. Pour chaque navire, on voit son pavillon, son armateur, son type et ses autorisations de pêche publiques. On voit aussi une **raison probable** de sa présence, avec un niveau de confiance et une justification.

Le site se met à jour tout seul toutes les 6 heures, sans serveur, uniquement à partir de données ouvertes.

> *English summary — Veille australe maps the vessels seen over the last 30 days in the waters of the French Southern and Antarctic Lands, using Global Fishing Watch open data. Each vessel shows its flag, owner, type and public fishing authorizations. It also gets a rule-based "probable purpose" with a confidence level and a plain-language justification. A GitHub Actions job refreshes the data every 6 hours and publishes a static site on GitHub Pages, with no server and no cost.*

## Comment ça marche

```mermaid
flowchart LR
  A[GitHub Actions<br/>toutes les 6 h] -->|jeton secret| B[API Global Fishing Watch]
  B --> C[Normalisation]
  C --> D[Raison probable<br/>et signaux]
  D --> E[Validation]
  E -->|si changement| F[site/data/latest.json]
  F --> G[GitHub Pages]
  G --> H[Globe MapLibre]
```

1. **Collecte** (`scripts/fetch-data.mjs`). Pour chacune des 9 zones, le script récupère :
   - la présence des navires jour par jour ;
   - la densité du trafic ;
   - les événements localisés : pêche apparente, rencontres en mer, arrêts prolongés, coupures de balise et escales ;
   - l'identité des navires, croisée avec les registres publics.
2. **Raison probable** (`scripts/lib/classify.mjs`). Des règles simples et lisibles sont appliquées dans l'ordre :

| Catégorie | Déclencheur |
|---|---|
| État / militaire, logistique, recherche | navire répertorié dans une liste sourcée (`config/known-vessels.json`) |
| État / militaire | balise déclarant un navire militaire ou d'autorité |
| Pêche active | navire de pêche avec de la pêche détectée dans la zone |
| Pêche en transit | navire de pêche sans pêche détectée |
| Transbordement possible | transporteur frigorifique ayant rencontré un pêcheur en mer |
| Recherche scientifique | navire de recherche ou sismique |
| Logistique des bases | cargo, pétrolier, passagers ou soutage avec escale |
| Commerce en transit | les mêmes, sans escale |
| Indéterminé | rien de concluant |

3. **Signaux d'attention** : coupure de balise dans une zone, rencontre en mer, pêche apparente d'un navire étranger. Ce sont des faits observés, jamais des accusations.
4. **Validation** (`scripts/lib/validate.mjs`) : un fichier mal formé n'est jamais publié. Le site garde alors les dernières données.

## Limites

- Les données ont environ **4 jours de retard** : ce n'est pas du temps réel.
- Seuls les navires qui émettent une **balise AIS** sont visibles ; la plupart des navires militaires l'éteignent.
- La position d'un navire n'est connue qu'au moment de ses **événements**, pas sur toute sa route.
- La raison affichée est une **déduction**, accompagnée d'un niveau de confiance.
- Les Glorieuses et Tromelin sont aussi revendiquées par Madagascar et par Maurice. La Terre Adélie n'a pas de zone économique reconnue, donc sa zone est approximative.

## Lancer le projet

Prérequis : Node 20 ou plus. Aucune dépendance à installer.

```bash
npm test
```

```bash
npm run demo
```

```bash
npm run serve
```

Ouvrez ensuite http://localhost:8080. Tant qu'il n'y a pas de fichier `site/data/latest.json`, le site affiche les données de démonstration.

Pour une collecte réelle, créez un jeton gratuit sur [globalfishingwatch.org/our-apis](https://globalfishingwatch.org/our-apis/), puis lancez :

```bash
GFW_TOKEN=votre_jeton npm run fetch
```

## Publier sa propre copie

1. Dans les réglages du dépôt, choisir **Pages → Source : GitHub Actions**.
2. Dans **Settings → Secrets and variables → Actions**, ajouter le secret `GFW_TOKEN`.
3. Lancer le workflow « Collecte et publication » depuis l'onglet **Actions**.

## Sources et licences

- Code : licence MIT.
- Navires et événements : [Global Fishing Watch](https://globalfishingwatch.org), usage non commercial.
- Zones maritimes : Flanders Marine Institute, *Maritime Boundaries Geodatabase*, [marineregions.org](https://www.marineregions.org), CC BY 4.0.
- Terres : [Natural Earth](https://www.naturalearthdata.com), domaine public.
````

- [ ] **Step 3: Lancer toute la suite de tests et committer**

Run: `npm test`
Expected: PASS (toute la suite).

```bash
git add .github/workflows/pages.yml README.md
git commit -m "Ajoute la publication automatique et le README"
```

- [ ] **Step 4: Créer le dépôt GitHub, avec l'accord explicite de l'utilisateur**

1. Demander à l'utilisateur : le nom du dépôt (`veille-australe` est proposé), la confirmation qu'il sera public, et son identifiant GitHub.
2. L'utilisateur crée le dépôt **vide** sur github.com, sans README ni licence.
3. Tester l'accès SSH :
   ```bash
   ssh -T git@github.com
   ```
   Expected: « Hi <identifiant>! You've successfully authenticated ».
4. Après confirmation de l'utilisateur, ajouter le dépôt distant et pousser :
   ```bash
   git remote add origin git@github.com:<identifiant>/veille-australe.git
   git push -u origin main
   ```

- [ ] **Step 5: Activer Pages et le secret (à faire par l'utilisateur)**

L'utilisateur :
1. crée son compte Global Fishing Watch et un jeton d'accès à l'API ;
2. ajoute ce jeton comme secret `GFW_TOKEN` (Settings → Secrets and variables → Actions) ;
3. règle Pages sur « GitHub Actions » (Settings → Pages) ;
4. lance le workflow « Collecte et publication » (onglet Actions → Run workflow).

- [ ] **Step 6: Contrôler la première collecte réelle**

Lire le journal du workflow. En cas d'échec sur un format de réponse :
1. Reproduire en local avec `GFW_TOKEN=… GFW_RECORD=1 npm run fetch`.
2. Comparer les fichiers `test/fixtures/recorded/*.json` aux fixtures.
3. Ajouter **d'abord** un test construit à partir de la réponse réelle réduite, puis corriger `normalize.mjs` ou `fetch-data.mjs`.
4. Relancer.

Points à confirmer :
- la forme de `entries` dans le rapport 4Wings ;
- l'échelle de `lat`/`lon` dans la densité ;
- le format de `geojson` dans le rapport POST : une chaîne comme dans l'exemple de la documentation, ou un objet ;
- la forme du corps `region` / `geometry` des événements ;
- les champs `encounter.vessel`, `gap.durationHours` et `port_visit.startAnchorage.name` ;
- la réponse de `context-layers` ;
- si le paramètre `registries-info-data=ALL` est accepté par `GET /vessels` ;
- si les rencontres arrivent une fois par paire ou une fois par navire (sinon chaque rencontre apparaît deux fois) ;
- si `nextOffset` est toujours fourni quand il reste des pages (sinon la pagination s'arrête à 100) ;
- si les armateurs et autorisations arrivent sans `includes[]` explicite (sinon les fiches affichent « Non disponible »).

Si les rapports 4Wings dépassent souvent 100 s (erreur 524), il faut interroger `GET /v3/4wings/last-report` au lieu de relancer le rapport.

---

### Task 14: Vérification finale et capture pour le portfolio

**Files:**
- Create: `docs/screenshot.png`
- Modify: `README.md`

- [ ] **Step 1: Vérifier le site publié**

Ouvrir l'adresse GitHub Pages dans le navigateur intégré et vérifier :
- qu'il n'y a pas de bandeau de démonstration ;
- que la date des données est cohérente, avec une fin à J-4 ;
- que les navires sont réels ;
- que la fiche est complète, avec le lien Global Fishing Watch ;
- que le lien « Code source » mène au dépôt ;
- qu'il n'y a aucune erreur dans la console.

Refaire ensuite le passage en largeur téléphone.

- [ ] **Step 2: Capture d'écran**

Prendre une capture en largeur bureau avec une fiche navire ouverte et l'enregistrer dans `docs/screenshot.png`. Ajouter ensuite cette ligne sous le titre du README :
```markdown
![Veille australe : globe des TAAF avec la fiche d'un navire](docs/screenshot.png)
```

- [ ] **Step 3: Commit et push**

```bash
git add docs/screenshot.png README.md
git commit -m "Ajoute une capture d'écran au README"
git push
```
