/**
 * M6 : la source en 3D (palier 2). THE_PLAN §6 M6, refonte « documents en particules » (décembre 2026).
 *
 * À l'ouverture d'une source, la matière sort de l'étoile du passage et forme la page qui le contient
 * (ParticleImage, world.particlePage) ; posée, la page nette apparaît et le passage s'allume ; à la
 * fermeture, la page se redissout dans son étoile, qui rend sa lumière à l'orbe.
 *
 * Étiquettes : vol, depliage, surlignage, retour.
 * 1. vol : l'étoile du passage s'éclaire ; la page (prête pendant ce temps) jaillit de l'étoile : toutes ses
 *    particules en partent, en vague depuis le coin le plus proche de l'étoile (ressort, élan) ;
 * 2. depliage : la page se pose, à gauche du panneau HTML sur grand écran (au-dessus sur mobile) ;
 * 3. surlignage : au repos, la page nette apparaît et le passage s'allume (rectangles du passage : PDF.js
 *    pour un PDF, mise en page du texte pour un TXT ou un DOCX) ; la séquence attend la fermeture du
 *    panneau (bouton Fermer ou Échap, gérés par ui/source-panel.js, qui émet tekkos:source-close) ;
 * 4. retour : la page se redissout vers son étoile (les particules s'y éteignent), l'étoile s'apaise.
 *
 * Données : l'entrée du dernier `retrieval` (ou de `done`, ou de `notfound`) pour ce chunk_id : extrait,
 * type, titre, position, document_id. PDF : /file.php?doc=ID (contrôle du propriétaire côté serveur), page
 * qui contient le passage ; passage non localisé ou fichier illisible : page « page non localisée » avec
 * l'extrait. TXT et DOCX : page mise en page à partir du texte reçu (rien n'est inventé).
 * Pendant la lecture, le contenu de la page HTML derrière le panneau s'efface presque (opacité) et le bloom
 * baisse : la page en particules se lit nettement ; tout revient à la fermeture.
 * Mouvement réduit : pas de jaillissement, page en fondu (≤ 200 ms), mêmes informations.
 *
 * Critères d'acceptation (THE_PLAN §6 M6) : droits (source.php et file.php, côté serveur) ; worker PDF.js
 * servi par notre domaine ; surlignage = passage ; Échap ferme et rend l'état d'avant.
 */
import { fibonacciSphere } from '../objects/particle-grid.js';
import { stripEllipsis } from '../objects/pdf-text.js';
import { NOT_LOCATED } from '../objects/PdfPage.js';
import { typesetPage } from '../objects/page-canvas.js';
import { SOURCE_WIDTH } from '../objects/page-source.js';
import { fileUrl } from '../ui/source-panel.js';
import { ORB } from '../world/layout.js';
import { gsap } from './gsap.js';
import { addGate, capturePose, typeOf } from './helpers.js';
import { createMatterClock, placePage, SPRINGS } from './matter.js';
import { m06Timings } from './timing.js';

export const meta = Object.freeze({
  id: 'm06',
  titre: 'Source',
  palier: 2,
  labels: ['vol', 'depliage', 'surlignage', 'retour'],
  station: 'chat',
  fixtures: ['retrieval'],
});

/** Distance de la page devant la caméra. */
const PAGE_DEPTH = 4.6;
/** Bloom pendant la lecture de la page. */
const READING_BLOOM = 0.3;
/**
 * Opacité du contenu de la page HTML derrière le panneau pendant la lecture : nulle, la page en particules
 * est un papier clair et opaque, et le moindre reste du contenu (au-dessus du canvas) y laisserait des
 * ombres grises.
 */
const CONTENT_DIM = 0;
/** Inclinaison du globe (sans étoile, la page naît de l'orbe entier). */
const GLOBE_TILT = /** @type {[number, number]} */ ([0.32, 0.38]);
/** Délai maximal de préparation de la page (PDF.js) avant de continuer sans elle (ms). */
const PAGE_TIMEOUT_MS = 8000;

/**
 * Source de la page pour une entrée de retrieval.
 * @param {any} entry
 * @param {{fileUrl?: string, data?: ArrayBuffer}} [file]
 */
