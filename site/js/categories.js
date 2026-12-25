export const CATEGORIES = [
  { key: 'peche_active', label: 'Pêche active' },
  { key: 'peche_transit', label: 'Pêche en transit' },
  { key: 'transbordement', label: 'Transbordement possible' },
  { key: 'logistique', label: 'Logistique des bases' },
  { key: 'etat', label: 'État ou armée' },
  { key: 'recherche', label: 'Recherche scientifique' },
  { key: 'commerce', label: 'Commerce en transit' },
  { key: 'indetermine', label: 'Indéterminé' },
];

export const CATEGORY_KEYS = CATEGORIES.map((c) => c.key);
const BY_KEY = new Map(CATEGORIES.map((c) => [c.key, c]));
export function categoryOf(key) {
  return BY_KEY.get(key) ?? BY_KEY.get('indetermine');
}

// L'État prend toujours une majuscule, même au milieu d'une phrase.
export function categoryInSentence(key) {
  const { label } = categoryOf(key);
  return label.startsWith('État') ? label : label.toLowerCase();
}

export const CONFIDENCE_LABELS = { haute: 'Niveau de confiance élevé', moyenne: 'Niveau de confiance moyen', faible: 'Niveau de confiance faible' };
export const CONFIDENCES = Object.keys(CONFIDENCE_LABELS);

export const EVENT_TYPES = {
  fishing: 'Activité de pêche',
  encounter: 'Rencontre en mer',
  loitering: 'Arrêt prolongé en mer',
  gap: 'Interruption du signal AIS',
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
  cargo_or_tanker: 'Navire de commerce',
  passenger: 'Navire à passagers',
  bunker: 'Navire de soutage',
  seismic_vessel: 'Navire sismique',
  research: 'Navire de recherche',
  gear: 'Engin de pêche équipé d’une balise',
  other: 'Autre type de navire',
  other_non_fishing: 'Autre type de navire',
  discrepancy: 'Type incohérent',
};
export function vesselTypeLabel(type) {
  return VESSEL_TYPE_LABELS[type] ?? 'Type inconnu';
}

const GEAR_LABELS = {
  set_longlines: 'palangre de fond',
  drifting_longlines: 'palangre dérivante',
  trawlers: 'chalut',
  purse_seines: 'senne coulissante',
  tuna_purse_seines: 'senne à thon',
  other_purse_seines: 'senne coulissante',
  seiners: 'senne',
  other_seines: 'senne',
  pole_and_line: 'canne',
  trollers: 'ligne de traîne',
  set_gillnets: 'filet maillant',
  fixed_gear: 'engin fixe',
  pots_and_traps: 'casiers',
  squid_jigger: 'pêche au calmar',
  dredge_fishing: 'drague',
};
export function gearLabel(gear) {
  return GEAR_LABELS[gear] ?? null;
}

const AUTHORIZATION_LABELS = {
  CCAMLR: 'Commission pour la conservation de la faune et de la flore marines de l’Antarctique',
  CCSBT: 'Commission pour la conservation du thon rouge du Sud',
  FFA: 'Agence des pêches du Forum des îles du Pacifique',
  GFCM: 'Commission générale des pêches pour la Méditerranée',
  IATTC: 'Commission interaméricaine du thon tropical',
  ICCAT: 'Commission internationale pour la conservation des thonidés de l’Atlantique',
  IOTC: 'Commission des thons de l’océan Indien',
  NAFO: 'Organisation des pêches de l’Atlantique du Nord',
  NEAFC: 'Commission des pêches de l’Atlantique du Nord',
  NPFC: 'Commission des pêches du Pacifique Nord',
  SEAFO: 'Organisation des pêches de l’Atlantique du Sud',
  SIOFA: 'Accord relatif aux pêches dans le sud de l’océan Indien',
  SPRFMO: 'Organisation régionale de gestion des pêches du Pacifique Sud',
  WCPFC: 'Commission des pêches du Pacifique occidental et central',
};
export function authorizationLabel(code) {
  return AUTHORIZATION_LABELS[code] ?? code;
}
