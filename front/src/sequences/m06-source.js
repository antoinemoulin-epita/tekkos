/**
 * M6 : la source en 3D (palier 2). THE_PLAN §6 M6.
 *
 * Étiquettes : vol, depliage, surlignage, retour.
 * 1. vol : la caméra rejoint l'étoile du passage (1 s) ; la page se prépare pendant le vol (PDF.js rend la
 *    page qui contient le passage, ou page typographiée pour DOCX et TXT) ;
 * 2. depliage : la page se déplie depuis l'étoile (0,7 s), à gauche du panneau HTML sur grand écran ;
 *    le bloom baisse pendant l'ouverture (texte net) ;
 * 3. surlignage : la page est à plat, le passage s'allume (pdfPage.highlight de 0 à 1) ; la séquence
 *    attend la fermeture du panneau (bouton Fermer ou Échap, gérés par ui/source-panel.js, qui émet
 *    tekkos:source-close) ;
 * 4. retour : la page se replie, la caméra revient exactement à la pose d'avant le vol.
 *
 * Données : l'entrée du dernier `retrieval` (ou de `done`, ou de `notfound`) pour ce chunk_id : texte de
 * l'extrait, type, titre, position, document_id. PDF : /file.php?doc=ID (contrôle du propriétaire côté
 * serveur) ; page non trouvée ou fichier illisible : carte « page non localisée » (PdfPage).
 * Mouvement réduit : pas de vol (fondu de la caméra ≤ 200 ms), page en fondu. Mobile : panneau en bas,
 * page centrée, vol plus court. Cadrage : l'étoile visée est au centre de l'écran (et non de la zone de la
 * scène d'une page « side ») : la page se place à gauche du panneau HTML comme sur toute page.
 *
 * Critères d'acceptation (THE_PLAN §6 M6) : droits (source.php et file.php, côté serveur) ; worker PDF.js
 * servi par notre domaine (PdfPage) ; surlignage = passage ; Échap ramène la caméra (retour).
 */
import { Vector3 } from 'three';
import { fileUrl } from '../ui/source-panel.js';
import { EASES, gsap } from './gsap.js';
import {
  addGate,
  cameraTween,
  capturePose,
  focusPose,
  screenCenterFrameX,
  typeOf,
  whenTrue,
} from './helpers.js';
import { m06Timings } from './timing.js';

export const meta = Object.freeze({
  id: 'm06',
  titre: 'Source',
  palier: 2,
  labels: ['vol', 'depliage', 'surlignage', 'retour'],
  station: 'chat',
  fixtures: ['retrieval'],
});

/** Distance de la caméra à l'étoile à l'arrivée du vol. */
const FOCUS_DISTANCE = 3.2;
/** Décalage de la page dépliée (part de la demi-largeur visible) : à gauche du panneau HTML. */
const PAGE_OFFSET_DESKTOP = -0.42;
/** Bloom pendant la lecture de la page. */
const READING_BLOOM = 0.3;
/** Délai maximal de préparation de la page (PDF.js) avant de continuer sans elle. */
const PAGE_TIMEOUT_MS = 8000;

/**
 * Source passée à PdfPage.open pour une entrée de retrieval.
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
 * Prépare la page avant la timeline (fx-lab : la page est prête au saut vers une étiquette).
 * @param {import('./director.js').SequenceContext} ctx
 */
export async function prepare(ctx) {
  const opening = startOpening(ctx);
  await whenTrue(() => ctx.world.pdfPage.isOpen, { timeout: PAGE_TIMEOUT_MS, signal: ctx.signal });
  // Mouvement réduit : PdfPage pose la page à plat, en fondu ; sinon elle attend le dépliage.
  if (!ctx.variant.reduced) ctx.world.pdfPage.unfold = 0;
  return opening;
}

/**
 * @param {import('./director.js').SequenceContext} ctx
 */
function startOpening(ctx) {
  if (ctx.state?.opening) return ctx.state.opening;
  const { world, data } = ctx;
  const star = world.galaxy.getStarPosition(data.chunkId) ?? new Vector3();
  const opening = world.pdfPage.open(pageSource(data.entry, data.file), star).catch(() => null);
  ctx.state = { ...(ctx.state ?? {}), opening };
  return opening;
}

/**
 * @param {import('./director.js').SequenceContext} ctx data : {chunkId, entry, file?, hold?}
 * @returns {gsap.core.Timeline}
 */
