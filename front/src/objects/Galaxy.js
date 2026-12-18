/**
 * Galaxie (THE_PLAN §3.1, §4.6) : un seul héros, un grand orbe de particules fines que parcourt une ceinture
 * de lumière inclinée, l'anneau des documents. Un seul `Points`, donc un seul appel de dessin.
 *
 * - Orbe : coquille très fine de dizaines de milliers de grains (décor). Éclairage directionnel par grain
 *   (lumière unique de world/light.js, venue du haut à gauche et un peu de face) : liseré crème dense et fin
 *   sur le bord éclairé, du haut jusqu'en bas à gauche, face éclairée or, ambre et orange vers le terminateur
 *   (franc), côté ombre noir à part quelques braises ; la face arrière est presque éteinte (l'orbe paraît
 *   plein), la face avant reste légère.
 * - Anneau (world/layout.js) : une grande ceinture de la sphère elle-même, posée sur sa surface (à peine
 *   gonflée), qui ondule doucement ; vue de l'accueil, un courant en diagonale qui passe devant le prisme par
 *   le bas puis derrière lui par le haut (moitié arrière plus sombre). Chaque document occupe un segment, ses
 *   étoiles (une par passage) le suivent dans l'ordre du texte. Les étoiles sont un peu plus brillantes que le
 *   décor et gardent une légère teinte de type (pdf ambre, docx violet, txt turquoise). Des grains de décor
 *   neutres et chauds, plus brillants et plus épars que ceux de l'orbe, donnent à la ceinture la matière d'un
 *   courant ; ils glissent lentement le long de l'anneau en suivant son ondulation.
 * - Halo : quelques milliers de grains clairsemés autour de l'orbe, très faibles, qui respirent lentement.
 * - Profondeur : ce qui passe derrière l'orbe (moitié arrière de la ceinture, halo) est voilé par lui.
 * - Rotation lente de l'ensemble autour de l'axe de l'anneau (immobile en mouvement réduit). Pointeur : les
 *   grains de décor proches s'écartent puis reviennent (ressort ; rien en mouvement réduit ni en basse).
 * Règle « tout ce qui est montré est vrai » : orbe, ceinture de décor et halo restent dans la rampe chaude
 * neutre, jamais colorés par le type, jamais comptés ; le nombre d'étoiles teintées est exactement le nombre de
 * passages.
 * - Entrée : reveal() fait converger les points vers leur place (World l'appelle à la création).
 *
 * Mélange additif, depthWrite faux ; le matériau reste rangé parmi les objets opaques (WebGLState applique le
 * mélange additif quand même hors NormalBlending).
 *
 * Ordre du tampon : [étoiles réelles | ancres des documents | bande | halo | orbe]. L'indice d'une étoile réelle
 * est celui de layout.index (chunk_id vers indice). Les ancres (milieux des segments) ne sont pas dessinées :
 * elles gardent la place des marques d'arrivée de M4.
 *
 * Palier 2 :
 * - M4 : addStars() ajoute les étoiles d'un document déposé sur un nouveau segment (le dernier) ; les autres
 *   segments se resserrent en glissant (transition de 1,2 s, `relayout`), jamais par un saut ; `birth` fait
 *   apparaître les nouvelles étoiles (éclat bref à l'arrivée) au rythme des particules de la feuille ;
 * - M5 : setRetrieval() pose les distances réelles (`field`), le seuil et le top-K ; l'onde de choc
 *   (setShockOrigin, shockRadius, shockWidth, shockGlow) colore les étoiles en passant et allume la bande sur
 *   son front (elle se propage le long de l'anneau) ; `ignite` allume le top-K rang par rang, en blanc chaud ;
 *   highlight() et pickHit() relient étoiles et citations.
 * Aucun de ces réglages n'ajoute d'appel de dessin : tout passe par les uniforms et quelques attributs.
 *
 * Voile de lecture (`readingVeil`, `readingEdge`) : sur une page « side » en grand écran, le décor
 * s'atténue sous la colonne de l'interface (à gauche du bord de la zone de la scène).
 *
 * Palier 4 (M10) :
 * - finale : morphTo(targets) fait migrer les étoiles (puis le décor : bande, halo, orbe) vers les points du
 *   logo (LogoStars.getTargets), morphBack() les ramène exactement à leur place ; `morph` (0 à 1) est animable ;
 * - carte : setTypeFilter(types), focusDocument(id) (segment mis en avant, renvoie son milieu) et pickStar()
 *   (étoile visible sous un point de l'écran, pour le clic).
 * Un rechargement des données (setData) pendant l'arrivée de M4 garde cachées les étoiles pas encore
 * arrivées ; un rechargement qui déplace des étoiles (document supprimé) les fait glisser.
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
import {
  bandPoints,
  DECOR_TYPE,
  haloPoints,
  layoutRing,
  ORB,
  orbPoints,
  RING,
  RING_NORMAL,
  RING_X,
  RING_Z,
} from '../world/layout.js';
import { DIM_COLOR, lightToWorld, warmRampColors } from '../world/light.js';
import { PALETTE } from '../world/palette.js';
import { hash01, mulberry32 } from '../world/rng.js';
import { PointerSpring } from './pointer-spring.js';
import { easeInOutCubic, easeOutCubic, Ramp } from './ramp.js';

/** Grains de l'orbe héros par niveau. */
export const ORB_COUNT = Object.freeze({ ultra: 100000, haute: 68000, basse: 24000, repli: 0 });
/** Grains de décor de la ceinture (courant de particules, plus épars que l'orbe) par niveau. */
export const BAND_COUNT = Object.freeze({ ultra: 6000, haute: 4000, basse: 1600, repli: 0 });
/** Grains du halo par niveau. */
export const HALO_COUNT = Object.freeze({ ultra: 6000, haute: 4000, basse: 1600, repli: 0 });
const STAR_CAP = Object.freeze({ ultra: 20000, haute: 20000, basse: 8000, repli: 0 });
/**
 * Apparence par niveau : multiplicateur des diamètres, éclat des étoiles, éclat du décor (orbe, bande, halo).
 * Plus de grains en ultra : chacun un peu moins lumineux. La basse rend sans post-traitement.
 */
