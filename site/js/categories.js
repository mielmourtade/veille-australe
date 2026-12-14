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
  gap: 'Signal AIS interrompu',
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