export function pageSource(entry, file = {}) {
  const type = typeOf(entry);
  /** @type {any} */
  const source = {
    type,
    text: String(entry?.text ?? entry?.excerpt ?? ''),
    title: String(entry?.title ?? ''),
    position: Number.isFinite(entry?.position) ? entry.position : null,
  };
  if (type === 'pdf') {
    if (file.data) source.data = file.data;
    else if (file.fileUrl) source.fileUrl = file.fileUrl;
    else if (Number.isFinite(entry?.document_id)) source.fileUrl = fileUrl(entry.document_id);
  }
  return source;
}

/**
 * Page du passage : PDF rendu par PDF.js (page qui contient le passage, rectangles du surlignage), sinon page
 * mise en page à partir du texte du passage.
 * @param {any} source pageSource()
 * @param {{width: number, signal?: AbortSignal}} options
 * @returns {Promise<{canvas: HTMLCanvasElement, highlights: Array<[number, number, number, number]>,
 *   located: boolean} | null>}
 */
export async function renderSourcePage(source, { width, signal }) {
  const text = stripEllipsis(source?.text ?? '');
  if (source.type === 'pdf' && (source.fileUrl || source.data)) {
    try {
      const { renderPassagePage } = await import('../objects/pdf-render.js');
      if (signal?.aborted) return null;
      const found = await renderPassagePage({ url: source.fileUrl, data: source.data, text, width, signal });
      if (signal?.aborted) return null;
      if (found) return { canvas: found.canvas, highlights: found.highlights ?? [], located: true };
    } catch {
      // Fichier absent, PDF illisible ou protégé : page de repli ci-dessous.
    }
  }
  /** @type {Array<[number, number, number, number]>} */
  const highlights = [];
  const canvas = await typesetPage({
    title: source?.title ?? '',
    type: source?.type ?? 'txt',
    position: source?.position ?? null,
    text: text || '…',
    notice: source?.type === 'pdf' ? NOT_LOCATED : null,
    width,
    highlights,
  });
  if (signal?.aborted) return null;
  return { canvas, highlights, located: false };
}

/**
 * Prépare la page avant la timeline dans fx-lab (sauts aux étiquettes exacts) ; en direct, la timeline
 * l'attend à sa porte, le panneau HTML ayant déjà le texte.
 * @param {import('./director.js').SequenceContext} ctx
 */
export async function prepare(ctx) {
  const job = startRender(ctx);
  if (ctx.lab) await job;
}

/** @param {import('./director.js').SequenceContext} ctx */
function startRender(ctx) {
  if (ctx.state?.render) return ctx.state.render;
  const { world, data } = ctx;
  const holder = { result: /** @type {any} */ (undefined) };
  const render = renderSourcePage(pageSource(data.entry, data.file), {
    width: SOURCE_WIDTH[world.quality] ?? SOURCE_WIDTH.haute,
    signal: ctx.signal,
  })
    .catch(() => null)
    .then((result) => {
      holder.result = result ?? null;
      return result;
    });
  ctx.state = { ...(ctx.state ?? {}), render, holder };
  return render;
}

/**
 * @param {import('./director.js').SequenceContext} ctx data : {chunkId, entry, file?, hold?, bloom?,
 *   deterministic?}
 * @returns {gsap.core.Timeline}
 */
