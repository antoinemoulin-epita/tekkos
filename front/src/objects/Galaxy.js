/**
 * Galaxie (THE_PLAN §3.1, §4.6) : une étoile par passage, une constellation par document, en particules fines
 * et nettes. Un seul `Points`, donc un seul appel de dessin.
 *
 * - Les documents forment un disque épais et incliné autour du prisme (world/layout.js), sans qu'aucune
 *   nébuleuse n'entre dans une autre ; chacun a sa forme (coquille, ellipsoïde, tore épais, forme lobée, deux
 *   lobes : des surfaces lisibles sous tous les angles), son orientation et une taille qui suit √n.
 * - Même facture que le prisme : chaque nébuleuse est dessinée par la densité de milliers de grains très fins
 *   tirés sur sa surface ; vus de profil ils brillent, vus de face ils s'éteignent, donc la silhouette est
 *   blanche et nette, l'intérieur presque vide et bleu-vert (palette du prisme), avec une respiration lente.
 * - Étoiles réelles (une par passage) : points nets de 2 à 3 px, un peu plus brillants que les grains,
 *   légèrement teintés par le type (pdf ambre, docx violet, txt turquoise).
 * - Poussière : filaments doux qui relient chaque nébuleuse à sa voisine. Cadre : un grand orbe de grains très
 *   fins et très faibles (silhouette seule) englobe la galaxie et le prisme.
 * - Profondeur : fondu atmosphérique, le décor lointain est plus faible et plus froid ; le prisme reste le
 *   sujet.
 * - La galaxie se balance lentement autour de l'axe vertical (quelques degrés) : la composition reste la même
 *   d'une visite à l'autre, aucun document ne vient se placer devant le prisme.
 * Règle « tout ce qui est montré est vrai » : nébuleuses, poussière et orbe restent dans la palette neutre du
 * prisme (blanc, bleu-vert), jamais colorés par le type, jamais comptés ; le nombre d'étoiles colorées est
 * exactement le nombre de passages affichés.
 * - Entrée : reveal() fait converger les points vers leur place (World l'appelle à la création).
 *
 * Mélange additif, depthWrite faux ; le matériau reste rangé parmi les objets opaques (WebGLState applique le
 * mélange additif quand même hors NormalBlending).
 *
 * Ordre du tampon : [étoiles réelles | ancres des documents | nébuleuses | poussière | orbe]. L'indice d'une
 * étoile réelle est celui de layout.index (chunk_id vers indice). Les ancres (centres des documents) ne sont
 * pas dessinées : elles gardent la place des marques d'arrivée de M4.
 *
 * Palier 2 :
 * - M4 : addStars() ajoute les étoiles d'un document déposé sans recalculer les autres ; `birth` les
 *   fait apparaître (éclat bref à l'arrivée) au rythme des particules de la feuille ;
 * - M5 : setRetrieval() pose les distances réelles (`field`), le seuil et le top-K ; l'onde de choc
 *   (setShockOrigin, shockRadius, shockWidth, shockGlow) colore les étoiles en passant ; `ignite`
 *   allume le top-K rang par rang ; highlight() et pickHit() relient étoiles et citations.
 * Aucun de ces réglages n'ajoute d'appel de dessin : tout passe par les uniforms et deux attributs.
 *
 * Voile de lecture (`readingVeil`, `readingEdge`) : sur une page « side » en grand écran, le décor
 * s'atténue sous la colonne de l'interface (à gauche du bord de la zone de la scène).
 *
 * Palier 4 (M10) :
 * - finale : morphTo(targets) fait migrer les étoiles (puis le décor) vers les points du logo
 *   (LogoStars.getTargets), morphBack() les ramène exactement à leur place ; `morph` (0 à 1) est animable ;
 * - carte : setTypeFilter(types), focusDocument(id) (constellation mise en avant, renvoie son centre) et
 *   pickStar() (étoile visible sous un point de l'écran, pour le clic).
 * Un rechargement des données (setData) pendant l'arrivée de M4 garde cachées les étoiles pas encore
 * arrivées.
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
  Vector2,
  Vector3,
} from 'three';
import vertexShader from '../shaders/galaxy.vert.glsl';
import fragmentShader from '../shaders/galaxy.frag.glsl';
import {
  DUST_TYPE,
  dustFilaments,
  layoutConstellations,
  layoutDocument,
  nebulaPoints,
  orbPoints,
  orbRadius,
} from '../world/layout.js';
import { PALETTE } from '../world/palette.js';
import { hash01, mulberry32 } from '../world/rng.js';
import { easeInOutCubic, easeOutCubic, Ramp } from './ramp.js';

/** Plafond des grains de poussière (filaments entre nébuleuses) par niveau, et grains par unité de longueur. */
export const DUST_COUNT = Object.freeze({ ultra: 13000, haute: 9000, basse: 3500, repli: 0 });
const DUST_PER_UNIT = Object.freeze({ ultra: 320, haute: 220, basse: 90, repli: 0 });
/** Grains de l'orbe qui englobe la scène. */
export const ORB_COUNT = Object.freeze({ ultra: 36000, haute: 26000, basse: 9000, repli: 0 });
/**
 * Grains de nébuleuse d'un document de rayon R : (BASE + PER_RADIUS × R) × densité × échelle du niveau. Le
 * nombre suit le rayon (donc le contour) : la silhouette garde la même finesse quelle que soit la taille.
 */
