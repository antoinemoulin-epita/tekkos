/**
 * M4 : le dépôt (palier 2). THE_PLAN §6 M4.
 *
 * Étiquettes : apparition, envoi, traitement, dissolution, arrivee, compteur ; en cas d'erreur, froissement.
 * 1. apparition : une feuille de lumière (teinte du type) apparaît sous le point de dépôt ;
 * 2. envoi : la progression réelle de l'XHR (tekkos:upload-progress) remplit la feuille de lignes ;
 * 3. traitement : envoi fini, un balayage boucle pendant l'extraction, le découpage et les vecteurs ;
 * 4. dissolution : à tekkos:ingested, la feuille se dissout en N particules (N = chunk_count réel ;
 *    en basse 800 au plus, et le texte dit combien de passages représente une particule) ;
 * 5. arrivee : les particules rejoignent leurs étoiles, chaque étoile flashe doucement en apparaissant ;
 * 6. compteur : un compteur décoratif (aria-hidden) défile jusqu'à N, au rythme des arrivées. Le message
 *    HTML de ui/upload.js donne N exact dès la réponse : la mise en scène ne retarde aucune information.
 * Sans chunk_count (list_chunk_refs de B absente) : pas de particules ni d'étoiles, la feuille se résorbe.
 * Erreur : la feuille se froisse et rougit, puis disparaît ; envoi annulé : simple fondu.
 *
 * En direct, « envoi » et « traitement » suivent les événements (porte d'attente de 180 s au plus) ; dans
 * fx-lab (data.ingest fourni), une progression simulée rend la timeline entièrement déterministe.
 * Immersion (cameraRig.immersion) : la caméra se rapproche pendant la dissolution et l'arrivée, puis revient
 * pendant les dernières arrivées et le compteur (aucune en mouvement réduit).
 * Variantes : mouvement réduit (feuille en fondu, étoiles posées en place, sans trajectoire) ; mobile
 * (dissolution plus courte) ; basse (800 particules au plus : PaperSheet).
 *
 * Critères d'acceptation (THE_PLAN §6 M4) : N affiché = chunk_count du serveur ; dépôt au clavier et
 * erreurs humaines (ui/upload.js) ; la liste HTML est juste même sans monde (la séquence n'y touche pas).
 */
import { EASES, gsap } from './gsap.js';
import { addGate, immerseTween } from './helpers.js';
import { counterText, counterValue, INGEST_TIMEOUT_MS, m04Timings, particleNote } from './timing.js';

export const meta = Object.freeze({
  id: 'm04',
  titre: 'Dépôt',
  palier: 2,
  labels: ['apparition', 'envoi', 'traitement', 'dissolution', 'arrivee', 'compteur'],
  errorLabels: ['froissement'],
  station: 'documents',
  fixtures: ['ingest'],
});

/** Distance de la feuille devant la caméra. */
const PAPER_DEPTH = 5;

/**
 * @param {import('./director.js').SequenceContext} ctx data : {type, point?, ingest?, error?}
 * @returns {gsap.core.Timeline}
 */
