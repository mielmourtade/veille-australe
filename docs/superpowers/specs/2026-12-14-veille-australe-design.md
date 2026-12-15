# Veille australe — cahier des charges

Date : 14 décembre 2026
Statut : design validé en conversation, en relecture

## 1. Objectif

Un site web public qui montre, sur une carte soignée, les navires présents dans les eaux
des Terres australes et antarctiques françaises (TAAF) au cours des 30 derniers jours :
d'où ils viennent (pavillon, armateur), ce qu'ils sont (type, engin de pêche) et une
**raison probable** de leur présence, déduite de leur comportement.

- **Pour qui** : projet personnel, destiné à un portfolio. Le lien doit s'ouvrir et
  fonctionner seul, sans serveur à entretenir.
- **Réussi si** : on ouvre la page, on voit les navires des 30 derniers jours, on clique
  sur l'un d'eux et on comprend d'où il vient, ce qu'il fait là et sur quoi repose cette
  conclusion.
- **Contraintes** : uniquement des données ouvertes, coût d'exploitation nul, méthode
  transparente (chaque conclusion affiche son niveau de confiance et sa justification).

## 2. Ce que l'outil ne fait pas (limites assumées)

- **Pas de temps réel** : la source (Global Fishing Watch) a environ 96 h de retard.
  La date des données est affichée en permanence.
- **Pas de trajectoire complète** : depuis novembre 2026, l'API ne fournit plus de
  présence par navire avec positions. On connaît la position d'un navire au moment de
  ses *événements* (pêche, rencontre, arrêt, coupure de balise, escale) ; pour un navire
  en simple transit, on connaît les jours et les heures de présence par zone, pas son tracé.
- **Navires sans balise AIS** : invisibles (notamment la plupart des navires militaires).
- **La « raison » est une déduction**, jamais une certitude ; les signaux d'attention
  sont des faits, pas des accusations. L'interface le dit explicitement.
- **Usage non commercial** imposé par les conditions de Global Fishing Watch.

Hors périmètre v1 (pistes v2) : flux temps réel AISStream (exige un serveur permanent),
détections radar satellite de navires sans AIS (jeu `public-global-sar-presence`),
alertes par e-mail, interface en anglais, historique au-delà de 30 jours.

## 3. Zones surveillées

Identifiants Marine Regions (MRGID), utilisés tels quels comme `region id` par l'API
Global Fishing Watch (jeu `public-eez-areas`). Vérifiés le 14/12/2026.

| Clé | Nom affiché | District | Identifiant |
|---|---|---|---|
| `kerguelen` | Kerguelen | Kerguelen | 8387 |
| `crozet` | Crozet | Crozet | 8385 |
| `amsterdam` | Saint-Paul et Amsterdam | Saint-Paul-et-Amsterdam | 8386 |
| `juan-de-nova` | Juan de Nova (revendiquée aussi par Madagascar) | Îles Éparses | 8339 |
| `bassas-da-india` | Bassas da India (revendiqué aussi par Madagascar) | Îles Éparses | 8340 |
| `europa` | Europa (revendiquée aussi par Madagascar) | Îles Éparses | 8341 |
| `glorieuses` | Glorieuses (revendiquées aussi par Madagascar et les Comores) | Îles Éparses | 48945 |
| `tromelin` | Tromelin (revendiquée aussi par Maurice) | Îles Éparses | 48946 |
| `adelie` | Terre Adélie (zone approximative) | Terre Adélie | polygone maison |

