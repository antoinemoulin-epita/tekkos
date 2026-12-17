/**
 * Galaxie v0 (palier 1) : une étoile par passage, une constellation par document, poussière de fond.
 * Un seul `Points`, donc un seul appel de dessin (plus un dans la passe de transmission du prisme).
 *
 * Le matériau n'est pas « transparent » au sens de three : avec un mélange additif, il est rangé parmi
 * les objets opaques, donc rendu dans la passe de transmission. Les étoiles restent visibles à travers
 * le verre du prisme. Le mélange additif s'applique quand même (WebGLState ignore `transparent` hors
 * NormalBlending) ; depthWrite reste faux.
 *
 * Ordre du tampon : [étoiles réelles | ancres des documents | poussière]. L'indice d'une étoile réelle
 * est celui de layout.index (chunk_id vers indice).
 */
import {
  AdditiveBlending,
  BufferAttribute,
  BufferGeometry,
  Color,
  DynamicDrawUsage,
  Points,
  ShaderMaterial,
  Vector3,
} from 'three';
import vertexShader from '../shaders/galaxy.vert.glsl';
import fragmentShader from '../shaders/galaxy.frag.glsl';
import { DUST_TYPE, dustField, layoutConstellations } from '../world/layout.js';
import { PALETTE } from '../world/palette.js';
import { mulberry32 } from '../world/rng.js';

const DUST_COUNT = Object.freeze({ ultra: 2400, haute: 1600, basse: 700, repli: 0 });
const STAR_CAP = Object.freeze({ ultra: 20000, haute: 20000, basse: 8000, repli: 0 });
/** Taille de base (unités du monde) et gain d'éclat par niveau : sans bloom, la basse compense un peu. */
const LOOK = Object.freeze({
  ultra: { size: 0.08, gain: 1 },
  haute: { size: 0.08, gain: 1 },
  basse: { size: 0.09, gain: 1.25 },
});
const SIZE_STAR = 1;
const SIZE_ANCHOR = 2.4;
const SIZE_DUST = 0.75;
/** Rotation lente de toute la galaxie (radians par seconde de temps de mouvement). */
const SPIN = 0.008;
const DUST_SEED = 0x7e5c0;

/**
 * @typedef {import('../world/layout.js').GalaxyLayout} GalaxyLayout
 * @typedef {{renderer?: any, scene?: any, camera?: any, quality: string, reducedMotion?: boolean,
 *   rng?: () => number}} ObjectContext
 */

export class Galaxy {
  /**
   * @param {ObjectContext} ctx
   */
  constructor(ctx) {
    this.quality = ctx.quality;
    this.reducedMotion = Boolean(ctx.reducedMotion);
    this._brightness = 1;
    /** @type {GalaxyLayout} */
    this.layout = layoutConstellations(null);
    this._data = null;
    this._dust = null;

    this.material = new ShaderMaterial({
      vertexShader,
      fragmentShader,
      uniforms: {
        uTime: { value: 0 },
        uScale: { value: 800 },
        uSize: { value: 0.07 },
        uPixelRatio: { value: 1 },
        uTwinkle: { value: this.reducedMotion ? 0 : 1 },
        uOpacity: { value: 1 },
        uBrightness: { value: 1 },
        uField: { value: 0 },
        uHitBoost: { value: 1.2 },
        uColors: {
          value: [
            new Color(PALETTE.pdf),
            new Color(PALETTE.docx),
            new Color(PALETTE.txt),
            new Color(PALETTE.dim),
          ],
        },
        uFarColor: { value: new Color(PALETTE.cold) },
      },
      blending: AdditiveBlending,
      transparent: false,
      depthWrite: false,
      depthTest: true,
    });

    this._applyLook();
    this.object3d = new Points(this._buildGeometry(), this.material);
    this.object3d.name = 'Galaxy';
    this.object3d.frustumCulled = false;
  }

  // --- Paramètres animables (séquences) ---