const NEBULA = Object.freeze({ base: 500, perRadius: 4600 });
const NEBULA_SCALE = Object.freeze({ ultra: 1.4, haute: 1, basse: 0.4, repli: 0 });
/** Plafond des grains de nébuleuse (toutes constellations) : au-delà, chaque nébuleuse est réduite d'autant. */
export const NEBULA_CAP = Object.freeze({ ultra: 135000, haute: 96000, basse: 38000, repli: 0 });
const STAR_CAP = Object.freeze({ ultra: 20000, haute: 20000, basse: 8000, repli: 0 });
/**
 * Apparence par niveau : multiplicateur des diamètres, éclat des étoiles, éclat du décor (nébuleuses,
 * poussière, orbe). Plus de grains en ultra : chacun un peu moins lumineux. La basse rend sans post-traitement.
 */
const LOOK = Object.freeze({
  ultra: { size: 1, gain: 1.15, decor: 0.72 },
  haute: { size: 1, gain: 1.15, decor: 1 },
  basse: { size: 1.08, gain: 1.3, decor: 1.4 },
});
/** Diamètres de base (pixels CSS, à la profondeur de référence). */
const SIZE_STAR = 2.2;
const SIZE_NEBULA = 1.0;
const SIZE_DUST = 0.95;
const SIZE_ORB = 0.9;
/** Profondeur où les diamètres valent leur valeur de base (station d'accueil : la galaxie à ~15 unités). */
const REF_DEPTH = 16;
/**
 * Fondu atmosphérique : profondeur comptée depuis le centre de la galaxie (le prisme), pleine lumière avant
 * `near`, décor lointain le plus faible et le plus froid après `far`.
 */
const FADE = Object.freeze({ near: -1.5, far: 9 });
/** Palette du décor : celle du prisme (bleu-vert des faces, blanc des arêtes) et un bleu-vert profond au loin. */
const DECOR_FACE = '#16a09c';
const DECOR_RIM = '#f1f7ff';
const DECOR_DEEP = '#0d4f63';
/** Codes de nature des points (attribut aKind du shader). */
const KIND = Object.freeze({ star: 0, anchor: 1, nebula: 2, dust: 3, orb: 4 });
/** Durée de l'entrée (s). */
const REVEAL_DURATION = 1.4;
/** Balancement lent de toute la galaxie autour de l'axe vertical : amplitude (radians), pulsation (rad/s). */
const SWAY = Object.freeze({ amplitude: 0.1, rate: 0.035 });
const ORB_SEED = 0x7e5c0;
/** Rayon d'onde « au repos » : au-delà de toute étoile, la coloration par distance s'applique partout. */
const SHOCK_IDLE = 1e4;
/** Seuil par défaut (RAG_MAX_DISTANCE de CONTRACTS C-01) tant qu'aucune question n'a été posée. */
const DEFAULT_THRESHOLD = 0.5;
/** Tous les rangs allumés (valeur par défaut de `ignite`). */
const IGNITE_ALL = 99;
/** Rayon de capture de pickHit(), en pixels CSS. */
const PICK_RADIUS = 22;
/** Rayon de capture de pickStar() (carte), en pixels CSS. */
const PICK_STAR_RADIUS = 14;
/** Types de documents filtrables, dans l'ordre de leur code (aType). */
export const STAR_TYPES = Object.freeze(['pdf', 'docx', 'txt']);
/** Indice « aucun document » pour uFocusDoc. */
const NO_DOC = -10;