**Terre Adélie** : aucune ZEE reconnue (revendications gelées par le traité sur
l'Antarctique). On utilise un polygone approximatif (longitudes 136° E à 142° E, du
littoral jusqu'à 60° S), envoyé à l'API comme géométrie personnalisée et signalé
« zone approximative » dans l'interface.

Ces zones vivent dans `config/zones.json`. Au démarrage de chaque collecte, le script
vérifie que chaque identifiant existe dans la liste `public-eez-areas` de l'API ; sinon
il s'arrête avec une erreur explicite.

## 4. Architecture

```
GitHub Actions (toutes les 6 h)
  └─ tests → scripts/fetch-data.mjs ──► API Global Fishing Watch (clé dans GitHub Secrets)
                 └─ écrit site/data/latest.json (validé avant écriture)
  └─ commit si les données ont changé → déploiement GitHub Pages (dossier site/)

Navigateur ──► site/index.html + app.js ──► site/data/latest.json, zones.geojson, land.geojson
```

- Aucun serveur. La clé API ne quitte jamais GitHub Actions.
- Une seule chaîne d'intégration (`.github/workflows/pages.yml`) déclenchée par la
  planification, à la main, ou par un push sur `main` (dans ce dernier cas, pas de
  collecte : on redéploie seulement). Raison : un commit fait par l'action ne
  redéclenche pas d'autre workflow.
- L'historique git des fichiers de données sert d'archive gratuite. On ne commite que
  si le contenu a changé (le champ d'horodatage de collecte est exclu de la comparaison).

### Arborescence

```
config/zones.json            zones et identifiants (section 3)
config/known-vessels.json    navires d'État, logistique, recherche connus, sourcés
scripts/fetch-data.mjs       point d'entrée de la collecte
scripts/build-geo.mjs        à lancer une fois : contours des zones + terres simplifiés
scripts/lib/gfw-client.mjs   appels HTTP, authentification, réessais, pagination
scripts/lib/normalize.mjs    réponses brutes de l'API → modèle interne
scripts/lib/classify.mjs     règles de « raison probable » et signaux d'attention
scripts/lib/validate.mjs     vérification de la forme de latest.json avant écriture
test/                        tests node:test + fixtures/
site/index.html, app.js, style.css
site/data/latest.json        données réelles (produites par la collecte)
site/data/demo.json          données fictives, marquées comme telles
site/data/zones.geojson      contours simplifiés (Marine Regions)
site/data/land.geojson       terres simplifiées (Natural Earth)
.github/workflows/pages.yml
README.md, LICENSE (MIT)
```

Node 20 ou plus, **aucune dépendance npm** à l'exécution (fetch et node:test sont
natifs). Le site n'a pas d'étape de compilation.

## 5. Collecte des données (`fetch-data.mjs`)

Fenêtre : du jour J-34 au jour J-4 (30 jours se terminant à la dernière date disponible).

1. **Présence par navire et par zone** — 4Wings report, jeu
   `public-global-presence:latest`, `group-by=VESSEL_ID`, `spatial-aggregation=true`,
   `temporal-resolution=DAILY`, une requête par zone. Donne pour chaque navire : jours
   et heures de présence, nom, pavillon, MMSI, type.
2. **Densité du trafic** — même jeu, sans regroupement par navire, résolution spatiale
   basse, agrégé en cellules de 0,5° pour une couche de chaleur légère.
3. **Événements localisés** — Events API, une requête par zone et par jeu :
   `public-global-fishing-events:latest`, `public-global-encounters-events:latest`,
   `public-global-loitering-events:latest`, `public-global-port-visits-events:latest`,
   `public-global-gaps-events:latest`. Pagination complète.
4. **Identité** — Vessels API par lots d'identifiants, avec propriétaires et
   autorisations publiques (CCAMLR, CTOI, etc.).

Requêtes séquentielles. Réessais : 3 tentatives avec attente croissante sur les
erreurs 429 et 5xx. Une erreur d'authentification arrête tout immédiatement.

Les noms exacts des paramètres et des champs de réponse sont confirmés au premier appel
réel, puis figés dans des fixtures de test enregistrées.

### Modèle de `latest.json`

```json
{
  "meta": {
    "generatedAt": "2026-12-14T06:00:00Z",
    "dataStart": "2026-11-10", "dataEnd": "2026-12-10",
    "demo": false,
    "source": "Global Fishing Watch",
    "zones": [{ "key": "kerguelen", "name": "Kerguelen", "approximate": false }]
  },
  "vessels": [{
    "id": "…", "name": "…", "flag": "FRA", "mmsi": "…", "imo": "…", "callsign": "…",
    "vesselType": "fishing", "gearType": "set_longlines",
    "owner": "…", "authorizations": ["CCAMLR"],
    "zones": ["kerguelen"], "presenceHours": 312,
    "firstSeen": "2026-11-12", "lastSeen": "2026-12-08",
    "category": "peche_active", "confidence": "haute",
    "reasons": ["Navire de pêche, 14 épisodes de pêche détectés dans la zone"],
    "alerts": [{ "type": "encounter", "text": "Rencontre en mer le 21 nov." }],
    "gfwUrl": "https://globalfishingwatch.org/map/vessel/…"
  }],
  "events": [{
    "id": "…", "vesselId": "…", "type": "fishing",
    "start": "…", "end": "…", "lat": -49.2, "lon": 69.8,
    "zone": "kerguelen", "durationHours": 9, "otherVesselId": null
  }],
  "density": [[69.5, -49.0, 120]]
}
```

`validate.mjs` vérifie champs obligatoires, types, coordonnées plausibles, catégories
connues et cohérence des références (chaque `vesselId` d'événement existe). Un fichier
invalide n'est jamais écrit.

## 6. Raison probable (`classify.mjs`)

Fonction pure : `classify(vessel, events, knownVessels) → { category, confidence, reasons, alerts }`.
Les règles s'appliquent dans cet ordre ; la première qui correspond fixe la catégorie.

| # | Condition | Catégorie | Confiance |
|---|---|---|---|
| 1 | MMSI ou IMO présent dans `known-vessels.json` | celle du fichier | haute |
| 2 | Type déclaré militaire ou forces de l'ordre | `etat` | moyenne |
| 3 | Pêche, avec ≥ 3 événements de pêche dans les zones | `peche_active` | haute |
| 4 | Pêche, avec 1 ou 2 événements de pêche | `peche_active` | moyenne |
| 5 | Pêche, sans événement de pêche | `peche_transit` | moyenne |
| 6 | Transporteur (`carrier`) ayant rencontré un navire de pêche | `transbordement` | moyenne |
| 7 | Navire de recherche ou sismique | `recherche` | moyenne |
| 8 | Cargo, pétrolier, passagers ou soutage, avec escale dans une zone | `logistique` | moyenne |
| 9 | Cargo, pétrolier, passagers ou soutage, sans escale | `commerce` | moyenne, faible si présence < 6 h |
| 10 | Tout le reste | `indetermine` | faible |

Chaque règle produit au moins une phrase de justification en français dans `reasons`.

**Signaux d'attention** (indépendants de la catégorie, cumulables) :
- interruption du signal AIS dans une zone : « Signal AIS interrompu pendant X h dans la
  zone de … » (sans « pendant X h » si la durée est inconnue) ; « interrompu » plutôt que
  « coupé », car la cause peut être la réception satellite ;
- rencontre en mer : « Rencontre en mer avec … le … » ;
- navire de pêche étranger (pavillon non français : ni FRA, ni ATF pour les TAAF, ni
  un autre territoire d'outre-mer comme REU ou MYT) avec pêche apparente dans une ZEE
  reconnue, donc hors Terre Adélie : « Pêche apparente d'un navire étranger (pavillon …)
  dans la zone de … : à vérifier, cela ne prouve pas une infraction ». Le texte nomme la
  zone au lieu de la dire française, plusieurs îles Éparses étant revendiquées.

**Catégories affichées** : Pêche active, Pêche en transit, Transbordement possible,
Logistique des bases, État / militaire, Recherche scientifique, Commerce en transit,
Indéterminé.

**`known-vessels.json`** : liste courte, chaque entrée avec nom, MMSI et/ou IMO,
catégorie, opérateur et **URL de la source publique** (TAAF, Marine nationale, IFREMER…).
Aucune entrée sans source. Les identifiants sont confirmés via la recherche de
navires de l'API.

## 7. Interface

- **Carte plein écran** (MapLibre GL JS, version figée, chargée depuis un CDN),
  projection globe, fond océan sombre, sans tuiles externes :
  terres (`land.geojson`), contours des zones (`zones.geojson`), graticule, couche de
  densité discrète, événements en points colorés par catégorie, anneau rouge pour les
  navires avec signal d'attention.
- **Panneau gauche** : nom du site, date des données et de la mise à jour, compteurs
  (navires, pêche, alertes), boutons de zone (recentrent la carte ; Terre Adélie déplace
  la vue au sud de l'Australie), filtres par catégorie et pavillon, liste des navires.
- **Fiche navire** (à la sélection, depuis la liste ou la carte) : nom, pavillon, type,
  raison probable avec confiance et justification, armateur, autorisations, présence,
  chronologie des événements, lien vers Global Fishing Watch. La carte se centre sur
  ses événements.
- **Lien partageable** : l'adresse contient le navire ou la zone sélectionnés (`#v=…`, `#z=…`).
- **Pied de page** : sources et attributions, encadré « Limites » (section 2).
- **Téléphone** (< 768 px) : carte plein écran, liste et fiche dans un tiroir en bas.
- **Accessibilité** : liste utilisable au clavier, catégories distinguées par couleur
  *et* forme, contrastes suffisants sur fond sombre.
- Interface en français ; README en français avec un résumé en anglais.

## 8. Mode démonstration

`demo.json` contient des navires et événements **fictifs** (noms inventés, MMSI
`000000xxx`, pavillon FRA pour les navires « français » fictifs et codes XXX/YYY/ZZZ
pour les étrangers, `meta.demo = true`), générés de façon déterministe par
`scripts/make-demo.mjs` avec la même chaîne que les données réelles. Le site l'utilise
si `latest.json` est absent
ou si l'adresse contient `?demo=1`. Un bandeau permanent « Démonstration — données
fictives » s'affiche alors. Cela permet de publier le site avant d'avoir la clé API.

## 9. Gestion des erreurs

- **Collecte** : toute erreur non récupérée arrête le script avec un message clair ;
  rien n'est commité, le site garde les dernières données ; GitHub signale l'échec.
- **Site** : si `latest.json` ne se charge pas, bandeau d'erreur et proposition
  d'afficher la démo. Si la dernière collecte (`meta.generatedAt`) date de plus de
  48 h, bandeau « mise à jour en retard ».
- Les textes venant de l'API (noms, armateurs) sont insérés comme texte, jamais comme HTML.

## 10. Tests

- `node --test` : règles de classification (chaque ligne du tableau de la section 6 et
  chaque signal), normalisation à partir de fixtures, validation de `latest.json`
  (cas valides et invalides).
- Fixtures : d'abord écrites à partir des formats documentés, puis remplacées par des
  réponses réelles enregistrées dès que la clé est disponible.
- Les tests tournent dans la chaîne GitHub avant chaque collecte.
- Interface : vérification manuelle dans le navigateur en largeur bureau et téléphone,
  avec la démo puis avec les données réelles.

## 11. Publication

- Dépôt GitHub public `veille-australe`, sur le compte de l'utilisateur, après son accord.
- GitHub Pages en mode « GitHub Actions ».
- L'utilisateur crée lui-même son compte Global Fishing Watch et ajoute la clé comme
  secret `GFW_TOKEN` dans le dépôt (Claude ne manipule pas la clé).

## 12. Licences et attributions

- Code : MIT.
- Données navires : Global Fishing Watch, usage non commercial, attribution affichée.
- Contours des zones : Flanders Marine Institute, Maritime Boundaries Geodatabase
  (marineregions.org), CC BY 4.0.
- Terres : Natural Earth, domaine public.