export function build(ctx) {
  const { world, variant, data } = ctx;
  const { galaxy } = world;
  const page = world.particlePage;
  const T = m06Timings(variant, { hold: data.hold ?? 1.5 });
  const L = T.labels;
  const d = T.durations;
  const tl = gsap.timeline({ paused: true });
  const reduced = variant.reduced;
  const live = data.hold === undefined;
  startRender(ctx);
  const holder = ctx.state.holder;

  gsap.killTweensOf(page);
  page.reset();
  const clock = createMatterClock(tl, [page], { deterministic: Boolean(data.deterministic) });
  const state = {
    installed: false,
    closed: !live,
    bloom: data.bloom ?? world.postfx?.bloom ?? 0,
    /** Pose de la caméra (inchangée ici ; gardée pour le régisseur, source après source). */
    back: data.back ?? capturePose(world.cameraRig),
    render: ctx.state.render,
    holder,
    /** @type {Array<[number, number, number, number]>} */
    highlights: [],
    /** @type {HTMLElement[]} */
    dimmed: [],
  };

  /** Pose la page sur l'étoile : toutes ses particules y sont, prêtes à jaillir. */
  function install() {
    if (state.installed || !holder.result?.canvas || ctx.signal.aborted) return state.installed;
    state.installed = true;
    const { canvas, highlights } = holder.result;
    state.highlights = highlights;
    page.setSource(canvas, { look: 'light' });
    const rect = sourceRect(world, ctx.root, variant);
    placePage(world, page, rect, PAGE_DEPTH);
    page.showCrisp(true);
    if (reduced) {
      page.opacity = 0;
      return true;
    }
    setHome();
    page.morph = 1;
    // La vague part du coin de la page le plus proche de l'étoile.
    page.setWave({ origin: nearestCorner(world, galaxy, data.chunkId, rect), spread: 0.5, jitter: 0.35 });
    page.opacity = 1;
    return true;
  }

  /**
   * Lieu d'origine de la page : l'étoile du passage ; sans étoile (passages absents de la galaxie), l'orbe
   * entier (la page s'en détache et y retourne).
   */
  function setHome() {
    const star = galaxy.getStarLocalPosition(data.chunkId);
    if (star) {
      page.setTargets(new Float32Array([star.x, star.y, star.z]), {
        space: galaxy.object3d,
        arrival: 'fade',
        jitter: 0.03,
        size: 1.1,
        glow: 0.5,
        gain: 0.35,
      });
      return;
    }
    page.setTargets(fibonacciSphere(page.count, { radius: ORB.radius * 1.012, tilt: GLOBE_TILT }), {
      space: galaxy.object3d,
      arrival: 'fade',
      light: true,
    });
  }

  // --- vol ---
  tl.addLabel('vol', L.vol);
  tl.call(() => galaxy.highlight(data.chunkId), undefined, L.vol);
  /** @type {ReturnType<typeof addGate> | null} */
  let ready = null;
  if (holder.result === undefined) {
    ready = addGate(tl, Math.max(0.001, d.launch - 0.02), { isOpen: () => holder.result !== undefined });
    const opened = () => {
      if (ctx.signal.aborted) return;
      install();
      ready?.open();
    };
    state.render.then(opened);
    ctx.timeout(PAGE_TIMEOUT_MS, () => {
      if (holder.result === undefined) holder.result = null;
      opened();
    });
  }
  clock.at(d.launch, () => {
    if (!install()) return;
    if (reduced) return;
    void page.formImage({ ...SPRINGS.form, velocity: 0 });
  });
  if (reduced) {
    tl.fromTo(
      page,
      { opacity: 0 },
      { opacity: 1, duration: 0.2, ease: 'none', immediateRender: false },
      0.001,
    );
  }
  // Lecture : le contenu derrière le panneau s'efface presque, le bloom baisse.
  tl.call(() => dimContent(true), undefined, L.vol);
  if (world.postfx?.composer) {
    tl.to(
      world.postfx,
      { bloom: Math.min(state.bloom, READING_BLOOM), duration: 0.6, ease: 'power1.out' },
      L.vol,
    );
  }

  // --- depliage ---
  tl.addLabel('depliage', L.depliage);

  // --- surlignage ---
  tl.addLabel('surlignage', L.surlignage);
  clock.at(L.surlignage, () => {
    if (!state.installed) return;
    page.highlightRect(state.highlights.length ? state.highlights : null, {
      strength: 1,
      duration: d.highlight,
    });
  });
  const closing = addGate(tl, L.retour, { isOpen: () => state.closed });

  // --- retour ---
  tl.addLabel('retour', L.retour);
  clock.at(L.retour, () => {
    if (!state.installed) return;
    page.highlightRect(null, { duration: 0.2 });
    if (reduced) return;
    setHome();
    void page.formTargets({ ...SPRINGS.flow, velocity: -0.5 });
  });
  if (reduced) tl.to(page, { opacity: 0, duration: d.back, ease: 'none' }, L.retour);
  tl.call(() => dimContent(false), undefined, L.retour);
  if (world.postfx?.composer) {
    tl.to(world.postfx, { bloom: state.bloom, duration: d.back, ease: 'power1.inOut' }, L.retour);
  }
  // L'étoile a reçu la page : elle s'apaise et rend sa lumière à l'orbe.
  tl.call(() => galaxy.highlight(null), undefined, L.retour + d.back * 0.85);
  clock.at(T.end - 0.02, () => {
    if (page.active) page.reset();
  });
  tl.to({}, { duration: 0.001 }, T.end);
  clock.finalize(T.end);

  /** @param {boolean} on */
  function dimContent(on) {
    const panel = ctx.root?.querySelector?.('[data-source-panel]');
    if (on) {
      if (variant.mobile || state.dimmed.length) return;
      state.dimmed = contentBehindPanel(ctx.root);
      if (state.dimmed.length && panel instanceof HTMLElement) panel.setAttribute('data-world-page', '');
      if (state.dimmed.length) ctx.track(gsap.to(state.dimmed, { opacity: CONTENT_DIM, duration: 0.35 }));
      return;
    }
    const elements = state.dimmed;
    state.dimmed = [];
    if (panel instanceof HTMLElement) panel.removeAttribute('data-world-page');
    if (elements.length) {
      gsap.to(elements, { opacity: 1, duration: 0.3, clearProps: 'opacity', overwrite: 'auto' });
    }
  }

  ctx.controls.close = () => {
    state.closed = true;
    closing.open();
  };
  /** Arrêt brutal (nouvelle question, navigation) : page retirée, contenu et lumière rendus. */
  ctx.controls.abandon = () => {
    page.reset();
    galaxy.highlight(null);
    if (world.postfx?.composer) world.postfx.bloom = state.bloom;
    if (state.dimmed.length) gsap.set(state.dimmed, { clearProps: 'opacity' });
    state.dimmed = [];
    ctx.root?.querySelector?.('[data-source-panel]')?.removeAttribute('data-world-page');
  };
  ctx.cleanup(() => {
    if (state.dimmed.length) gsap.set(state.dimmed, { clearProps: 'opacity' });
    state.dimmed = [];
    ctx.root?.querySelector?.('[data-source-panel]')?.removeAttribute('data-world-page');
  });
  ctx.state = state;
  return tl;
}