  /** Apparition globale, 0 à 1. */
  get opacity() {
    return this.material.uniforms.uOpacity.value;
  }
  set opacity(value) {
    this.material.uniforms.uOpacity.value = value;
  }

  /** Multiplicateur d'éclat, 1 par défaut. */
  get brightness() {
    return this._brightness;
  }
  set brightness(value) {
    this._brightness = value;
    this._applyLook();
  }

  /** Force de la coloration par distance (0 : couleurs de type, 1 : distances de la question). */
  get field() {
    return this.material.uniforms.uField.value;
  }
  set field(value) {
    this.material.uniforms.uField.value = value;
  }

  // --- Données ---

  /** Nombre d'étoiles affichées (passages réels, après échantillonnage éventuel). */
  get count() {
    return this.layout.count;
  }

  /** Nombre de passages reçus du serveur. */
  get total() {
    return this.layout.total;
  }

  /** Vrai si toutes les étoiles ne sont pas affichées (au-delà du plafond du niveau). */
  get sampled() {
    return this.layout.sampled;
  }

  /** Documents avec leur centre de constellation et leur nombre de passages. */
  get documents() {
    return this.layout.documents;
  }

  /**
   * Remplace les données (réponse de galaxy_data.php ou fixtures de fx-lab).
   * @param {{documents?: Array<{id: number, title: string, type: string}>,
   *   stars?: Array<{chunk_id: number, document_id: number, position: number}>} | null} data
   * @returns {{count: number, total: number, sampled: boolean}}
   */
  setData(data) {
    this._data = data ?? null;
    this._rebuild();
    return { count: this.count, total: this.total, sampled: this.sampled };
  }

  /**
   * Position monde d'une étoile.
   * @param {number} chunkId
   * @param {Vector3} [target]
   * @returns {Vector3 | null}
   */
  getStarPosition(chunkId, target = new Vector3()) {
    const i = this.layout.index.get(chunkId);
    if (i === undefined) return null;
    const p = this.layout.positions;
    this.object3d.updateWorldMatrix(true, false);
    return target.set(p[i * 3], p[i * 3 + 1], p[i * 3 + 2]).applyMatrix4(this.object3d.matrixWorld);
  }

  /**
   * Centre monde de la constellation d'un document.
   * @param {number} documentId
   * @param {Vector3} [target]
   * @returns {Vector3 | null}
   */
  getDocumentCenter(documentId, target = new Vector3()) {
    const doc = this.layout.documents.find((d) => d.id === documentId);
    if (!doc) return null;
    this.object3d.updateWorldMatrix(true, false);
    return target.fromArray(doc.center).applyMatrix4(this.object3d.matrixWorld);
  }

  /**
   * Distances d'une question (M5). Les étoiles absentes de la table restent lointaines (1).
   * Ne change pas `field` : la séquence l'anime de 0 à 1.
   * @param {Map<number, number> | null} distances chunk_id vers distance cosinus
   */
  setDistances(distances) {
    const attr = this.object3d.geometry.getAttribute('aDist');
    const n = this.layout.count;
    attr.array.fill(1, 0, n);
    if (distances) {
      for (const [chunkId, distance] of distances) {
        const i = this.layout.index.get(chunkId);
        if (i !== undefined) attr.array[i] = distance;
      }
    }
    if (n > 0) {
      attr.addUpdateRange(0, n);
      attr.needsUpdate = true;
    }
  }

  /**
   * Allume les étoiles du top-K (rang 1 à K). Une liste vide les éteint toutes.
   * @param {number[]} chunkIds dans l'ordre du classement
   */
  setHits(chunkIds) {
    const attr = this.object3d.geometry.getAttribute('aHit');
    const n = this.layout.count;
    attr.array.fill(0, 0, n);
    chunkIds.forEach((chunkId, rank) => {
      const i = this.layout.index.get(chunkId);
      if (i !== undefined) attr.array[i] = rank + 1;
    });
    if (n > 0) {
      attr.addUpdateRange(0, n);
      attr.needsUpdate = true;
    }
  }