export function build(ctx) {
  const { world, variant, data } = ctx;
  const { galaxy } = world;
  const paper = world.paper;
  const T = m04Timings(variant);
  const L = T.labels;
  const d = T.durations;
  const tl = gsap.timeline({ paused: true });
  const lab = Boolean(data.ingest || data.error);
  const state = {
    /** @type {any} */
    ingest: null,
    /** @type {any} */
    error: null,
    appended: false,
    processing: false,
    /** @type {any} */
    stars: null,
    total: 0,
  };

  paper.reset();
  paper.setType(data.type ?? 'txt');
  const point = data.point ?? defaultPoint(world.viewport, ctx.root);
  paper.placeAtScreen(point.x, point.y, { depth: PAPER_DEPTH });
  const counter = createCounter(ctx);

  // --- apparition ---
  tl.addLabel('apparition', L.apparition);
  tl.fromTo(
    paper,
    { opacity: 0 },
    { opacity: 1, duration: d.appear, ease: EASES.prismOut, immediateRender: false },
    L.apparition,
  );

  // --- envoi, traitement ---
  tl.addLabel('envoi', L.envoi);
  let gate = null;
  if (lab) {
    tl.fromTo(
      paper,
      { progress: 0 },
      { progress: 1, duration: d.upload, ease: 'power1.inOut', immediateRender: false },
      L.envoi,
    );
    tl.addLabel('traitement', L.traitement);
    tl.fromTo(
      paper,
      { scan: 0 },
      { scan: 1, duration: 0.3, ease: 'none', immediateRender: false },
      L.traitement,
    );
  } else {
    // En direct : la feuille suit la vraie progression ; « traitement » est l'instant où l'envoi finit.
    tl.addLabel('traitement', L.envoi);
    gate = addGate(tl, L.envoi, { isOpen: () => state.appended });
    tl.to({}, { duration: 1 }, L.envoi);
    ctx.listen('upload-progress', ({ loaded, total } = {}) => {
      if (state.appended || !(total > 0)) return;
      paper.setProgress(loaded / total);
      if (loaded >= total && !state.processing) {
        state.processing = true;
        paper.setProcessing(true);
      }
    });
  }

  /** Réponse 201 : dissolution vers la constellation du document. */
  function onIngested(response, at) {
    if (state.appended) return;
    state.appended = true;
    state.ingest = response;
    const chunks = Array.isArray(response?.chunks) ? response.chunks : [];
    const total = Number.isInteger(response?.chunk_count) ? response.chunk_count : null;
    const t0 = at;
    const D = d.dissolve;
    tl.addLabel('dissolution', t0);
    if (total === null || chunks.length === 0 || !response?.document) {
      // Pas de passages connus : la feuille se résorbe doucement, aucune étoile n'est ajoutée.
      tl.to(paper, { progress: 1, scan: 0, duration: 0.3, ease: 'none' }, t0);
      tl.to(paper, { opacity: 0, duration: variant.reduced ? 0.2 : 1, ease: 'power1.in' }, t0);
      tl.addLabel('arrivee', t0);
      tl.addLabel('compteur', t0 + (variant.reduced ? 0.2 : 1));
      return;
    }
    state.total = total;
    tl.call(
      () => {
        paper.setProcessing(false);
        paper.progress = 1;
        state.stars = galaxy.addStars(chunks, response.document, { hidden: !variant.reduced });
        if (variant.reduced) return;
        const plan = paper.prepareDissolve(state.stars.positions, { space: state.stars.space });
        ctx.sound('dissolve');
        counter.note(particleNote(plan.ratio));
      },
      undefined,
      t0,
    );
    if (variant.reduced) {
      tl.to(paper, { opacity: 0, duration: D, ease: 'none' }, t0);
      tl.call(() => counter.set(state.total), undefined, t0);
    } else {
      tl.to(paper, { scan: 0, duration: 0.2, ease: 'none' }, t0);
      tl.fromTo(
        paper,
        { dissolve: 0 },
        {
          dissolve: 1,
          duration: D,
          ease: 'none',
          immediateRender: false,
          onUpdate: () => {
            galaxy.birth = paper.arrived;
            counter.set(counterValue(paper.arrived, state.total));
          },
        },
        t0,
      );
    }
    tl.addLabel('arrivee', t0 + (variant.reduced ? 0 : D * 0.55));
    tl.addLabel('compteur', t0 + D);
    // Temps fort : la caméra se rapproche jusqu'aux premières arrivées, puis revient avant la fin.
    const reduced = variant.reduced;
    immerseTween(tl, world.cameraRig, true, { at: t0, duration: D * 0.55, reduced });
    immerseTween(tl, world.cameraRig, false, { at: t0 + D - 0.4, duration: 0.4 + d.count, reduced });
    tl.call(
      () => {
        galaxy.birth = 1;
        counter.set(state.total);
      },
      undefined,
      t0 + D,
    );
    tl.to({}, { duration: 0.001 }, t0 + D + d.count);
  }

  /** Erreur (ou envoi annulé) : froissement et rougeur, puis la feuille s'en va. */
  function onError(detail, at) {
    if (state.appended) return;
    state.appended = true;
    state.error = detail;
    const F = T.froissement;
    tl.addLabel('froissement', at);
    if (detail?.code === 'annule') {
      tl.to(paper, { opacity: 0, duration: 0.3, ease: 'none' }, at);
      return;
    }
    tl.call(
      () => {
        paper.setProcessing(false);
        ctx.sound('shatter', { volume: 0.45, rate: 1.2 });
      },
      undefined,
      at,
    );
    if (variant.reduced) {
      // Pas de déformation : la rougeur porte l'information (PaperSheet.crumple en mouvement réduit).
      tl.call(() => void paper.crumple(), undefined, at);
    } else {
      tl.fromTo(
        paper,
        { crumpled: 0 },
        { crumpled: 1, duration: F.crumple, ease: 'power3.out', immediateRender: false },
        at,
      );
    }
    tl.to(paper, { opacity: 0, duration: F.hide, ease: 'power1.in' }, at + F.crumple + F.hold);
  }

  /** Données reçues en direct : ajoutées à l'instant courant (jamais en retard sur l'information). */
  const live = (handler) => (detail) => {
    if (state.appended) return;
    handler(detail, Math.max(tl.time(), L.envoi));
    if (gate?.waiting) gate.open();
    else if (tl.paused() && ctx.started) tl.play();
  };

  if (data.ingest) onIngested(data.ingest, L.dissolution);
  else if (data.error) onError(data.error, L.traitement);
  else {
    ctx.listen('ingested', live(onIngested));
    ctx.listen('upload-error', live(onError));
    ctx.timeout(INGEST_TIMEOUT_MS, () => {
      if (!state.appended) live(onError)({ code: 'annule' });
    });
  }

  ctx.controls.finishStable = () => {
    galaxy.birth = 1;
    if (state.total) counter.set(state.total);
  };
  ctx.state = state;
  return tl;
}

