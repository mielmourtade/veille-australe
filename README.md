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
   - les événements localisés : pêche apparente, rencontres en mer, arrêts prolongés, interruptions du signal AIS et escales ;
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

3. **Signaux d'attention** : interruption du signal AIS dans une zone, rencontre en mer, pêche apparente d'un navire étranger dans une zone économique reconnue (donc pas en Terre Adélie). Ce sont des faits observés, jamais des accusations.
4. **Validation** (`scripts/lib/validate.mjs`) : un fichier mal formé n'est jamais publié. Le site garde alors les dernières données.

## Limites

- Les données ont environ **4 jours de retard** : ce n'est pas du temps réel.
- Seuls les navires qui émettent une **balise AIS** sont visibles ; la plupart des navires militaires l'éteignent.
- La position d'un navire n'est connue qu'au moment de ses **événements**, pas sur toute sa route.
- La raison affichée est une **déduction**, accompagnée d'un niveau de confiance.
- Une **interruption du signal AIS** peut venir d'une mauvaise réception satellite, fréquente dans l'océan Austral : ce n'est pas forcément une coupure volontaire.
- La souveraineté française sur les îles Éparses est contestée : Madagascar revendique les Glorieuses, Juan de Nova, Europa et Bassas da India, les Comores revendiquent aussi les Glorieuses, et Maurice revendique Tromelin. La Terre Adélie n'a pas de zone économique reconnue, donc sa zone est approximative.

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