/**
 * Contenu de la page HTML derrière le panneau de la source (tout #page sauf le panneau lui-même).
 * @param {HTMLElement | null | undefined} root
 * @returns {HTMLElement[]}
 */
function contentBehindPanel(root) {
  const panel = root?.querySelector?.('[data-source-panel]');
  if (!(panel instanceof HTMLElement) || !panel.parentElement) return [];
  return Array.from(panel.parentElement.children).filter(
    (el) => el !== panel && el instanceof HTMLElement && !el.hasAttribute('data-stage-area'),
  );
}

/**
 * Rectangle de la page (pixels CSS) : à gauche du panneau de la source sur grand écran, au-dessus de lui
 * sur un écran étroit ; sans panneau (fx-lab), à gauche de l'écran.
 * @param {import('../world/World.js').World} world
 * @param {HTMLElement | null | undefined} root
 * @param {import('./timing.js').Variant} variant
 */
export function sourceRect(world, root, variant) {
  const v = world.viewport;
  const panel = root?.querySelector?.('[data-source-panel]');
  const p = panel instanceof HTMLElement ? panel.getBoundingClientRect() : null;
  const open = p && p.width > 0 && p.height > 0;
  if (open && !variant.mobile && p.left - v.left > 360) {
    const left = v.left + 32;
    const right = p.left - 32;
    return { left, top: v.top + 84, width: right - left, height: v.height - 84 - 32 };
  }
  if (open) {
    const bottom = Math.max(v.top + 160, p.top - 16);
    return { left: v.left + 16, top: v.top + 76, width: v.width - 32, height: bottom - v.top - 76 };
  }
  return {
    left: v.left + v.width * 0.05,
    top: v.top + v.height * 0.1,
    width: v.width * 0.5,
    height: v.height * 0.82,
  };
}

/**
 * Coin de la page (u, v) le plus proche de l'étoile à l'écran : la matière en sort de ce côté.
 * @param {import('../world/World.js').World} world
 * @param {any} galaxy
 * @param {number} chunkId
 * @param {{left: number, top: number, width: number, height: number}} rect
 * @returns {[number, number]}
 */
function nearestCorner(world, galaxy, chunkId, rect) {
  const star = galaxy.getStarPosition(chunkId);
  if (!star || !world.camera) return [1, 0.5];
  const ndc = star.clone().project(world.camera);
  const v = world.viewport;
  const x = v.left + ((ndc.x + 1) / 2) * v.width;
  const y = v.top + ((1 - ndc.y) / 2) * v.height;
  const u = Math.max(0, Math.min(1, (x - rect.left) / Math.max(1, rect.width)));
  const w = Math.max(0, Math.min(1, (y - rect.top) / Math.max(1, rect.height)));
  return [u, w];
}
