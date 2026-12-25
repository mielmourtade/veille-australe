# Veille australe

**Ce site montre quels navires fréquentent les eaux des Terres australes et antarctiques françaises (TAAF), d'où ils viennent et pourquoi ils s'y trouvent.**

Veille australe affiche sur un globe les navires détectés au cours des trente derniers jours dans les zones maritimes de Kerguelen, de Crozet, de Saint-Paul-et-Amsterdam, des îles Éparses et de la Terre Adélie. Le site indique pour chaque navire son pavillon, son armateur, son type et ses autorisations de pêche publiques. Il propose aussi une **raison probable** de sa présence, accompagnée d'un niveau de confiance et d'une justification.

Le site s'actualise automatiquement toutes les six heures. Il fonctionne sans serveur et n'utilise que des données ouvertes.

## Fonctionnement

```mermaid
flowchart LR
  A[GitHub Actions<br/>toutes les six heures] -->|jeton secret| B[Interface de Global Fishing Watch]
  B --> C[Normalisation]
  C --> D[Raison probable<br/>et signaux]
  D --> E[Validation]
  E -->|en cas de changement| F[site/data/latest.json]
  F --> G[GitHub Pages]
  G --> H[Globe MapLibre]
```

### Collecte des données

Le programme `scripts/fetch-data.mjs` interroge Global Fishing Watch pour chacune des neuf zones. Il relève la présence des navires jour par jour ainsi que la densité du trafic. Il recueille aussi les événements localisés, à savoir la pêche apparente, les rencontres en mer, les arrêts prolongés, les interruptions du signal AIS (système d'identification automatique) et les escales. Il établit enfin l'identité des navires et la compare aux registres publics.

### Détermination de la raison probable

Le programme `scripts/lib/classify.mjs` applique des règles simples et lisibles dans l'ordre du tableau suivant.

| Catégorie | Critère retenu |
|---|---|
| État ou armée, logistique, recherche | Le navire figure dans une liste établie à partir de sources citées (`config/known-vessels.json`). |
| État ou armée | La balise déclare un navire militaire ou un navire d'autorité. |
| Pêche active | Une activité de pêche du navire de pêche a été détectée dans la zone. |
| Pêche en transit | Aucune activité de pêche du navire de pêche n'a été détectée. |
| Transbordement possible | Le transporteur frigorifique a rencontré un navire de pêche en mer. |
| Recherche scientifique | Le navire est destiné à la recherche ou à la prospection sismique. |
| Logistique des bases | Le cargo, le pétrolier, le navire à passagers ou le navire de soutage a fait escale. |
| Commerce en transit | Un navire de l'un de ces quatre types n'a pas fait escale. |
| Indéterminé | Aucun élément ne permet de conclure. |

### Signaux d'attention

Le site signale les interruptions du signal AIS dans une zone et les rencontres en mer. Il signale également la pêche apparente d'un navire étranger dans une zone économique reconnue, ce qui exclut la Terre Adélie. Ces signaux décrivent des faits observés et ne constituent jamais des accusations.

### Validation

Le programme `scripts/lib/validate.mjs` empêche la publication de tout fichier mal formé. Le site conserve dans ce cas les dernières données valides.

## Limites

1. Les données ont environ **quatre jours de retard** et ne sont donc pas diffusées en temps réel.
2. Seuls les navires qui émettent un **signal AIS** sont visibles, or la plupart des navires militaires éteignent leur balise.
3. La position d'un navire n'est connue qu'au moment de ses **événements** et non sur l'ensemble de sa route.
4. La raison affichée est une **déduction** assortie d'un niveau de confiance.
5. Une **interruption du signal AIS** n'est pas nécessairement volontaire, car elle peut provenir d'une mauvaise réception par satellite, fréquente dans l'océan Austral.
6. La souveraineté française sur les îles Éparses est contestée. Madagascar revendique les Glorieuses, Juan de Nova, Europa et Bassas da India. Les Comores revendiquent aussi les Glorieuses et Maurice revendique Tromelin.
7. La Terre Adélie n'a pas de zone économique reconnue et le tracé de sa zone est donc approximatif.

## Utilisation du projet

Le projet requiert Node 20 ou une version ultérieure. Il ne nécessite l'installation d'aucune dépendance.

La commande suivante exécute les tests.

```bash
npm test
```

La commande suivante prépare les données de démonstration.

```bash
npm run demo
```

La commande suivante lance le site sur votre ordinateur.

```bash
npm run serve
```

Ouvrez ensuite l'adresse http://localhost:8080. Le site affiche les données de démonstration tant que le fichier `site/data/latest.json` n'existe pas.

Pour collecter des données réelles, créez un jeton gratuit sur le [site de Global Fishing Watch](https://globalfishingwatch.org/our-apis/), puis exécutez la commande suivante.

```bash
GFW_TOKEN=votre_jeton npm run fetch
```

## Publication de votre propre copie

1. Ouvrez les réglages du dépôt, puis la rubrique **Pages**, et choisissez **GitHub Actions** comme source.
2. Ouvrez la rubrique **Secrets and variables** des réglages, puis la page **Actions**, et ajoutez le secret `GFW_TOKEN`.
3. Ouvrez l'onglet **Actions** du dépôt et lancez la procédure « Collecte et publication ».

## Sources et licences

Le code est distribué sous licence MIT.

Les données relatives aux navires et aux événements proviennent de [Global Fishing Watch](https://globalfishingwatch.org) et sont réservées à un usage non commercial.

Les zones maritimes proviennent de la base *Maritime Boundaries Geodatabase* du Flanders Marine Institute, disponible sur [marineregions.org](https://www.marineregions.org) sous licence CC BY 4.0.

Le tracé des terres provient de [Natural Earth](https://www.naturalearthdata.com) et appartient au domaine public.