const _v = new Vector3();
const _right = new Vector3();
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
    /** @type {number[]} top-K courant, dans l'ordre des rangs (rang = indice + 1) */
    this._hits = [];
    /** @type {Map<number, number>} chunk_id vers rang (1..K) */
    this._hitRanks = new Map();
    this._birth = 1;
    this._birthTail = 0.1;
    /** @type {{chunkIds: number[], documentId: number} | null} étoiles de M4 pas encore toutes arrivées */
    this._pendingBirth = null;
    this._morph = new Ramp(0);
    /** @type {Float32Array | null} points du logo (monde) de la finale en cours */
    this._morphTargets = null;
    this._morphAssigned = 0;
    this._typeMask = STAR_TYPES.map(() => new Ramp(1));
    this._focus = new Ramp(0);
    /** @type {number | null} */
    this._focusId = null;
    this._reveal = new Ramp(1);
    this._phase = 0;
    this._lastT = 0;
    /** Grains de décor (nébuleuses puis poussière) du tampon courant. */
    this._decorCount = 0;
    this.camera = ctx.camera ?? null;
    this._viewW = 1280;
    this._viewH = 720;

    this.material = new ShaderMaterial({
      vertexShader,
      fragmentShader,
      uniforms: {
        uTime: { value: 0 },
        uPhase: { value: 0 },
        uSize: { value: 1 },
        uRefDepth: { value: REF_DEPTH },
        uPixelRatio: { value: ctx.viewport?.pixelRatio ?? 1 },
        uTwinkle: { value: this.reducedMotion ? 0 : 1 },
        uOpacity: { value: 1 },
        uBrightness: { value: 1 },
        uDecor: { value: 1 },
        uFade: { value: new Vector2(FADE.near, FADE.far) },
        uReveal: { value: 1 },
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
        uMorph: { value: 0 },
        uTypeMask: { value: new Vector3(1, 1, 1) },
        uFocus: { value: 0 },
        uFocusDoc: { value: NO_DOC },
        uVeil: { value: 0 },
        uVeilEdge: { value: -1 },
        uColors: {
          value: [new Color(PALETTE.pdf), new Color(PALETTE.docx), new Color(PALETTE.txt)],
        },
        uStarColor: { value: new Color(PALETTE.text) },
        uDustColor: { value: new Color('#8a9bc4') },
        uFaceColor: { value: new Color(DECOR_FACE) },
        uRimColor: { value: new Color(DECOR_RIM) },
        uDeepColor: { value: new Color(DECOR_DEEP) },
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
    // Toutes arrivées : un rechargement des données n'a plus rien à cacher.
    else this._pendingBirth = null;
    this.material.uniforms.uBirth.value = this._birth + this._birthTail;
  }

  /**
   * Finale (M10) : 0, chaque point à sa place ; 1, les points désignés par setMorphTargets() sur le logo,
   * les autres estompés. Départs échelonnés de gauche à droite.
   */
  get morph() {
    return this._morph.value;
  }
  set morph(value) {
    this._morph.set(Math.max(0, Math.min(1, value)));
    this.material.uniforms.uMorph.value = this._morph.value;
  }

  /** Nombre de points qui peuvent rejoindre le logo (étoiles réelles, puis décor ; pas les ancres). */
  get morphCapacity() {
    return this.layout.count + this._decorCount;
  }

  /** Nombre de points désignés pour la finale en cours (0 sans finale). */
  get morphAssigned() {
    return this._morphAssigned;
  }

  /** Types visibles sur la carte (tous par défaut). */
  get typeFilter() {
    return STAR_TYPES.filter((_, i) => this._typeMask[i].to > 0.5);
  }

  /**
   * Voile de lecture : force (0 à 1, CameraRig.stage.veil), posée par World à chaque image. Au-dessus de 0,
   * le décor et les étoiles au repos s'atténuent à gauche de `readingEdge`, sous la colonne de l'interface ;
   * les étoiles allumées, survolées ou qui arrivent restent entières.
   */
  get readingVeil() {
    return this.material.uniforms.uVeil.value;
  }
  set readingVeil(value) {
    this.material.uniforms.uVeil.value = Math.max(0, Math.min(1, Number(value) || 0));
  }

  /** Bord gauche de la zone de la scène (x de l'écran, −1 à 1 ; CameraRig.stage.edge) : le voile finit là. */
  get readingEdge() {
    return this.material.uniforms.uVeilEdge.value;
  }
  set readingEdge(value) {
    const v = Number(value);
    this.material.uniforms.uVeilEdge.value = Number.isFinite(v) ? Math.max(-1, Math.min(1, v)) : -1;
  }

  /** Document mis en avant (focusDocument), ou null. */
  get focusedDocument() {
    return this._focusId;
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
    // Étoiles d'un dépôt encore en route (M4) : elles restent cachées dans les nouvelles données.
    const pending = this._birth < 1 ? this._pendingBirth : null;
    const birth = this._birth;
    this._data = data ?? null;
    this._hits = [];
    this._hitRanks = new Map();
    this._rebuild();
    if (pending && this._applyBirthMarks() > 0) {
      this.birth = birth;
    } else {
      this._pendingBirth = null;
      this._clearBirthMarks();
      this.birth = 1;
    }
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

  // --- Finale (M10) ---

  /**
   * Désigne les points du logo : chaque point du logo reçoit une étoile (puis, s'il en manque, un grain de
   * décor : nébuleuse ou poussière), appariés de gauche à droite à l'écran pour un trajet sans croisement brutal. S'il y a plus
   * d'étoiles que de points, une étoile sur k est prise (les autres s'estompent pendant la finale) ; s'il y
   * en a moins, une partie régulière des points du logo est gardée. Ne change pas `morph`.
   * @param {Float32Array | number[] | null} targets positions du monde (x, y, z), LogoStars.getTargets() ;
   *   null : plus de finale (tous les points à leur place, quelle que soit `morph`)
   * @returns {number} nombre de points désignés
   */
  setMorphTargets(targets) {
    this._morphTargets = targets && targets.length >= 3 ? Float32Array.from(targets) : null;
    this._morphAssigned = this._assignMorph();
    return this._morphAssigned;
  }

  /**
   * Finale : les points migrent vers le logo.
   * @param {Float32Array | number[]} targets positions du monde
   * @param {{duration?: number}} [options]
   * @returns {Promise<void>} résolue à l'arrivée (ou si une autre transition de `morph` la remplace)
   */
  morphTo(targets, { duration = 2.4 } = {}) {
    this.setMorphTargets(targets);
    const done = this._morph.start(1, this.reducedMotion ? 0 : duration, easeInOutCubic);
    this.material.uniforms.uMorph.value = this._morph.value;
    return done;
  }

  /**
   * Fin de la finale : chaque point revient exactement à sa place, puis les cibles sont oubliées.
   * @param {{duration?: number}} [options]
   * @returns {Promise<void>}
   */
  async morphBack({ duration = 2 } = {}) {
    const done = this._morph.start(0, this.reducedMotion ? 0 : duration, easeInOutCubic);
    this.material.uniforms.uMorph.value = this._morph.value;
    await done;
    if (this._morph.value === 0) this.setMorphTargets(null);
  }

  // --- Entrée ---

  /**
   * Entrée : les points convergent vers leur place et s'allument.
   * @param {{duration?: number}} [options] immédiat en mouvement réduit
   * @returns {Promise<void>}
   */
  reveal({ duration = REVEAL_DURATION } = {}) {
    if (this.reducedMotion || duration <= 0) {
      this._reveal.set(1);
      this.material.uniforms.uReveal.value = 1;
      return Promise.resolve();
    }
    this._reveal.set(0);
    this.material.uniforms.uReveal.value = 0;
    return this._reveal.start(1, duration, easeOutCubic);
  }

  // --- Carte (M10) ---

  /**
   * Types de documents visibles (transition de 0,35 s). null : tous ; [] : aucun.
   * @param {string[] | null} types parmi pdf, docx, txt
   * @param {{duration?: number}} [options]
   * @returns {string[]} types visibles
   */
  setTypeFilter(types, { duration = 0.35 } = {}) {
    const wanted = Array.isArray(types) ? new Set(types) : null;
    STAR_TYPES.forEach((type, i) => {
      const on = !wanted || wanted.has(type) ? 1 : 0;
      if (this._typeMask[i].to !== on || this._typeMask[i].value !== on) {
        this._typeMask[i].start(on, this.reducedMotion ? 0 : duration, easeOutCubic);
      }
    });
    this._applyTypeMask();
    return this.typeFilter;
  }

  /**
   * Met en avant la constellation d'un document (les autres s'atténuent) et renvoie son centre.
   * @param {number | null} documentId null : plus de mise en avant
   * @param {{duration?: number}} [options]
   * @returns {Vector3 | null} centre de la constellation (monde), null si le document est inconnu
   */
  focusDocument(documentId, { duration = 0.5 } = {}) {
    const time = this.reducedMotion ? 0 : duration;
    const center = documentId === null ? null : this.getDocumentCenter(documentId);
    this._focusId = center ? documentId : null;
    // Fin de mise en avant : le document garde son indice le temps du fondu (update() le retire à 0).
    if (center || time === 0) this._applyFocusRange();
    void this._focus.start(center ? 1 : 0, time, easeOutCubic);
    this.material.uniforms.uFocus.value = this._focus.value;
    return center;
  }

  /**
   * Étoile visible (type non filtré) sous un point de l'écran : projection de toutes les étoiles réelles,
   * la plus proche du point dans le rayon de capture. Pas pendant la finale.
   * @param {number} ndcX coordonnées normalisées (-1 à 1)
   * @param {number} ndcY
   * @param {{radius?: number}} [options] rayon de capture en pixels CSS
   * @returns {number | null} chunk_id, ou null
   */
  pickStar(ndcX, ndcY, { radius = PICK_STAR_RADIUS } = {}) {
    const camera = this.camera;
    if (!camera || this.layout.count === 0 || this._morph.value > 0) return null;
    this.object3d.updateWorldMatrix(true, false);
    const p = this.layout.positions;
    const types = this.layout.types;
    const mask = this._typeMask;
    const halfW = this._viewW / 2;
    const halfH = this._viewH / 2;
    const max = radius * radius;
    let best = -1;
    let bestD = Infinity;
    let bestZ = Infinity;
    for (let i = 0; i < this.layout.count; i++) {
      if (mask[types[i]]?.value < 0.5) continue;
      _v.set(p[i * 3], p[i * 3 + 1], p[i * 3 + 2])
        .applyMatrix4(this.object3d.matrixWorld)
        .project(camera);
      if (_v.z < -1 || _v.z > 1) continue;
      const dx = (_v.x - ndcX) * halfW;
      const dy = (_v.y - ndcY) * halfH;
      const d = dx * dx + dy * dy;
      if (d > max) continue;
      // Deux étoiles presque superposées à l'écran (écart de moins de 2 px) : la plus proche de la caméra.
      const tie = Math.abs(Math.sqrt(d) - Math.sqrt(bestD)) < 2;
      if (best < 0 || (tie ? _v.z < bestZ : d < bestD)) {
        best = i;
        bestD = d;
        bestZ = _v.z;
      }
    }
    return best >= 0 ? this.layout.chunkIds[best] : null;
  }

  // --- Cycle de vie ---

  /**
   * Taille de l'image : appelée par World au redimensionnement.
   * @param {import('../world/screen.js').Viewport} viewport
   */
  setViewport(viewport) {
    const u = this.material.uniforms;
    u.uPixelRatio.value = viewport.pixelRatio;
    this._viewW = viewport.width;
    this._viewH = viewport.height;
  }

  /**
   * @param {number} _dt durée de l'image (s)
   * @param {number} t temps de mouvement (s), figé en mouvement réduit
   */
  update(dt, t) {
    const u = this.material.uniforms;
    u.uTime.value = t;
    this._phase += Math.min(Math.max(t - this._lastT, 0), 0.1);
    this._lastT = t;
    u.uPhase.value = this._phase;
    if (this._reveal.step(dt)) u.uReveal.value = this._reveal.value;
    this.object3d.rotation.y = Math.sin(t * SWAY.rate) * SWAY.amplitude;
    if (this._birth >= 1 && this._birthTail < 0.1) {
      this._birthTail = Math.min(0.1, this._birthTail + dt * 0.2);
      u.uBirth.value = 1 + this._birthTail;
    }
    if (this._morph.step(dt)) u.uMorph.value = this._morph.value;
    let typeChanged = false;
    for (const ramp of this._typeMask) typeChanged = ramp.step(dt) || typeChanged;
    if (typeChanged) this._applyTypeMask();
    if (this._focus.step(dt)) {
      u.uFocus.value = this._focus.value;
      if (this._focusId === null && this._focus.value === 0) this._applyFocusRange();
    }
  }

  /** @param {string} level */
  setQuality(level) {
    if (level === this.quality) return;
    this.quality = level;
    this._applyLook();
    this._rebuild();
  }

  /** @param {boolean} reduced */
  setReducedMotion(reduced) {
    this.reducedMotion = reduced;
    this.material.uniforms.uTwinkle.value = reduced ? 0 : 1;
    if (reduced) {
      this._reveal.set(1);
      this.material.uniforms.uReveal.value = 1;
    }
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
    u.uDecor.value = look.decor;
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
    // Le top-K, les arrivées de M4 et la finale survivent à une reconstruction (changement de niveau,
    // données rechargées).
    if (this._hits.length) this.setHits(this._hits);
    if (this._pendingBirth) this._applyBirthMarks();
    if (this._morphTargets) this._morphAssigned = this._assignMorph();
    if (this._focusId !== null) this._applyFocusRange();
  }

  /**
   * Ajoute un document à la disposition courante (positions des autres inchangées).
   * @param {{id: number, title?: string, type: string}} document
   * @param {Array<{chunk_id: number, document_id: number, position: number}>} list
   */
  _append(document, list) {
    const layout = this.layout;
    const rank = layout.documents.filter((d) => d.id < document.id).length;
    const doc = layoutDocument(document, rank, list, layout.documents);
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
        shape: doc.shape,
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
    if (hidden && chunkIds.length) {
      this._pendingBirth = { chunkIds: [...chunkIds], documentId };
      this._applyBirthMarks();
      this.birth = 0;
    } else {
      this._pendingBirth = null;
      this._clearBirthMarks();
      this.birth = 1;
    }
  }

  /**
   * Écrit aBirth des étoiles de _pendingBirth : de 1/N à 1 dans l'ordre du texte, l'ancre du document à 1.
   * @returns {number} étoiles trouvées dans la disposition courante
   */
  _applyBirthMarks() {
    const attr = this.object3d.geometry.getAttribute('aBirth');
    attr.array.fill(0);
    const pending = this._pendingBirth;
    let found = 0;
    if (pending) {
      const n = pending.chunkIds.length;
      pending.chunkIds.forEach((id, k) => {
        const i = this.layout.index.get(id);
        if (i === undefined) return;
        attr.array[i] = (k + 1) / n;
        found++;
      });
      const anchor = this.layout.documents.findIndex((d) => d.id === pending.documentId);
      if (anchor >= 0 && found > 0) attr.array[this.layout.count + anchor] = 1;
    }
    attr.needsUpdate = true;
    return found;
  }

  _clearBirthMarks() {
    const attr = this.object3d.geometry.getAttribute('aBirth');
    attr.array.fill(0);
    attr.needsUpdate = true;
  }

  _applyTypeMask() {
    const m = this._typeMask;
    this.material.uniforms.uTypeMask.value.set(m[0].value, m[1].value, m[2].value);
  }

  /** Document mis en avant : son indice dans layout.documents (attribut aDoc), ou aucun. */
  _applyFocusRange() {
    const index =
      this._focusId === null ? -1 : this.layout.documents.findIndex((d) => d.id === this._focusId);
    this.material.uniforms.uFocusDoc.value = index >= 0 ? index : NO_DOC;
  }

  /**
   * Écrit aTarget et aMorph à partir de _morphTargets.
   * @returns {number} points désignés
   */
  _assignMorph() {
    const geometry = this.object3d.geometry;
    const aTarget = geometry.getAttribute('aTarget');
    const aMorph = geometry.getAttribute('aMorph');
    aMorph.array.fill(0);
    aMorph.needsUpdate = true;
    const targets = this._morphTargets;
    if (!targets) return 0;

    // Points candidats : étoiles réelles, puis décor (nébuleuses et poussière) ; jamais les ancres.
    const stars = this.layout.count;
    const decorCount = this._decorCount;
    const decorStart = stars + this.layout.documents.length;
    const wanted = Math.floor(targets.length / 3);
    const m = Math.min(wanted, stars + decorCount);
    if (m === 0) return 0;
    const points = new Uint32Array(m);
    if (stars >= m) {
      for (let k = 0; k < m; k++) points[k] = Math.floor((k * stars) / m);
    } else {
      for (let k = 0; k < stars; k++) points[k] = k;
      const extra = m - stars;
      for (let k = 0; k < extra; k++) points[stars + k] = decorStart + Math.floor((k * decorCount) / extra);
    }
    // Points du logo gardés : tous, ou une partie régulière s'il manque des étoiles.
    const chosen = new Uint32Array(m);
    for (let k = 0; k < m; k++) chosen[k] = Math.floor((k * wanted) / m);

    // Appariement de gauche à droite selon l'axe horizontal de l'écran (ou x du monde sans caméra).
    this.object3d.updateWorldMatrix(true, false);
    if (this.camera) _right.setFromMatrixColumn(this.camera.matrixWorld, 0).normalize();
    else _right.set(1, 0, 0);
    const position = geometry.getAttribute('position').array;
    const pointKey = new Float32Array(m);
    for (let k = 0; k < m; k++) {
      const i = points[k];
      _v.set(position[i * 3], position[i * 3 + 1], position[i * 3 + 2]).applyMatrix4(
        this.object3d.matrixWorld,
      );
      pointKey[k] = _v.dot(_right);
    }
    const targetKey = new Float32Array(m);
    for (let k = 0; k < m; k++) {
      const j = chosen[k] * 3;
      targetKey[k] = targets[j] * _right.x + targets[j + 1] * _right.y + targets[j + 2] * _right.z;
    }
    const byPoint = Array.from({ length: m }, (_, k) => k).sort((a, b) => pointKey[a] - pointKey[b]);
    const byTarget = Array.from({ length: m }, (_, k) => k).sort((a, b) => targetKey[a] - targetKey[b]);

    const t = aTarget.array;
    const a = aMorph.array;
    for (let r = 0; r < m; r++) {
      const i = points[byPoint[r]];
      const j = chosen[byTarget[r]] * 3;
      t[i * 3] = targets[j];
      t[i * 3 + 1] = targets[j + 1];
      t[i * 3 + 2] = targets[j + 2];
      // Retard : vague de gauche à droite, un peu de désordre semé.
      a[i] = 1 + Math.min(0.999, (r / m) * 0.75 + hash01(i, 11) * 0.25);
    }
    aTarget.needsUpdate = true;
    return m;
  }

  _buildGeometry() {
    const layout = this.layout;
    const nebulae = this._nebulae();
    const nebulaCount = nebulae.reduce((sum, n) => sum + n.seeds.length, 0);
    // Poussière et orbe : graines fixes, le décor est le même pour tout le monde et à chaque visite.
    const dust = dustFilaments(layout.documents, {
      perUnit: DUST_PER_UNIT[this.quality] ?? DUST_PER_UNIT.haute,
      cap: DUST_COUNT[this.quality] ?? DUST_COUNT.haute,
    });
    const dustCount = dust.seeds.length;
    const orbCount = ORB_COUNT[this.quality] ?? ORB_COUNT.haute;
    const orb = orbPoints(orbCount, orbRadius(layout.documents.length), mulberry32(ORB_SEED));
    const stars = layout.count;
    const anchors = layout.documents.length;
    const total = stars + anchors + nebulaCount + dustCount + orbCount;
    this._decorCount = nebulaCount + dustCount + orbCount;

    const position = new Float32Array(total * 3);
    const normal = new Float32Array(total * 3);
    const aType = new Float32Array(total);
    const aKind = new Float32Array(total);
    const aDoc = new Float32Array(total);
    const aSeed = new Float32Array(total);
    const aSize = new Float32Array(total);
    const aDist = new Float32Array(total).fill(1);
    const aHit = new Float32Array(total);
    const aBirth = new Float32Array(total);
    const aTarget = new Float32Array(total * 3);
    const aMorph = new Float32Array(total);

    // Étoiles réelles : nature 0, indice de leur document.
    position.set(layout.positions, 0);
    aType.set(layout.types, 0);
    aSeed.set(layout.seeds, 0);
    const docIndex = this._starDocuments();
    for (let i = 0; i < stars; i++) {
      aDoc[i] = docIndex[i];
      aSize[i] = SIZE_STAR * (0.88 + 0.24 * fract(layout.seeds[i] * 3.7));
    }

    layout.documents.forEach((doc, k) => {
      const i = stars + k;
      position.set(doc.center, i * 3);
      aType[i] = doc.typeCode;
      aKind[i] = KIND.anchor;
      aDoc[i] = k;
      aSeed[i] = (doc.id * 0.618034) % 1;
    });

    let w = stars + anchors;
    nebulae.forEach((nebula, k) => {
      const n = nebula.seeds.length;
      position.set(nebula.positions, w * 3);
      normal.set(nebula.normals, w * 3);
      aSeed.set(nebula.seeds, w);
      aType.fill(layout.documents[k].typeCode, w, w + n);
      aKind.fill(KIND.nebula, w, w + n);
      aDoc.fill(k, w, w + n);
      for (let i = w; i < w + n; i++) aSize[i] = SIZE_NEBULA * (0.8 + 0.4 * aSeed[i]);
      w += n;
    });

    position.set(dust.positions, w * 3);
    aSeed.set(dust.seeds, w);
    aType.fill(DUST_TYPE, w, w + dustCount);
    aKind.fill(KIND.dust, w, w + dustCount);
    aDoc.fill(-1, w, w + dustCount);
    for (let i = w; i < w + dustCount; i++) aSize[i] = SIZE_DUST * (0.8 + 0.4 * aSeed[i]);
    w += dustCount;

    position.set(orb.positions, w * 3);
    normal.set(orb.normals, w * 3);
    aSeed.set(orb.seeds, w);
    aType.fill(DUST_TYPE, w);
    aKind.fill(KIND.orb, w);
    aDoc.fill(-1, w);
    for (let i = w; i < total; i++) aSize[i] = SIZE_ORB * (0.85 + 0.3 * aSeed[i]);

    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new BufferAttribute(position, 3));
    geometry.setAttribute('aNormal', new BufferAttribute(normal, 3));
    geometry.setAttribute('aType', new BufferAttribute(aType, 1));
    geometry.setAttribute('aKind', new BufferAttribute(aKind, 1));
    geometry.setAttribute('aDoc', new BufferAttribute(aDoc, 1));
    geometry.setAttribute('aSeed', new BufferAttribute(aSeed, 1));
    geometry.setAttribute('aSize', new BufferAttribute(aSize, 1));
    geometry.setAttribute('aDist', new BufferAttribute(aDist, 1).setUsage(DynamicDrawUsage));
    geometry.setAttribute('aHit', new BufferAttribute(aHit, 1).setUsage(DynamicDrawUsage));
    geometry.setAttribute('aBirth', new BufferAttribute(aBirth, 1).setUsage(DynamicDrawUsage));
    geometry.setAttribute('aTarget', new BufferAttribute(aTarget, 3).setUsage(DynamicDrawUsage));
    geometry.setAttribute('aMorph', new BufferAttribute(aMorph, 1).setUsage(DynamicDrawUsage));
    return geometry;
  }

  /**
   * Indice (dans layout.documents) du document de chaque étoile réelle.
   * @returns {Float32Array}
   */
  _starDocuments() {
    const out = new Float32Array(this.layout.count);
    const docOf = new Map();
    for (const star of this._data?.stars ?? []) docOf.set(star.chunk_id, star.document_id);
    const rank = new Map(this.layout.documents.map((d, k) => [d.id, k]));
    this.layout.chunkIds.forEach((chunkId, i) => {
      out[i] = rank.get(docOf.get(chunkId)) ?? -1;
    });
    return out;
  }

  /**
   * Nébuleuses des documents du niveau courant (grains neutres de décor), réduites ensemble au-delà du plafond.
   * @returns {Array<{positions: Float32Array, normals: Float32Array, seeds: Float32Array}>}
   */
  _nebulae() {
    const scale = NEBULA_SCALE[this.quality] ?? NEBULA_SCALE.haute;
    const cap = NEBULA_CAP[this.quality] ?? NEBULA_CAP.haute;
    const docs = this.layout.documents;
    // Nombre de grains selon le rayon (contour) et la densité propre à chaque document (layout.js).
    const wanted = docs.map(
      (d) => (NEBULA.base + NEBULA.perRadius * d.shape.radius) * scale * (d.shape.density ?? 1),
    );
    const sum = wanted.reduce((a, b) => a + b, 0);
    const ratio = sum > cap ? cap / sum : 1;
    return docs.map((doc, k) => nebulaPoints(doc.center, doc.shape, doc.id, Math.round(wanted[k] * ratio)));
  }
}

/** @param {number} x */
function fract(x) {
  return x - Math.floor(x);
}
