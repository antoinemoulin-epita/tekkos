/**
 * Page Documents : aperçu d'un document en particules (refonte « documents en particules », décembre 2026).
 *
 * Au survol ou au focus d'un document de la liste (ui/documents-preview.js émet tekkos:document-preview avec
 * le fichier, lu sur notre domaine), sa page se forme en particules dans la zone de la scène : la matière
 * sort de son segment de l'orbe (ses étoiles, une par passage) et se pose en page, avec élan ; posée, la
 * page nette apparaît. Quand on quitte le document, la page se redissout vers son segment. Une seule page à
 * la fois (world.particlePage) : un survol rapide de plusieurs documents annule proprement le rendu en cours
 * (AbortController, jeton), et la page affichée se redissout avant que la suivante ne se forme.
 *
 * Place : la page se pose à gauche de la zone de la scène, fixe à l'écran, et l'orbe glisse vers la droite
 * (cameraRig.setAside) pour qu'elle ne le chevauche jamais : une partie de l'orbe sort de l'image ; il revient
 * quand l'aperçu se retire.
 *
 * Grand écran seulement (la zone de la scène existe), monde prêt ; rien en mouvement réduit ni pendant un
 * dépôt (M4 tient la page). Aucun appel réseau ici : le fichier arrive par l'événement.
 */
import { on } from '../bridge/events.js';
import { renderDocumentPage, SOURCE_WIDTH } from '../objects/page-source.js';
import { gsap } from './gsap.js';
import { documentTargets, SPRINGS } from './matter.js';

/** Distance de la page devant la caméra. */
const PAGE_DEPTH = 4.8;
/** Éclat de l'orbe pendant l'aperçu (la page se lit devant). */
const DIMMED = 0.32;
/** Attente maximale de la page précédente qui se redissout avant de poser la suivante (ms). */
const SWAP_WAIT_MS = 380;
/** Écart entre la page et le bord de l'orbe (px CSS). */
const ORB_GAP = 32;
/** Part de l'orbe qui reste dans l'image pendant l'aperçu (en rayons : 0,8 rayon, 40 % du diamètre). */
const ORB_VISIBLE = 0.8;

/**
 * Rectangle de l'aperçu : à gauche de la zone de la scène, centré en hauteur (66 % de la zone au plus),
 * proportions A4, en laissant à droite la place de l'écart et de la part visible de l'orbe.
 * @param {{left: number, top: number, width: number, height: number}} area
 * @param {number} [orbRadius] rayon de l'orbe à l'écran (px CSS) ; 0 : aucune place gardée
 */
export function previewRect(area, orbRadius = 0) {
  const margin = Math.max(20, area.width * 0.04);
  const room = area.width - margin - (orbRadius > 0 ? ORB_GAP + orbRadius * ORB_VISIBLE : margin);
  const width = Math.max(0, Math.min(room, Math.min(area.height * 0.66, 620) / Math.SQRT2));
  const height = width * Math.SQRT2;
  return {
    left: area.left + margin,
    top: area.top + (area.height - height) / 2,
    width,
    height,
  };
}

/**
 * Écart de la scène (cameraRig.aside) qui pose le bord gauche de l'orbe à ORB_GAP à droite de la page.
 * @param {{x: number, radius: number}} orb orbe à l'écran (World.orbOnScreen), avec l'écart `current`
 * @param {{left: number, width: number}} rect page
 * @param {number} viewportWidth px CSS
 * @param {number} current écart courant
 */
export function asideFor(orb, rect, viewportWidth, current) {
  const target = rect.left + rect.width + ORB_GAP + orb.radius;
  return current + Math.max(0, (2 * (target - orb.x)) / Math.max(1, viewportWidth));
}

/**
 * Passages d'un document (ordre de la galaxie : ordre du texte), d'après la table passage vers document.
 * @param {Map<number, number>} chunkDocs
 * @param {number} documentId
 */
export function chunksOf(chunkDocs, documentId) {
  const out = [];
  for (const [chunk, doc] of chunkDocs) if (doc === documentId) out.push(chunk);
  return out;
}

/**
 * Démarre l'aperçu sur la page Documents.
 * @param {import('../world/World.js').World} world
 * @param {{busy: () => boolean, chunkDocs: () => Map<number, number>, root: () => HTMLElement | null}} options
 *   busy : une séquence tient la page en particules (M4)
 * @returns {() => void} arrêt (la page en cours se retire sans animation)
 */