const LOOK = Object.freeze({
  ultra: { size: 1, gain: 1.1, decor: 0.7 },
  haute: { size: 1, gain: 1.1, decor: 1 },
  basse: { size: 1.08, gain: 1.25, decor: 1.6 },
});
/** Diamètres de base (pixels CSS, à la profondeur de référence). */
const SIZE_STAR = 2.1;
const SIZE_BAND = 1.7;
const SIZE_HALO = 1.0;
const SIZE_ORB = 0.85;
/** Profondeur où les diamètres valent leur valeur de base (stations : la scène à ~16 unités). */
const REF_DEPTH = 16;
/** Codes de nature des points (attribut aKind du shader). */
const KIND = Object.freeze({ star: 0, anchor: 1, band: 2, halo: 3, orb: 4 });
/** Durée de l'entrée (s). */
const REVEAL_DURATION = 1.4;
/** Nombre d'étoiles jusqu'auquel chacune garde tout son éclat (au-delà : √(ref / n)). */
const STAR_GAIN_REF = 2500;
/** Glissement des étoiles quand les segments de l'anneau changent (s). */
const RELAYOUT_DURATION = 1.2;
/** Rotation lente de tout l'ensemble autour de l'axe de l'anneau (radians par seconde). */
const SPIN_RATE = 0.012;
/** Graines fixes du décor : le même pour tout le monde, à chaque visite. */
const ORB_SEED = 0x7e5c0;
const BAND_SEED = 0xba4d;
const HALO_SEED = 0x4a10;
/** Pointeur : rayon d'influence sur le décor (unités du monde). */
const POINTER_RADIUS = 0.75;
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
/** Teinte pdf des étoiles (les teintes docx et txt sont celles de la palette). */
const STAR_TINT = Object.freeze({ pdf: '#ff9418' });

