/**
 * Point d'entrée unique de troika-three-text pour le monde (API-VERIFIEES §2.6 et §3.4).
 *
 * - `configureTextBuilder({ useWorker: false })` est appelé ici, à l'import, avant tout `Text` : le worker
 *   de troika réévalue du code reçu en texte, ce que la CSP stricte interdit.
 * - Police auto-hébergée : JetBrains Mono 400 latin en .woff (troika ne lit pas le .woff2), importée en
 *   `?url` : servie par notre domaine sous /build/assets/.
 * - Un caractère absent de la police déclencherait le téléchargement d'une police de secours depuis un CDN
 *   (connect-src 'self' l'interdit) : le texte passe par sanitizeLabelText(), qui ne garde que des
 *   caractères couverts par le sous-ensemble latin.
 *
 * Tout module du monde qui affiche du texte 3D importe troika par ce fichier, jamais directement.
 */
import { BatchedText, configureTextBuilder, preloadFont, Text } from 'troika-three-text';
import monoFontUrl from '@fontsource/jetbrains-mono/files/jetbrains-mono-latin-400-normal.woff?url';

configureTextBuilder({ useWorker: false });

export { BatchedText, Text, monoFontUrl };

/** Caractères des étiquettes de distance (chiffres, séparateurs français, signes). */
export const LABEL_CHARACTERS = '0123456789,. -';

/** Tout caractère hors de cette liste est retiré (pas de police de secours téléchargée). */
const ALLOWED = /[^0-9A-Za-z ,.;:!?'()%/+\-À-ÿ]/g;

/**
 * Garde les seuls caractères couverts par le sous-ensemble latin de la police.
 * @param {unknown} text
 * @returns {string}
 */
export function sanitizeLabelText(text) {
  return String(text ?? '')
    .replace(/[\u202F\u00A0]/g, ' ')
    .replace(ALLOWED, '');
}

/**
 * Titre d'un document pour la carte (M10) : apostrophes et guillemets typographiques ramenés à des
 * caractères de la police, caractères hors du sous-ensemble latin retirés (pas de police de secours en
 * ligne), coupé à `max` caractères avec « … ».
 * @param {unknown} text
 * @param {number} [max]
 * @returns {string}
 */
export function sanitizeTitleText(text, max = 40) {
  const clean = String(text ?? '')
    .replace(/[\u2018\u2019\u02BC]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[^\s\u0020-\u007E\u00A0-\u00FF\u0152\u0153\u2013\u2014\u2026]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  const chars = [...clean];
  return chars.length > max
    ? `${chars
        .slice(0, max - 1)
        .join('')
        .trimEnd()}…`
    : clean;
}

const DISTANCE_FORMAT = new Intl.NumberFormat('fr-FR', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

/**
 * Distance au format français, deux décimales : 0.4312 → « 0,43 » (THE_PLAN §6 M5).
 * @param {number} distance
 * @returns {string} chaîne vide si la valeur n'est pas un nombre
 */
export function formatDistance(distance) {
  if (!Number.isFinite(distance)) return '';
  return sanitizeLabelText(DISTANCE_FORMAT.format(distance));
}

/**
 * Promesse résolue quand la mise en page des glyphes d'un Text est prête.
 *
 * `Text.sync(callback)` de troika n'appelle pas le rappel quand rien n'a changé depuis la dernière mise
 * en page (texte et réglages identiques : cas d'une étiquette réutilisée qui garde le même texte), ni
 * quand une mise en page lancée ailleurs (rendu) est déjà en cours. On écoute donc aussi l'événement
 * `synccomplete`, et l'on résout tout de suite s'il n'y a rien à faire.
 * @param {import('troika-three-text').Text} text
 * @returns {Promise<void>}
 */
export function whenSynced(text) {
  return new Promise((resolve) => {
    let settled = false;
    const done = () => {
      if (settled) return;
      settled = true;
      text.removeEventListener?.('synccomplete', done);
      resolve();
    };
    text.addEventListener?.('synccomplete', done);
    text.sync(done);
    // Drapeaux internes de troika (0.54) : rien à synchroniser et aucune synchronisation en cours.
    const t = /** @type {any} */ (text);
    if (!settled && t._needsSync === false && !t._isSyncing) done();
  });
}

/** @type {Promise<void> | null} */
let preloading = null;

/**
 * Prépare la police et les glyphes des étiquettes (évite une saccade à la première étiquette).
 * @returns {Promise<void>}
 */
export function preloadLabelFont() {
  preloading ??= new Promise((resolve) => {
    preloadFont({ font: monoFontUrl, characters: LABEL_CHARACTERS }, () => resolve());
  });
  return preloading;
}
