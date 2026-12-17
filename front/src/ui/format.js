/**
 * Formats français de l'interface (règle : nombres au format français avec Intl).
 * Les valeurs affichées sont celles du serveur, seulement mises en forme : jamais recalculées.
 */

const DISTANCE = new Intl.NumberFormat('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const INTEGER = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 0 });
const PERCENT = new Intl.NumberFormat('fr-FR', { style: 'percent', maximumFractionDigits: 0 });
const COST = new Intl.NumberFormat('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 4 });

/**
 * Distance cosinus avec deux décimales et une virgule : 0.4312 donne « 0,43 ».
 * @param {number} value
 * @returns {string} chaîne vide si la valeur n'est pas un nombre fini
 */
export function formatDistance(value) {
  return Number.isFinite(value) ? DISTANCE.format(value) : '';
}

/**
 * Entier au format français : 12345 donne « 12 345 » (espace fine insécable).
 * @param {number} value
 */
export function formatInteger(value) {
  return Number.isFinite(value) ? INTEGER.format(value) : '';
}

/**
 * Pourcentage entier : 0.42 donne « 42 % ».
 * @param {number} ratio entre 0 et 1
 */
export function formatPercent(ratio) {
  return Number.isFinite(ratio) ? PERCENT.format(Math.min(1, Math.max(0, ratio))) : '';
}

/**
 * Coût d'une question, de 2 à 4 décimales : 0.0021 donne « 0,0021 ».
 * L'unité n'est pas ajoutée ici : elle dépend de C (C-01 ne la précise pas encore).
 * @param {number} value
 */
export function formatCost(value) {
  return Number.isFinite(value) ? COST.format(value) : '';
}

/** Libellés des types de documents (la couleur ne porte jamais seule l'information). */
export const TYPE_LABELS = Object.freeze({ pdf: 'PDF', docx: 'DOCX', txt: 'TXT' });

/** Types MIME acceptés, pour déduire le type quand top[].type manque. */
const MIME_TYPES = Object.freeze({
  'application/pdf': 'pdf',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document': 'docx',
  'text/plain': 'txt',
});

/**
 * Type d'un passage (pdf, docx, txt) d'après son champ type, sinon son type MIME.
 * @param {{type?: string, mime_type?: string}} source
 * @returns {'pdf' | 'docx' | 'txt' | null}
 */
export function sourceType(source) {
  if (source?.type && source.type in TYPE_LABELS) return /** @type {any} */ (source.type);
  const mime = String(source?.mime_type ?? '')
    .split(';')[0]
    .trim();
  return /** @type {any} */ (MIME_TYPES[mime] ?? null);
}
