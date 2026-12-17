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
 *
 * Palier 2 :
 * - M4 : addStars() ajoute les étoiles d'un document déposé sans recalculer les autres ; `birth` les
 *   fait apparaître (éclat bref à l'arrivée) au rythme des particules de la feuille ;
 * - M5 : setRetrieval() pose les distances réelles (`field`), le seuil et le top-K ; l'onde de choc
 *   (setShockOrigin, shockRadius, shockWidth, shockGlow) colore les étoiles en passant ; `ignite`
 *   allume le top-K rang par rang ; highlight() et pickHit() relient étoiles et citations.
 * Aucun de ces réglages n'ajoute d'appel de dessin : tout passe par les uniforms et deux attributs.
 */
import {
  AdditiveBlending,
  BufferAttribute,
  BufferGeometry,
  Color,
  DynamicDrawUsage,
  Matrix4,
  Points,
  ShaderMaterial,
  Vector3,
} from 'three';
import vertexShader from '../shaders/galaxy.vert.glsl';
import fragmentShader from '../shaders/galaxy.frag.glsl';
import { DUST_TYPE, dustField, layoutConstellations, layoutDocument } from '../world/layout.js';
import { PALETTE } from '../world/palette.js';
import { mulberry32 } from '../world/rng.js';
import { pointScale } from '../world/screen.js';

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
/** Rayon d'onde « au repos » : au-delà de toute étoile, la coloration par distance s'applique partout. */
const SHOCK_IDLE = 1e4;
/** Seuil par défaut (RAG_MAX_DISTANCE de CONTRACTS C-01) tant qu'aucune question n'a été posée. */
const DEFAULT_THRESHOLD = 0.5;
/** Tous les rangs allumés (valeur par défaut de `ignite`). */
const IGNITE_ALL = 99;
/** Rayon de capture de pickHit(), en pixels CSS. */
const PICK_RADIUS = 22;

const _v = new Vector3();
const _origin = new Vector3();
const _inverse = new Matrix4();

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
    /** @type {number[]} top-K courant, dans l'ordre des rangs (rang = indice + 1) */
    this._hits = [];
    /** @type {Map<number, number>} chunk_id vers rang (1..K) */
    this._hitRanks = new Map();
    this._birth = 1;
    this._birthTail = 0.1;
    this.camera = ctx.camera ?? null;
    this._viewW = 1280;
    this._viewH = 720;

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
        uThreshold: { value: DEFAULT_THRESHOLD },
        uShockOrigin: { value: new Vector3() },
        uShockRadius: { value: SHOCK_IDLE },
        uShockWidth: { value: 1.6 },
        uShockGlow: { value: 0 },
        uHitBoost: { value: 1.2 },
        uIgnite: { value: IGNITE_ALL },
        uHighlight: { value: 0 },
        uBirth: { value: 1.1 },
        uColors: {
          value: [
            new Color(PALETTE.pdf),
            new Color(PALETTE.docx),
            new Color(PALETTE.txt),
            new Color(PALETTE.dim),
          ],
        },
        uFarColor: { value: new Color(PALETTE.cold) },
        uNearColor: { value: new Color(PALETTE.answer) },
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

  /** Seuil de distance de la question (étoiles plus proches : chaudes ; au-delà : froides). */
  get threshold() {
    return this.material.uniforms.uThreshold.value;
  }
  set threshold(value) {
    if (Number.isFinite(value)) this.material.uniforms.uThreshold.value = value;
  }

  /** Rayon de l'onde de choc (unités du monde). Au repos : très grand (toutes les étoiles sont « passées »). */
  get shockRadius() {
    return this.material.uniforms.uShockRadius.value;
  }
  set shockRadius(value) {
    this.material.uniforms.uShockRadius.value = value;
  }

  /** Épaisseur du front de l'onde (unités du monde). */
  get shockWidth() {
    return this.material.uniforms.uShockWidth.value;
  }
  set shockWidth(value) {
    this.material.uniforms.uShockWidth.value = Math.max(0.01, value);
  }

  /** Éclat du front de l'onde, 0 à 1 (0 au repos). */
  get shockGlow() {
    return this.material.uniforms.uShockGlow.value;
  }
  set shockGlow(value) {
    this.material.uniforms.uShockGlow.value = value;
  }

  /** Rangs du top-K allumés : 0 aucun, K tous ; fractionnaire pendant l'allumage d'un rang. */
  get ignite() {
    return this.material.uniforms.uIgnite.value;
  }
  set ignite(value) {
    this.material.uniforms.uIgnite.value = value;
  }

  /**
   * Arrivée des nouvelles étoiles (M4) : fraction des étoiles de addStars() déjà apparues, 0 à 1.
   * Chaque étoile éclate brièvement en apparaissant ; à 1, l'éclat des dernières s'éteint en 0,5 s.
   */
  get birth() {
    return this._birth;
  }
  set birth(value) {
    this._birth = Math.max(0, Math.min(1, value));
    if (this._birth < 1) this._birthTail = 0;
    this.material.uniforms.uBirth.value = this._birth + this._birthTail;
  }

  /** Top-K courant (chunk_id dans l'ordre des rangs). */
  get hits() {
    return this._hits;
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
    this._hits = [];
    this._hitRanks = new Map();
    this._rebuild();
    this.birth = 1;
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
   * @returns {number} nombre d'étoiles colorées
   */
  setDistances(distances) {
    const attr = this.object3d.geometry.getAttribute('aDist');
    const n = this.layout.count;
    attr.array.fill(1, 0, n);
    let colored = 0;
    if (distances) {
      for (const [chunkId, distance] of distances) {
        const i = this.layout.index.get(chunkId);
        if (i !== undefined) {
          attr.array[i] = distance;
          colored++;
        }
      }
    }
    if (n > 0) {
      attr.addUpdateRange(0, n);
      attr.needsUpdate = true;
    }
    return colored;
  }

  /**
   * Allume les étoiles du top-K. `ignite` règle ensuite combien de rangs brillent (tous par défaut).
   * Une liste vide les éteint toutes.
   * @param {number[]} chunkIds dans l'ordre du classement (rang = indice + 1 = n de la citation)
   * @returns {number} nombre d'étoiles trouvées dans la galaxie
   */
  setHits(chunkIds) {
    const attr = this.object3d.geometry.getAttribute('aHit');
    const n = this.layout.count;
    attr.array.fill(0, 0, n);
    this._hits = [...chunkIds];
    this._hitRanks = new Map();
    let found = 0;
    chunkIds.forEach((chunkId, rank) => {
      this._hitRanks.set(chunkId, rank + 1);
      const i = this.layout.index.get(chunkId);
      if (i !== undefined) {
        attr.array[i] = rank + 1;
        found++;
      }
    });
    if (n > 0) {
      attr.addUpdateRange(0, n);
      attr.needsUpdate = true;
    }
    this.highlight(null);
    return found;
  }

  /**
   * Données d'un événement `retrieval` (CONTRACTS C-01, §5) : distances de `field` (et du top), seuil,
   * top-K classé par `n`. Ne change ni `field`, ni l'onde, ni `ignite` : la séquence les anime.
   * Sans `field`, seules les K étoiles du top sont colorées (THE_PLAN §4.6).
   * @param {{threshold?: number, top?: Array<{n?: number, chunk_id: number, distance: number}>,
   *   field?: Array<[number, number]> | null}} retrieval
   * @returns {{colored: number, hits: number, missing: number[]}} étoiles colorées, étoiles du top trouvées,
   *   chunk_id du top absents de la galaxie (échantillonnage ou galaxie pas encore à jour)
   */
  setRetrieval({ threshold, top = [], field = null } = {}) {
    const distances = new Map();
    if (Array.isArray(field)) {
      for (const entry of field) {
        if (Array.isArray(entry) && Number.isFinite(entry[0]) && Number.isFinite(entry[1])) {
          distances.set(entry[0], entry[1]);
        }
      }
    }
    const ranked = [...top]
      .filter((t) => Number.isFinite(t?.chunk_id))
      .sort((a, b) => (a.n ?? 0) - (b.n ?? 0));
    for (const t of ranked) if (Number.isFinite(t.distance)) distances.set(t.chunk_id, t.distance);
    const colored = this.setDistances(distances);
    this.threshold = threshold;
    const ids = ranked.map((t) => t.chunk_id);
    const hits = this.setHits(ids);
    return { colored, hits, missing: ids.filter((id) => !this.layout.index.has(id)) };
  }

  /** Éteint le top-K, retire la coloration par distance et remet l'onde au repos. */
  clearHits() {
    this.setHits([]);
    this.setDistances(null);
    this.field = 0;
    this.ignite = IGNITE_ALL;
    this.shockRadius = SHOCK_IDLE;
    this.shockGlow = 0;
  }

  /**
   * Met en avant une étoile du top (survol d'une citation). null : aucune.
   * @param {number | null} chunkId
   * @returns {boolean} vrai si l'étoile fait partie du top
   */
  highlight(chunkId) {
    const rank = chunkId === null ? 0 : (this._hitRanks.get(chunkId) ?? 0);
    this.material.uniforms.uHighlight.value = rank;
    return rank > 0;
  }

  /**
   * Centre de l'onde de choc (position de la sonde, en coordonnées du monde).
   * @param {Vector3} origin
   */
  setShockOrigin(origin) {
    this.material.uniforms.uShockOrigin.value.copy(origin);
  }

  /**
   * Rayon que l'onde doit atteindre pour avoir passé toutes les étoiles réelles depuis `origin`.
   * @param {Vector3} origin coordonnées du monde
   * @returns {number}
   */
  shockExtent(origin) {
    this.object3d.updateWorldMatrix(true, false);
    // Rotation pure : la distance est la même dans le repère local, on y ramène l'origine.
    _origin.copy(origin).applyMatrix4(_inverse.copy(this.object3d.matrixWorld).invert());
    const p = this.layout.positions;
    let max = 0;
    for (let i = 0; i < this.layout.count; i++) {
      const dx = p[i * 3] - _origin.x;
      const dy = p[i * 3 + 1] - _origin.y;
      const dz = p[i * 3 + 2] - _origin.z;
      const d = dx * dx + dy * dy + dz * dz;
      if (d > max) max = d;
    }
    return Math.sqrt(max) + this.shockWidth;
  }

  /**
   * Étoile du top-K (allumée) sous un point de l'écran : projection des seules K étoiles, pas de
   * lancer de rayon sur toute la galaxie.
   * @param {number} ndcX coordonnées normalisées (-1 à 1)
   * @param {number} ndcY
   * @param {{radius?: number}} [options] rayon de capture en pixels CSS
   * @returns {number | null} chunk_id, ou null
   */
  pickHit(ndcX, ndcY, { radius = PICK_RADIUS } = {}) {
    const camera = this.camera;
    if (!camera || this._hits.length === 0) return null;
    this.object3d.updateWorldMatrix(true, false);
    const p = this.layout.positions;
    const ignite = this.ignite;
    let best = null;
    let bestD = radius * radius;
    for (let rank = 1; rank <= this._hits.length; rank++) {
      if (rank > ignite + 0.5) break;
      const chunkId = this._hits[rank - 1];
      const i = this.layout.index.get(chunkId);
      if (i === undefined) continue;
      _v.set(p[i * 3], p[i * 3 + 1], p[i * 3 + 2])
        .applyMatrix4(this.object3d.matrixWorld)
        .project(camera);
      if (_v.z < -1 || _v.z > 1) continue;
      const dx = ((_v.x - ndcX) * this._viewW) / 2;
      const dy = ((_v.y - ndcY) * this._viewH) / 2;
      const d = dx * dx + dy * dy;
      if (d <= bestD) {
        bestD = d;
        best = chunkId;
      }
    }
    return best;
  }

  /**
   * Ajoute les étoiles d'un document déposé (M4), à leur place dans la disposition, sans recalculer les
   * autres constellations. Les nouvelles étoiles sont cachées (`birth` = 0) jusqu'à ce que la séquence
   * anime `birth` ; `{hidden: false}` les montre tout de suite (mouvement réduit).
   * Si le document est déjà dans la galaxie (données rechargées entre-temps), renvoie ses positions.
   * @param {Array<{chunk_id: number, position: number, document_id?: number}>} stars `chunks` de la réponse 201
   * @param {{id: number, title?: string, type: string}} document `document` de la réponse 201
   * @param {{hidden?: boolean}} [options]
   * @returns {{count: number, chunkIds: number[], positions: Float32Array, space: import('three').Object3D}}
   *   positions dans le repère de la galaxie (`space`), dans l'ordre de `chunkIds` (ordre du texte)
   */
  addStars(stars, document, { hidden = true } = {}) {
    const docId = document?.id;
    const empty = { count: 0, chunkIds: [], positions: new Float32Array(0), space: this.object3d };
    if (!Number.isFinite(docId) || !Array.isArray(stars)) return empty;
    const list = stars
      .filter((s) => Number.isFinite(s?.chunk_id))
      .map((s) => ({ chunk_id: s.chunk_id, document_id: docId, position: Number(s.position) || 0 }));

    const known = this.layout.documents.some((d) => d.id === docId);
    if (!known) {
      const data = this._data ?? { documents: [], stars: [] };
      this._data = {
        ...data,
        documents: [
          ...(data.documents ?? []),
          { id: docId, title: String(document.title ?? ''), type: document.type },
        ],
        stars: [...(data.stars ?? []), ...list],
      };
      const cap = STAR_CAP[this.quality] ?? STAR_CAP.haute;
      if (this.layout.count + list.length > cap || this.layout.sampled) {
        // Au-delà du plafond, l'échantillonnage change : disposition complète.
        this._rebuild();
      } else {
        this._append(document, list);
      }
    }

    const chunkIds = [];
    const positions = [];
    const p = this.layout.positions;
    for (const star of [...list].sort((a, b) => a.position - b.position || a.chunk_id - b.chunk_id)) {
      const i = this.layout.index.get(star.chunk_id);
      if (i === undefined) continue;
      chunkIds.push(star.chunk_id);
      positions.push(p[i * 3], p[i * 3 + 1], p[i * 3 + 2]);
    }
    this._markBirth(chunkIds, docId, hidden);
    return { count: chunkIds.length, chunkIds, positions: new Float32Array(positions), space: this.object3d };
  }

  /**
   * Position d'une étoile dans le repère de la galaxie (pour les objets qui suivent sa rotation).
   * @param {number} chunkId
   * @param {Vector3} [target]
   * @returns {Vector3 | null}
   */
  getStarLocalPosition(chunkId, target = new Vector3()) {
    const i = this.layout.index.get(chunkId);
    if (i === undefined) return null;
    const p = this.layout.positions;
    return target.set(p[i * 3], p[i * 3 + 1], p[i * 3 + 2]);
  }

  // --- Cycle de vie ---

  /**
   * Taille de l'image : appelée par World au redimensionnement.
   * @param {import('../world/screen.js').Viewport} viewport
   */
  setViewport(viewport) {
    const u = this.material.uniforms;
    u.uScale.value = viewport.pointScale ?? pointScale(viewport.bufferHeight, viewport.fov);
    u.uPixelRatio.value = viewport.pixelRatio;
    this._viewW = viewport.width;
    this._viewH = viewport.height;
  }

  /**
   * @param {number} _dt durée de l'image (s)
   * @param {number} t temps de mouvement (s), figé en mouvement réduit
   */
  update(dt, t) {
    this.material.uniforms.uTime.value = t;
    this.object3d.rotation.y = t * SPIN;
    if (this._birth >= 1 && this._birthTail < 0.1) {
      this._birthTail = Math.min(0.1, this._birthTail + dt * 0.2);
      this.material.uniforms.uBirth.value = 1 + this._birthTail;
    }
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
    this._swapGeometry();
  }

  _swapGeometry() {
    const old = this.object3d.geometry;
    this.object3d.geometry = this._buildGeometry();
    old.dispose();
    // Le top-K survit à une reconstruction (changement de niveau pendant une réponse).
    if (this._hits.length) this.setHits(this._hits);
  }

  /**
   * Ajoute un document à la disposition courante (positions des autres inchangées).
   * @param {{id: number, title?: string, type: string}} document
   * @param {Array<{chunk_id: number, document_id: number, position: number}>} list
   */
  _append(document, list) {
    const layout = this.layout;
    const rank = layout.documents.filter((d) => d.id < document.id).length;
    const doc = layoutDocument(document, rank, list);
    const n = doc.chunkIds.length;
    const count = layout.count + n;
    const positions = new Float32Array(count * 3);
    positions.set(layout.positions, 0);
    positions.set(doc.positions, layout.count * 3);
    const types = new Float32Array(count);
    types.set(layout.types, 0);
    types.fill(doc.typeCode, layout.count);
    const seeds = new Float32Array(count);
    seeds.set(layout.seeds, 0);
    seeds.set(doc.seeds, layout.count);
    const index = new Map(layout.index);
    doc.chunkIds.forEach((id, k) => index.set(id, layout.count + k));
    const documents = [
      ...layout.documents,
      {
        id: document.id,
        title: String(document.title ?? ''),
        type: document.type,
        typeCode: doc.typeCode,
        center: doc.center,
        stars: n,
      },
    ];
    this.layout = {
      count,
      total: layout.total + n,
      sampled: layout.sampled,
      positions,
      types,
      seeds,
      chunkIds: [...layout.chunkIds, ...doc.chunkIds],
      index,
      documents,
    };
    this._swapGeometry();
  }

  /**
   * Prépare l'arrivée des étoiles `chunkIds` : aBirth de 1/N à 1 dans l'ordre (l'ancre du document à 1).
   * @param {number[]} chunkIds
   * @param {number} documentId
   * @param {boolean} hidden
   */
  _markBirth(chunkIds, documentId, hidden) {
    const attr = this.object3d.geometry.getAttribute('aBirth');
    attr.array.fill(0);
    if (hidden && chunkIds.length) {
      chunkIds.forEach((id, k) => {
        const i = this.layout.index.get(id);
        if (i !== undefined) attr.array[i] = (k + 1) / chunkIds.length;
      });
      const anchor = this.layout.documents.findIndex((d) => d.id === documentId);
      if (anchor >= 0) attr.array[this.layout.count + anchor] = 1;
      this.birth = 0;
    } else {
      this.birth = 1;
    }
    attr.needsUpdate = true;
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
    const aBirth = new Float32Array(total);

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
    geometry.setAttribute('aBirth', new BufferAttribute(aBirth, 1).setUsage(DynamicDrawUsage));
    return geometry;
  }
}
