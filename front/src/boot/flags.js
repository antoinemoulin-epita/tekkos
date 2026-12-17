/**
 * Paramètres d'URL lus au démarrage : ?quality=, ?seed=, ?debug.
 * Valeurs brutes : la validation du niveau se fait dans boot/quality.js.
 */

/**
 * @param {string} [search] chaîne de requête (location.search par défaut)
 * @returns {{quality: string | null, seed: number | null, debug: boolean}}
 */
export function readFlags(search = globalThis.location?.search ?? '') {
  const params = new URLSearchParams(search);
  const seed = Number.parseInt(params.get('seed') ?? '', 10);
  return {
    quality: params.get('quality'),
    seed: Number.isFinite(seed) && seed >= 0 ? seed : null,
    debug: params.has('debug') && params.get('debug') !== '0',
  };
}
