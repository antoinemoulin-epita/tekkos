/**
 * Hasard reproductible du monde (THE_PLAN §4.5) : mêmes tirages pour une même graine,
 * pour que fx-lab et les captures Playwright donnent la même image.
 * Aucun module du monde n'appelle Math.random() directement.
 */

/**
 * Générateur mulberry32 : rapide, 32 bits, suffisant pour du visuel (pas pour de la cryptographie).
 * @param {number} seed graine entière (les décimales sont tronquées)
 * @returns {() => number} fonction qui renvoie un nombre dans [0, 1)
 */
export function mulberry32(seed) {
  let a = seed >>> 0;
  return function next() {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Mélange d'un entier en 32 bits (finaliseur de MurmurHash3).
 * Sert à dériver une valeur stable d'un identifiant (chunk_id, id de document).
 * @param {number} value
 * @returns {number} entier non signé sur 32 bits
 */
export function hash32(value) {
  let h = value >>> 0;
  h ^= h >>> 16;
  h = Math.imul(h, 0x85ebca6b);
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35);
  h ^= h >>> 16;
  return h >>> 0;
}

/**
 * Valeur stable dans [0, 1) pour un identifiant et un canal (0, 1, 2… pour plusieurs tirages indépendants).
 * @param {number} id
 * @param {number} [channel]
 * @returns {number}
 */
export function hash01(id, channel = 0) {
  return hash32((id >>> 0) ^ Math.imul(channel + 1, 0x9e3779b1)) / 4294967296;
}

/**
 * Graine lisible depuis un paramètre d'URL ou une valeur quelconque ; 1 par défaut.
 * @param {unknown} value
 * @returns {number}
 */
export function toSeed(value) {
  const n = Number.parseInt(String(value ?? ''), 10);
  return Number.isFinite(n) && n >= 0 ? n >>> 0 : 1;
}