export function startDocumentsPreview(world, { busy, chunkDocs, root }) {
  const page = world.particlePage;
  const galaxy = world.galaxy;
  const base = galaxy.brightness;
  let token = 0;
  /** @type {AbortController | null} */
  let controller = null;
  /** @type {number | null} document affiché (ou en train de se former) */
  let shown = null;
  /** @type {Promise<boolean> | null} page affichée qui se redissout */
  let leaving = null;
  let mine = false;

  const area = () => {
    const el = root()?.querySelector('[data-stage-area]');
    const r = el instanceof HTMLElement ? el.getBoundingClientRect() : null;
    return r && r.width > 200 && r.height > 200 ? r : null;
  };
  const allowed = () => !world.reducedMotion && !busy() && area() !== null;

  /** L'orbe s'écarte pour la page (rect), ou revient (null). @param {{left: number, width: number} | null} rect */
  const aside = (rect) => {
    const rig = world.cameraRig;
    if (!rect) {
      void rig.setAside(0);
      return;
    }
    const orb = world.orbOnScreen();
    if (orb) void rig.setAside(asideFor(orb, rect, world.viewport.width, rig.aside));
  };

  /** @param {number} level */
  const dim = (level) => {
    gsap.to(galaxy, { brightness: level, duration: 0.6, ease: 'power1.inOut', overwrite: 'auto' });
  };

  /** La page affichée se redissout vers son segment, puis se retire. */
  function dissolve() {
    if (!mine || !page.active) return Promise.resolve(true);
    page.showCrisp(false);
    const done = page.formTargets({ ...SPRINGS.flow, velocity: -0.4 });
    const current = token;
    leaving = done;
    done.then((settled) => {
      if (settled && token === current && mine) {
        page.reset();
        mine = false;
      }
      if (leaving === done) leaving = null;
    });
    return done;
  }

  /** @param {any} detail */
  async function show(detail) {
    const documentId = Number(detail.document_id);
    if (shown === documentId) return;
    const id = ++token;
    controller?.abort();
    controller = null;
    if (!(detail.file instanceof Blob) || !allowed()) {
      hide();
      return;
    }
    shown = documentId;
    const current = new AbortController();
    controller = current;
    void dissolve();
    const result = await renderDocumentPage(
      { file: detail.file, type: detail.type || undefined, title: String(detail.title ?? '') },
      { width: SOURCE_WIDTH[world.quality] ?? SOURCE_WIDTH.haute, signal: current.signal },
    ).catch(() => null);
    if (id !== token || current.signal.aborted || !result?.canvas || !allowed()) return;
    if (leaving) {
      await Promise.race([leaving, new Promise((resolve) => setTimeout(resolve, SWAP_WAIT_MS))]);
      if (id !== token || !allowed()) return;
    }
    const zone = area();
    if (!zone) return;
    gsap.killTweensOf(page);
    page.reset();
    mine = true;
    page.setSource(result.canvas, { look: 'light' });
    // Place gardée pour l'orbe (son rayon à l'écran ne dépend pas de l'écart en cours).
    const orb = world.orbOnScreen();
    const rect = previewRect(zone, orb?.radius ?? 0);
    // Fixe à l'écran pendant que l'orbe glisse (les cibles, elles, suivent l'orbe).
    page.placeOnScreen(rect, PAGE_DEPTH, { follow: true });
    aside(rect);
    const targets = documentTargets(galaxy, documentId, chunksOf(chunkDocs(), documentId));
    page.showCrisp(true);
    if (targets) {
      page.setTargets(targets, {
        space: galaxy.object3d,
        assign: 'reading',
        arrival: 'fade',
        jitter: 0.035,
        size: 1.1,
        glow: 0.4,
        gain: 0.5,
      });
      page.morph = 1;
      page.setWave({ origin: [0.5, 1], spread: 0.5, jitter: 0.35 });
      void page.formImage({ ...SPRINGS.form, velocity: 0 });
    } else {
      gsap.fromTo(page, { opacity: 0 }, { opacity: 1, duration: 0.3, ease: 'power1.out' });
    }
    dim(base * DIMMED);
  }

  function hide() {
    token++;
    controller?.abort();
    controller = null;
    if (shown === null) return;
    shown = null;
    void dissolve();
    dim(base);
    aside(null);
  }

  const off = on('document-preview', (detail = {}) => {
    if (detail?.document_id === null || detail?.document_id === undefined) hide();
    else void show(detail);
  });
  const offUpload = on('upload-start', () => {
    // M4 reprend la page : l'aperçu s'efface sans animation, l'orbe retrouve aussitôt son éclat (M4 le
    // lit comme valeur de repos).
    token++;
    controller?.abort();
    shown = null;
    mine = false;
    gsap.killTweensOf(galaxy, 'brightness');
    galaxy.brightness = base;
    // M4 pose sa page d'après la caméra du moment : l'orbe revient d'un coup, comme l'aperçu s'efface.
    void world.cameraRig.setAside(0, { duration: 0 });
  });

  return () => {
    off();
    offUpload();
    token++;
    controller?.abort();
    if (mine) page.reset();
    mine = false;
    shown = null;
    gsap.killTweensOf(galaxy, 'brightness');
    galaxy.brightness = base;
    void world.cameraRig.setAside(0);
  };
}