const _v = new Vector3();
const _right = new Vector3();
const _origin = new Vector3();
const _inverse = new Matrix4();
const _axis = new Vector3().fromArray(RING_NORMAL);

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
    this.layout = layoutRing(null);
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
    /** Glissement des étoiles vers une nouvelle disposition (0 : ancienne place, 1 : nouvelle). */
    this._relayout = new Ramp(1);
    this._phase = 0;
    this._lastT = 0;
    /** Grains de décor (bande, halo, orbe) du tampon courant. */
    this._decorCount = 0;
    this.camera = ctx.camera ?? null;
    this._viewW = 1280;
    this._viewH = 720;
    this._pointer = new PointerSpring();
    /** @type {{level: string, band: any, halo: any, orb: any} | null} décor tiré pour le niveau courant */
    this._decorCache = null;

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
        uReveal: { value: 1 },
        uRelayout: { value: 1 },
        uOrbRadius: { value: ORB.radius },
        uRingAxis: { value: new Vector3().fromArray(RING_NORMAL) },
        uRingX: { value: new Vector3().fromArray(RING_X) },
        uRingZ: { value: new Vector3().fromArray(RING_Z) },
        // Ondulation de la ceinture (layout.js, waveLift) : amplitude, ondulations par tour, phase.
        uWave: { value: new Vector3(RING.wave, RING.waveFreq, RING.wavePhase) },
        uLightDir: { value: lightToWorld(null, new Vector3()) },
        uRamp: { value: warmRampColors() },
        uPointer: { value: new Vector3(0, 0, -1e4) },
        uPointerStrength: { value: 0 },
        uPointerRadius: { value: POINTER_RADIUS },
        uField: { value: 0 },
        uThreshold: { value: DEFAULT_THRESHOLD },
        uShockOrigin: { value: new Vector3() },
        uShockRadius: { value: SHOCK_IDLE },
        uShockWidth: { value: 1.6 },
        uShockGlow: { value: 0 },
        uShockLight: { value: 0 },
        uHitBoost: { value: 1.5 },
        uStarGain: { value: 1 },
        uIgnite: { value: IGNITE_ALL },
        uHighlight: { value: 0 },
        uBirth: { value: 1.1 },
        uMorph: { value: 0 },
        uTypeMask: { value: new Vector3(1, 1, 1) },
        uFocus: { value: 0 },
        uFocusDoc: { value: NO_DOC },
        uVeil: { value: 0 },
        uVeilEdge: { value: -1 },
        // Teintes de type des étoiles : pdf d'un ambre plus saturé que la rampe, pour rester lisible.
        uColors: { value: [new Color(STAR_TINT.pdf), new Color(PALETTE.docx), new Color(PALETTE.txt)] },
        uFarColor: { value: new Color(DIM_COLOR) },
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

  /**
   * Lumière propre du front de l'onde, 0 à 1 (0 par défaut) : sans coloration par distance (`field` nul),
   * le front éclaire aussi le décor de l'orbe sur son passage (M4 : une ondulation parcourt l'orbe depuis le
   * point d'arrivée d'un document). Remis à 0 par clearHits().
   */
  get shockLight() {
    return this.material.uniforms.uShockLight.value;
  }
  set shockLight(value) {
    this.material.uniforms.uShockLight.value = Math.max(0, Number.isFinite(value) ? value : 0);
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

  /** Documents avec le milieu de leur segment de l'anneau (`center`) et leur nombre de passages. */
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
    // Étoiles déjà là qui changent de place (document ajouté ou supprimé ailleurs) : elles glissent.
    this._rebuild({ animate: true });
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
   * Centre monde d'un document : le milieu de son segment de l'anneau.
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
    this.shockLight = 0;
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
   * Ajoute les étoiles d'un document déposé (M4) sur un nouveau segment de l'anneau (le dernier : son id est
   * le plus grand). Les autres segments se resserrent pour lui faire place : leurs étoiles glissent en
   * RELAYOUT_DURATION (immédiat en mouvement réduit), sans saut. Les nouvelles étoiles sont cachées
   * (`birth` = 0) jusqu'à ce que la séquence anime `birth` ; `{hidden: false}` les montre tout de suite
   * (mouvement réduit). Si le document est déjà dans la galaxie (données rechargées entre-temps), renvoie
   * ses positions.
   * @param {Array<{chunk_id: number, position: number, document_id?: number}>} stars `chunks` de la réponse 201
   * @param {{id: number, title?: string, type: string}} document `document` de la réponse 201
   * @param {{hidden?: boolean}} [options]
   * @returns {{count: number, chunkIds: number[], positions: Float32Array, space: import('three').Object3D}}
   *   positions (définitives) dans le repère de la galaxie (`space`), dans l'ordre de `chunkIds` (ordre du
   *   texte)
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
      this._rebuild({ animate: true });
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
   * Glissement en cours vers la disposition courante : 0 (étoiles à leur ancienne place) à 1 (en place).
   * Animé par addStars() et setData() ; lecture seule pour les séquences.
   */
  get relayout() {
    return this._relayout.value;
  }

  /**
   * Position du pointeur (coordonnées normalisées de l'image, −1 à 1) : World l'appelle à chaque mouvement
   * du pointeur sur la fenêtre ; `inside` est faux sur l'interface, hors de la fenêtre et sur la carte. Les
   * grains de décor proches s'écartent puis reviennent ; jamais les étoiles (leur place est une donnée).
   * Sans effet en mouvement réduit et en basse.
   * @param {number} ndcX
   * @param {number} ndcY
   * @param {boolean} inside
   */
  setPointer(ndcX, ndcY, inside) {
    this._pointer.set(ndcX, ndcY, inside);
  }

  /** Vrai si le pointeur agit sur le décor à ce niveau et dans ce mode. */
  get interactive() {
    return !this.reducedMotion && this.quality !== 'basse' && this.camera !== null;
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
   * décor : bande, puis halo et orbe), appariés de gauche à droite à l'écran pour un trajet sans croisement
   * brutal. S'il y a plus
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
   * Met en avant les étoiles d'un document (les autres s'atténuent) et renvoie le milieu de son segment.
   * @param {number | null} documentId null : plus de mise en avant
   * @param {{duration?: number}} [options]
   * @returns {Vector3 | null} milieu du segment (monde), null si le document est inconnu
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
    if (this._relayout.step(dt)) u.uRelayout.value = this._relayout.value;
    // Rotation lente autour de l'axe de l'anneau (temps de mouvement : immobile en mouvement réduit).
    this.object3d.quaternion.setFromAxisAngle(_axis, t * SPIN_RATE);
    // Lumière : direction fixe dans le repère de la caméra, ramenée dans celui du monde.
    lightToWorld(this.camera, u.uLightDir.value);
    u.uPointerStrength.value = this._pointer.update(
      dt,
      this.camera,
      this.object3d,
      this.interactive,
      u.uPointer.value,
    );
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
      this._relayout.set(1);
      this.material.uniforms.uRelayout.value = 1;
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

  /**
   * Éclat par étoile selon leur nombre : une grande galaxie (carte à 20 000 étoiles) reste un courant lumineux
   * au lieu de saturer en perles blanches ; inchangé jusqu'à STAR_GAIN_REF étoiles.
   */
  _applyStarGain() {
    const n = Math.max(1, this.layout.count);
    this.material.uniforms.uStarGain.value = Math.max(0.3, Math.min(1, Math.sqrt(STAR_GAIN_REF / n)));
  }

  /**
   * Recalcule la disposition et le tampon. `animate` : les étoiles déjà présentes qui changent de place
   * glissent de l'ancienne à la nouvelle (RELAYOUT_DURATION ; immédiat en mouvement réduit).
   * @param {{animate?: boolean}} [options]
   */
  _rebuild({ animate = false } = {}) {
    const previous = this.layout;
    this.layout = layoutRing(this._data, { maxStars: STAR_CAP[this.quality] ?? STAR_CAP.haute });
    this._swapGeometry();
    this._applyStarGain();
    const moved = animate && !this.reducedMotion ? this._writeFrom(previous) : 0;
    if (moved > 0) {
      this._relayout.set(0);
      void this._relayout.start(1, RELAYOUT_DURATION, easeInOutCubic);
    } else {
      this._relayout.set(1);
    }
    this.material.uniforms.uRelayout.value = this._relayout.value;
  }

  /**
   * Écrit aFrom : l'ancienne place des étoiles présentes dans les deux dispositions (les autres partent de
   * leur nouvelle place). Une transition en cours repart de la place visée par la précédente.
   * @param {GalaxyLayout} previous
   * @returns {number} étoiles qui changent de place
   */
  _writeFrom(previous) {
    const from = this.object3d.geometry.getAttribute('aFrom');
    const p = this.layout.positions;
    const q = previous.positions;
    let moved = 0;
    for (let i = 0; i < this.layout.count; i++) {
      const j = previous.index.get(this.layout.chunkIds[i]);
      if (j === undefined) continue;
      const dx = q[j * 3] - p[i * 3];
      const dy = q[j * 3 + 1] - p[i * 3 + 1];
      const dz = q[j * 3 + 2] - p[i * 3 + 2];
      if (dx * dx + dy * dy + dz * dz < 1e-10) continue;
      from.array[i * 3] = q[j * 3];
      from.array[i * 3 + 1] = q[j * 3 + 1];
      from.array[i * 3 + 2] = q[j * 3 + 2];
      moved++;
    }
    if (moved > 0) from.needsUpdate = true;
    return moved;
  }

  _swapGeometry() {
    const old = this.object3d?.geometry;
    const geometry = this._buildGeometry();
    if (this.object3d) this.object3d.geometry = geometry;
    old?.dispose();
    // Le top-K, les arrivées de M4 et la finale survivent à une reconstruction (changement de niveau,
    // données rechargées).
    if (this._hits.length) this.setHits(this._hits);
    if (this._pendingBirth) this._applyBirthMarks();
    if (this._morphTargets) this._morphAssigned = this._assignMorph();
    if (this._focusId !== null) this._applyFocusRange();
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

    // Points candidats : étoiles réelles, puis décor (bande, halo, orbe) ; jamais les ancres.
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

  /**
   * Grains de décor du niveau courant (orbe, bande, halo) : tirés une fois par niveau (graines fixes), puis
   * gardés : un changement de données ne les retire pas.
   * @returns {{band: {positions: Float32Array, seeds: Float32Array},
   *   halo: {positions: Float32Array, seeds: Float32Array}, orb: {positions: Float32Array, seeds: Float32Array}}}
   */
  _decor() {
    const level = this.quality;
    if (this._decorCache?.level !== level) {
      this._decorCache = {
        level,
        band: bandPoints(BAND_COUNT[level] ?? BAND_COUNT.haute, mulberry32(BAND_SEED)),
        halo: haloPoints(HALO_COUNT[level] ?? HALO_COUNT.haute, mulberry32(HALO_SEED)),
        orb: orbPoints(ORB_COUNT[level] ?? ORB_COUNT.haute, mulberry32(ORB_SEED)),
      };
    }
    return this._decorCache;
  }

  _buildGeometry() {
    const layout = this.layout;
    const { band, halo, orb } = this._decor();
    const stars = layout.count;
    const anchors = layout.documents.length;
    const bandCount = band.seeds.length;
    const haloCount = halo.seeds.length;
    const orbCount = orb.seeds.length;
    const total = stars + anchors + bandCount + haloCount + orbCount;
    this._decorCount = bandCount + haloCount + orbCount;

    const position = new Float32Array(total * 3);
    const aType = new Float32Array(total).fill(DECOR_TYPE);
    const aKind = new Float32Array(total);
    const aDoc = new Float32Array(total).fill(-1);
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

    // Ancres : milieu du segment de chaque document (jamais dessinées).
    layout.documents.forEach((doc, k) => {
      const i = stars + k;
      position.set(doc.center, i * 3);
      aType[i] = doc.typeCode;
      aKind[i] = KIND.anchor;
      aDoc[i] = k;
      aSeed[i] = (doc.id * 0.618034) % 1;
    });

    // Décor : bande, halo, orbe (neutres, sans document).
    let w = stars + anchors;
    for (const [part, kind, size, spread] of [
      [band, KIND.band, SIZE_BAND, 0.45],
      [halo, KIND.halo, SIZE_HALO, 0.3],
      [orb, KIND.orb, SIZE_ORB, 0.4],
    ]) {
      const n = part.seeds.length;
      position.set(part.positions, w * 3);
      aSeed.set(part.seeds, w);
      aKind.fill(kind, w, w + n);
      for (let i = w; i < w + n; i++) aSize[i] = size * (1 - spread / 2 + spread * hash01(i, 17));
      w += n;
    }

    // Glissement (relayout) : chaque point part de sa place (aFrom ne change que pour les étoiles qui bougent).
    const aFrom = position.slice();

    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new BufferAttribute(position, 3));
    geometry.setAttribute('aType', new BufferAttribute(aType, 1));
    geometry.setAttribute('aKind', new BufferAttribute(aKind, 1));
    geometry.setAttribute('aDoc', new BufferAttribute(aDoc, 1));
    geometry.setAttribute('aSeed', new BufferAttribute(aSeed, 1));
    geometry.setAttribute('aSize', new BufferAttribute(aSize, 1));
    geometry.setAttribute('aDist', new BufferAttribute(aDist, 1).setUsage(DynamicDrawUsage));
    geometry.setAttribute('aHit', new BufferAttribute(aHit, 1).setUsage(DynamicDrawUsage));
    geometry.setAttribute('aBirth', new BufferAttribute(aBirth, 1).setUsage(DynamicDrawUsage));
    geometry.setAttribute('aFrom', new BufferAttribute(aFrom, 3).setUsage(DynamicDrawUsage));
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
}

/** @param {number} x */
function fract(x) {
  return x - Math.floor(x);
}