/**
 * Point de dépôt par défaut : centre du formulaire de dépôt s'il est visible, sinon le tiers gauche.
 * @param {{left: number, top: number, width: number, height: number}} v
 * @param {HTMLElement | null | undefined} root
 */
function defaultPoint(v, root) {
  const form = root?.querySelector?.('[data-upload-form]');
  if (form instanceof HTMLElement) {
    const r = form.getBoundingClientRect();
    if (r.width > 0 && r.bottom > 0 && r.top < v.height)
      return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
  }
  return { x: v.left + v.width * 0.32, y: v.top + v.height * 0.5 };
}

/**
 * Compteur décoratif « N passages ajoutés » (aria-hidden : le message de ui/upload.js est la source exacte)
 * et note du ratio des particules (visible : elle explique ce que montre la 3D).
 * @param {import('./director.js').SequenceContext} ctx
 */
function createCounter(ctx) {
  const host =
    ctx.root?.querySelector?.('[data-upload-status]') ??
    ctx.root?.querySelector?.('[data-lab-status]') ??
    null;
  if (!(host instanceof HTMLElement) || typeof document === 'undefined') {
    return { set: () => {}, note: () => {} };
  }
  host.parentElement?.querySelector('[data-upload-counter]')?.remove();
  const box = document.createElement('div');
  box.dataset.uploadCounter = '';
  box.className = 'grid gap-1 text-sm';
  const count = document.createElement('p');
  count.className = 'tabular text-ink';
  count.setAttribute('aria-hidden', 'true');
  const ratio = document.createElement('p');
  ratio.className = 'text-dim';
  box.append(count, ratio);
  host.after(box);
  box.hidden = true;
  ctx.keep(() => box.remove());
  let last = -1;
  return {
    /** @param {number} value */
    set(value) {
      if (value === last) return;
      last = value;
      box.hidden = false;
      count.textContent = counterText(value);
    },
    /** @param {string | null} text */
    note(text) {
      ratio.textContent = text ?? '';
      ratio.hidden = !text;
    },
  };
}