  /** Éteint le top-K et retire la coloration par distance. */
  clearHits() {
    this.setHits([]);
    this.setDistances(null);
    this.field = 0;
  }

  // --- Cycle de vie ---

  /**
   * Taille de l'image : appelée par World au redimensionnement.
   * @param {number} bufferHeight hauteur du tampon de dessin en pixels
   * @param {number} fov champ vertical de la caméra en degrés
   * @param {number} pixelRatio
   */
  setViewport(bufferHeight, fov, pixelRatio) {
    const u = this.material.uniforms;
    u.uScale.value = bufferHeight / (2 * Math.tan((fov * Math.PI) / 360));
    u.uPixelRatio.value = pixelRatio;
  }

  /**
   * @param {number} _dt durée de l'image (s)
   * @param {number} t temps de mouvement (s), figé en mouvement réduit
   */
  update(_dt, t) {
    this.material.uniforms.uTime.value = t;
    this.object3d.rotation.y = t * SPIN;
  }

  /** @param {string} level */
  setQuality(level) {
    if (level === this.quality) return;
    this.quality = level;
    this._dust = null;
    this._applyLook();
    this._rebuild();
  }

  /** @param {boolean} reduced */
  setReducedMotion(reduced) {
    this.reducedMotion = reduced;
    this.material.uniforms.uTwinkle.value = reduced ? 0 : 1;
  }

  dispose() {
    this.object3d.geometry.dispose();
    this.material.dispose();
    this.object3d.removeFromParent();
  }

  // --- Interne ---

  _applyLook() {
    const look = LOOK[this.quality] ?? LOOK.haute;
    const u = this.material.uniforms;
    u.uSize.value = look.size;
    u.uBrightness.value = this._brightness * look.gain;
  }

  _rebuild() {
    this.layout = layoutConstellations(this._data, { maxStars: STAR_CAP[this.quality] ?? STAR_CAP.haute });
    const old = this.object3d.geometry;
    this.object3d.geometry = this._buildGeometry();
    old.dispose();
  }

  _buildGeometry() {
    const layout = this.layout;
    const dustCount = DUST_COUNT[this.quality] ?? DUST_COUNT.haute;
    if (!this._dust || this._dust.seeds.length !== dustCount) {
      // Graine fixe : le fond étoilé est le même pour tout le monde et à chaque visite.
      this._dust = dustField(dustCount, mulberry32(DUST_SEED));
    }
    const stars = layout.count;
    const anchors = layout.documents.length;
    const total = stars + anchors + dustCount;

    const position = new Float32Array(total * 3);
    const aType = new Float32Array(total);
    const aSeed = new Float32Array(total);
    const aSize = new Float32Array(total);
    const aDist = new Float32Array(total).fill(1);
    const aHit = new Float32Array(total);

    position.set(layout.positions, 0);
    aType.set(layout.types, 0);
    aSeed.set(layout.seeds, 0);
    aSize.fill(SIZE_STAR, 0, stars);

    layout.documents.forEach((doc, k) => {
      const i = stars + k;
      position.set(doc.center, i * 3);
      aType[i] = doc.typeCode;
      aSeed[i] = (doc.id * 0.618034) % 1;
      aSize[i] = SIZE_ANCHOR;
    });

    const dustStart = stars + anchors;
    position.set(this._dust.positions, dustStart * 3);
    aSeed.set(this._dust.seeds, dustStart);
    aType.fill(DUST_TYPE, dustStart);
    aSize.fill(SIZE_DUST, dustStart);

    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new BufferAttribute(position, 3));
    geometry.setAttribute('aType', new BufferAttribute(aType, 1));
    geometry.setAttribute('aSeed', new BufferAttribute(aSeed, 1));
    geometry.setAttribute('aSize', new BufferAttribute(aSize, 1));
    geometry.setAttribute('aDist', new BufferAttribute(aDist, 1).setUsage(DynamicDrawUsage));
    geometry.setAttribute('aHit', new BufferAttribute(aHit, 1).setUsage(DynamicDrawUsage));
    return geometry;
  }
}