export function build(ctx) {
  const { world, variant, data } = ctx;
  const { galaxy, cameraRig: rig } = world;
  const page = world.pdfPage;
  const T = m06Timings(variant, { hold: data.hold ?? 1.5 });
  const L = T.labels;
  const d = T.durations;
  const tl = gsap.timeline({ paused: true });
  const live = data.hold === undefined;
  const state = {
    ready: page.isOpen,
    closed: !live,
    bloom: data.bloom ?? world.postfx?.bloom ?? 0,
    /** Pose rendue au retour : celle d'avant la première source ouverte. */
    back: data.back ?? capturePose(rig),
  };

  const star = galaxy.getStarPosition(data.chunkId) ?? new Vector3();
  const from = capturePose(rig);
  const back = state.back;
  const focus = focusPose(back, star, FOCUS_DISTANCE, screenCenterFrameX(rig));
  const offset = variant.mobile ? 0 : PAGE_OFFSET_DESKTOP;

  // --- vol ---
  tl.addLabel('vol', L.vol);
  tl.call(
    () => {
      if (!state.ready) {
        startOpening(ctx);
        whenTrue(() => page.isOpen, { timeout: PAGE_TIMEOUT_MS, signal: ctx.signal }).then((ok) => {
          // La page est prête : elle attend le dépliage, posée sur l'étoile.
          if (ok && !ctx.signal.aborted && !variant.reduced && tl.time() < L.depliage) page.unfold = 0;
          state.ready = true;
          depliage.open();
        });
      }
      if (variant.reduced)
        rig.pose(focus.position, focus.target, { frameX: focus.frameX, immediate: ctx.lab });
      else rig.stop();
    },
    undefined,
    L.vol,
  );
  if (!variant.reduced) cameraTween(tl, rig, from, focus, { at: L.vol, duration: d.fly });

  // --- depliage ---
  tl.addLabel('depliage', L.depliage);
  // Page nue pendant le dépliage : le surlignage vient ensuite (étiquette « surlignage »).
  tl.set(page, { highlight: 0 }, L.depliage);
  const depliage = addGate(tl, L.depliage, { isOpen: () => state.ready });
  if (!variant.reduced) {
    tl.fromTo(
      page,
      { unfold: 0 },
      { unfold: 1, duration: d.unfold, ease: EASES.prismOut, immediateRender: false },
      L.depliage,
    );
  }
  tl.fromTo(
    page,
    { offsetX: 0 },
    { offsetX: offset, duration: d.unfold, ease: EASES.prismOut, immediateRender: false },
    L.depliage,
  );
  if (world.postfx?.composer) {
    tl.to(
      world.postfx,
      { bloom: Math.min(state.bloom, READING_BLOOM), duration: d.unfold, ease: 'power1.out' },
      L.depliage,
    );
  }

  // --- surlignage ---
  tl.addLabel('surlignage', L.surlignage);
  // Le passage s'allume une fois la page à plat (masque à part : la texture n'est pas redessinée).
  tl.fromTo(
    page,
    { highlight: 0 },
    { highlight: 1, duration: d.highlight, ease: 'power1.out', immediateRender: false },
    L.surlignage,
  );
  const closing = addGate(tl, L.retour, { isOpen: () => state.closed });

  // --- retour ---
  tl.addLabel('retour', L.retour);
  tl.call(() => void page.close(), undefined, L.retour);
  tl.to(page, { offsetX: 0, duration: d.back * 0.5, ease: 'power1.in' }, L.retour);
  if (world.postfx?.composer) {
    tl.to(world.postfx, { bloom: state.bloom, duration: d.back, ease: 'power1.inOut' }, L.retour);
  }
  if (variant.reduced) tl.call(() => void rig.release({ immediate: ctx.lab }), undefined, L.retour);
  else cameraTween(tl, rig, focus, back, { at: L.retour, duration: d.back });
  tl.to({}, { duration: 0.001 }, T.end);

  ctx.controls.close = () => {
    state.closed = true;
    closing.open();
  };
  /** Arrêt brutal (nouvelle question, navigation) : page retirée, caméra rendue à sa pose. */
  ctx.controls.abandon = () => {
    page.reset();
    page.highlight = 1;
    if (world.postfx?.composer) world.postfx.bloom = state.bloom;
    rig.position.copy(back.position);
    rig.target.copy(back.target);
    rig.frameX = back.frameX;
  };
  ctx.state = { ...(ctx.state ?? {}), ...state };
  return tl;
}
