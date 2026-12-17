/**
 * Préréglages de fx-lab : un état du monde reproductible par identifiant (?play=).
 * Tant qu'aucune séquence n'existe (palier 2), un préréglage fixe la station de caméra et les paramètres
 * publics des objets. Les séquences m01 à m10 s'ajouteront ici avec leurs étiquettes.
 */

/**
 * @typedef {object} Preset
 * @property {string} title
 * @property {string} station station de camera-rig.js
 * @property {{state?: string, glow?: number}} [prism]
 * @property {{opacity?: number, brightness?: number, field?: number}} [galaxy]
 */

/** @type {Readonly<Record<string, Preset>>} */
export const PRESETS = Object.freeze({
  monde: {
    title: 'Monde (station accueil)',
    station: 'home',
    prism: { state: 'idle', glow: 0 },
    galaxy: { opacity: 1, brightness: 1, field: 0 },
  },
  prisme: {
    title: 'Prisme en gros plan',
    station: 'lab-prism',
    prism: { state: 'idle', glow: 0.3 },
    galaxy: { opacity: 0.85, brightness: 1, field: 0 },
  },
  galaxie: {
    title: 'Galaxie entière',
    station: 'lab-galaxy',
    prism: { state: 'idle', glow: 0 },
    galaxy: { opacity: 1, brightness: 1.1, field: 0 },
  },
});

export const DEFAULT_PRESET = 'monde';

/**
 * @param {unknown} id
 * @returns {string} identifiant connu, ou le préréglage par défaut
 */
export function presetId(id) {
  return typeof id === 'string' && Object.hasOwn(PRESETS, id) ? id : DEFAULT_PRESET;
}

/**
 * Applique un préréglage au monde, sans transition (captures reproductibles).
 * @param {import('../world/World.js').World} world
 * @param {string} id
 * @param {{immediate?: boolean}} [options]
 * @returns {Preset}
 */
export function applyPreset(world, id, { immediate = true } = {}) {
  const preset = PRESETS[presetId(id)];
  world.cameraRig.goTo(preset.station, { immediate });
  if (preset.prism?.state) world.prism.setState(/** @type {any} */ (preset.prism.state));
  if (preset.prism?.glow !== undefined) world.prism.glow = preset.prism.glow;
  const g = preset.galaxy ?? {};
  if (g.opacity !== undefined) world.galaxy.opacity = g.opacity;
  if (g.brightness !== undefined) world.galaxy.brightness = g.brightness;
  if (g.field !== undefined) world.galaxy.field = g.field;
  return preset;
}
