/**
 * M4 : le dépôt (palier 2). THE_PLAN §6 M4, refonte « documents en particules » (décembre 2026).
 *
 * Le document lui-même devient matière : sa vraie première page (le fichier choisi est lu dans le
 * navigateur, sans réseau : PDF.js pour un PDF, texte mis en page pour un TXT ou un DOCX, titre et type
 * seulement pour un fichier illisible) est échantillonnée en particules qui gardent son encre (ParticleImage,
 * world.particlePage). Tout ce qui bouge a de la matière : un ressort (élan, léger dépassement, repos).
 *
 * Étiquettes : apparition, envoi, traitement, dissolution, arrivee, compteur ; en cas d'erreur, froissement.
 * 1. apparition : la page éclot depuis le point de dépôt (curseur, sinon le bord de la colonne) et se pose
 *    près de la zone de dépôt ; posée, la page nette apparaît ; le monde recule un peu (orbe atténué) ;
 * 2. envoi : la page se remplit de lumière du haut vers le bas au rythme réel de l'XHR (upload-progress) ;
 * 3. traitement : envoi fini, la page respire et une ligne de balayage la parcourt, jusqu'à la réponse ;
 * 4. dissolution : à tekkos:ingested, la page coule en vague vers l'orbe (le haut de la page part en
 *    premier) avec un petit élan vers le lecteur ;
 * 5. arrivee : ses particules se posent sur le nouveau segment du document dans la bande, une étoile par
 *    passage réel (galaxy.addStars, répartition dans l'ordre de lecture : le haut de la page rejoint le
 *    premier passage) ; les étoiles naissent au rythme des arrivées ; une ondulation lumineuse parcourt
 *    l'orbe depuis le point d'impact (galaxy.shockLight) ;
 * 6. compteur : le segment du document s'illumine puis s'apaise ; « N passages ajoutés » (compteur
 *    décoratif aria-hidden : le message HTML de ui/upload.js donne N exact dès la réponse).
 * Sans chunk_count (list_chunk_refs de B absente) : la page se fond dans l'orbe, aucune étoile n'est
 * créée et rien n'affirme un nombre.
 * Erreur : la page rougit et se froisse (alert), puis tombe en poussière ; envoi annulé : simple fondu.
 *
 * Temps : en direct, la page est rendue pendant que l'envoi part (porte d'attente de 1,5 s au plus avant
 * l'apparition, puis sans page) ; « envoi » et « traitement » suivent les événements (attente de la réponse
 * 180 s au plus). Dans fx-lab (données fournies), une progression simulée rend tout déterministe : la
 * timeline est l'horloge des particules (matter.js, createMatterClock).
 * Variantes : mouvement réduit (page en fondu, étoiles posées en place, pas d'ondulation ni de vol, mêmes
 * informations) ; mobile (page plus petite, au-dessus du formulaire) ; basse (moins de particules :
 * ParticleImage) ; repli : pas de monde, l'HTML seul.
 *
 * Critères d'acceptation (THE_PLAN §6 M4) : N affiché = chunk_count du serveur ; dépôt au clavier et
 * erreurs humaines (ui/upload.js) ; la liste HTML est juste même sans monde (la séquence n'y touche pas).
 */
import { Vector3 } from 'three';
import { fibonacciSphere } from '../objects/particle-grid.js';
import { renderDocumentPage, SOURCE_WIDTH } from '../objects/page-source.js';
import { ORB } from '../world/layout.js';
import { mulberry32 } from '../world/rng.js';
import { gsap } from './gsap.js';
import { asideFor } from './documents-preview.js';
import { addGate, immerseTween } from './helpers.js';
import { createMatterClock, dustTargets, placePage, SPRINGS } from './matter.js';
import { counterText, counterValue, INFO_BUDGET, INGEST_TIMEOUT_MS, m04Timings } from './timing.js';

export const meta = Object.freeze({
  id: 'm04',
  titre: 'Dépôt',
  palier: 2,
  labels: ['apparition', 'envoi', 'traitement', 'dissolution', 'arrivee', 'compteur'],
  errorLabels: ['froissement'],
  station: 'documents',
  fixtures: ['ingest'],
});

/** Distance de la page devant la caméra. */
const PAGE_DEPTH = 5.2;
/** Instant où la page est posée (ressort « form » et vague) : départ le plus tôt vers l'orbe. */
const FORMED = 1.15;
/** Délai maximal du rendu de la page avant de continuer sans elle (ms). */
const RENDER_TIMEOUT_MS = 1500;
/** Éclat de l'orbe pendant que la page est « en main ». */
const DIMMED = 0.5;
/** Intensité de la lumière de l'envoi et du balayage. */
const FILL = 0.85;
/** Rougeur de la page refusée (0 à 1). */
const ALERT = 0.62;
/** Demi-hauteur de la ligne de balayage (part de la page). */
const SCAN_HALF = 0.03;
/** Inclinaison du globe de repli (même pôle que l'orbe). */
const GLOBE_TILT = /** @type {[number, number]} */ ([0.32, 0.38]);

/**
 * Lance le rendu de la page (une seule fois par exécution). Dans fx-lab, la séquence attend la page avant
 * sa construction (sauts aux étiquettes exacts) ; en direct, jamais : les événements de l'envoi arrivent
 * pendant ce temps.
 * @param {import('./director.js').SequenceContext} ctx
 */
export async function prepare(ctx) {
  const render = startRender(ctx);
  if (ctx.lab) await render;
}

/** @param {import('./director.js').SequenceContext} ctx */
function startRender(ctx) {
  if (ctx.state?.render) return ctx.state.render;
  const { world, data } = ctx;
  const file = data.file instanceof Blob ? data.file : null;
  // Page déjà rendue (tests, démonstrations) : utilisée telle quelle.
  /** @type {Promise<any>} */
  const render = data.source?.canvas
    ? Promise.resolve(data.source)
    : file
      ? renderDocumentPage(
          { file, type: data.type || undefined, title: data.title ?? /** @type {any} */ (file).name },
          { width: SOURCE_WIDTH[world.quality] ?? SOURCE_WIDTH.haute, signal: ctx.signal },
        ).catch(() => null)
      : Promise.resolve(null);
  const holder = { render, result: /** @type {any} */ (undefined) };
  render.then((result) => {
    holder.result = result ?? null;
  });
  ctx.state = { ...(ctx.state ?? {}), render, holder };
  return render;
}

/**
 * @param {import('./director.js').SequenceContext} ctx data : {type, file?, title?, point?, ingest?,
 *   error?, deterministic?}
 * @returns {gsap.core.Timeline}
 */
export function build(ctx) {
  const { world, variant, data } = ctx;
  const { galaxy } = world;
  const page = world.particlePage;
  const T = m04Timings(variant);
  const L = T.labels;
  const d = T.durations;
  const tl = gsap.timeline({ paused: true });
  const reduced = variant.reduced;
  const deterministic = Boolean(data.deterministic);
  startRender(ctx);
  const holder = ctx.state.holder;

  gsap.killTweensOf(page);
  page.reset();
  const base = { brightness: galaxy.brightness, shockRadius: galaxy.shockRadius };
  const clock = createMatterClock(tl, [page], { deterministic });
  const counter = createCounter(ctx);
  const state = {
    /** @type {any} */
    ingest: null,
    /** @type {any} */
    error: null,
    appended: false,
    installed: false,
    processing: false,
    progress: 0,
    total: 0,
    /** @type {number | null} */
    documentId: null,
    /** @type {ReturnType<typeof placePage> | null} */
    placement: null,
    /** @type {gsap.core.Tween | null} */
    loop: null,
    render: ctx.state.render,
    holder,
  };

  /** Pose la page (source rendue) : à l'écran près de la zone de dépôt, éclose depuis le point de dépôt. */
  function install() {
    if (state.installed || !holder.result?.canvas || ctx.signal.aborted) return state.installed;
    state.installed = true;
    page.setSource(holder.result.canvas, { look: 'light' });
    const rect = pageRect(world, ctx.root, variant);
    state.placement = placePage(world, page, rect, PAGE_DEPTH);
    page.opacity = 0;
    page.showCrisp(true);
    if (reduced) return true;
    // Sur grand écran, l'orbe glisse à droite pour que la page ne le chevauche pas ; il revient à la dissolution.
    const orb = world.orbOnScreen?.();
    if (orb) void world.cameraRig.setAside(asideFor(orb, rect, world.viewport.width, world.cameraRig.aside));
    // Éclosion : la matière se rassemble depuis une nébuleuse autour du point de dépôt (repère de la page).
    const origin = bloomOrigin(rect, page.aspect, data.point);
    page.setTargets(nebula(page.count, origin), {
      space: state.placement.space,
      size: 1.0,
      glow: 0.4,
      gain: 0.26,
      wobble: 0.01,
    });
    page.morph = 1;
    page.setWave({ origin: [origin.u, origin.v], spread: 0.45, jitter: 0.35 });
    return true;
  }

  /** Lumière de l'envoi : la page se remplit du haut vers le bas. @param {number} p @param {number} [duration] */
  function fill(p, duration = 0) {
    if (!state.installed) return;
    page.highlightRect([0, 0, 1, Math.max(0, Math.min(1, p))], { strength: FILL, duration });
  }

  /** Respiration et balayage (phase 0 à 1). @param {number} phase */
  function breathe(phase) {
    if (!state.installed) return;
    const f = phase - Math.floor(phase);
    const y = -SCAN_HALF + f * (1 + 2 * SCAN_HALF);
    page.highlightRect([0, y - SCAN_HALF, 1, y + SCAN_HALF], { strength: 0.95, duration: 0 });
    page.opacity = reduced ? 1 : 0.86 + 0.14 * Math.cos(f * Math.PI * 2);
  }

  /** En direct : boucle de traitement hors timeline (la timeline attend la réponse à sa porte). */
  function startProcessing() {
    if (state.processing || state.appended) return;
    state.processing = true;
    const proxy = { phase: 0 };
    state.loop = /** @type {gsap.core.Tween} */ (
      ctx.track(
        gsap.to(proxy, {
          phase: 1,
          duration: d.breath,
          ease: 'none',
          repeat: -1,
          onUpdate: () => breathe(proxy.phase),
        }),
      )
    );
  }
  function stopProcessing() {
    state.loop?.kill();
    state.loop = null;
    state.processing = false;
  }

  // --- apparition ---
  tl.addLabel('apparition', L.apparition);
  /** @type {ReturnType<typeof addGate> | null} */
  let ready = null;
  if (!deterministic && holder.result === undefined) {
    // Page en cours de rendu : la timeline l'attend (1,5 s au plus) avant de la faire éclore.
    ready = addGate(tl, 0.001, { isOpen: () => holder.result !== undefined });
    const opened = () => {
      if (ctx.signal.aborted) return;
      install();
      if (state.progress > 0) fill(state.progress);
      if (state.processing) breathe(0);
      ready?.open();
    };
    state.render.then(opened);
    ctx.timeout(RENDER_TIMEOUT_MS, () => {
      if (holder.result === undefined) holder.result = null;
      opened();
    });
  }
  clock.at(0.002, () => {
    if (!install()) return;
    if (!reduced) void page.formImage({ ...SPRINGS.form, velocity: 0 });
  });
  tl.fromTo(
    page,
    { opacity: 0 },
    { opacity: 1, duration: reduced ? 0.2 : 0.35, ease: 'power1.out', immediateRender: false },
    0.002,
  );
  if (!reduced) tl.to(galaxy, { brightness: base.brightness * DIMMED, duration: 0.8, ease: 'power1.out' }, 0);

  // --- envoi, traitement ---
  tl.addLabel('envoi', L.envoi);
  /** @type {ReturnType<typeof addGate> | null} */
  let gate = null;
  if (data.ingest || data.error) {
    const sim = { p: 0 };
    tl.fromTo(
      sim,
      { p: 0 },
      {
        p: 1,
        duration: d.upload,
        ease: 'power1.inOut',
        immediateRender: false,
        onUpdate: () => fill(sim.p),
      },
      L.envoi,
    );
    tl.addLabel('traitement', L.traitement);
    if (data.ingest) {
      const scan = { phase: 0 };
      tl.fromTo(
        scan,
        { phase: 0 },
        {
          phase: d.processing / d.breath,
          duration: d.processing,
          ease: 'none',
          immediateRender: false,
          onUpdate: () => breathe(scan.phase),
        },
        L.traitement,
      );
    }
  } else {
    // En direct : « traitement » est l'instant où l'envoi finit ; la porte attend la réponse.
    tl.addLabel('traitement', L.envoi);
    gate = addGate(tl, L.envoi, { isOpen: () => state.appended });
    tl.to({}, { duration: 1 }, L.envoi);
    ctx.listen('upload-progress', ({ loaded, total } = {}) => {
      if (state.appended || !(total > 0)) return;
      state.progress = loaded / total;
      fill(state.progress, 0.12);
      if (loaded >= total) startProcessing();
    });
  }

  /** Réponse 201 : la page coule vers l'orbe et se pose sur les étoiles de son segment. */
  function onIngested(response, at) {
    if (state.appended) return;
    state.appended = true;
    state.ingest = response;
    const chunks = Array.isArray(response?.chunks) ? response.chunks : [];
    const total = Number.isInteger(response?.chunk_count) ? response.chunk_count : null;
    const documentId = Number(response?.document?.id);
    const known = total !== null && chunks.length > 0 && Number.isFinite(documentId);
    const t0 = at;
    state.total = known ? /** @type {number} */ (total) : 0;
    state.documentId = known ? documentId : null;
    tl.addLabel('dissolution', t0);
    tl.addLabel('arrivee', L.arrivee - L.dissolution + t0);
    tl.addLabel('compteur', L.compteur - L.dissolution + t0);
    const end = t0 + (T.end - L.dissolution);

    clock.at(t0, () => {
      stopProcessing();
      // L'orbe revient au centre pendant que la page coule vers lui.
      if (world.cameraRig.aside > 0) void world.cameraRig.setAside(0, { duration: 0.9 });
      let stars = null;
      if (known) stars = galaxy.addStars(chunks, response.document, { hidden: !reduced });
      if (!state.installed) return;
      page.highlightRect(null);
      page.opacity = 1;
      if (stars && stars.count > 0) {
        page.setTargets(stars.positions, {
          space: stars.space,
          assign: 'reading',
          arrival: 'fade',
          jitter: 0.035,
          size: 1.25,
          glow: 0.35,
        });
      } else {
        // Sans passages connus : la page s'enroule sur l'orbe et s'y fond, sans étoile.
        page.setTargets(fibonacciSphere(page.count, { radius: ORB.radius * 1.012, tilt: GLOBE_TILT }), {
          space: galaxy.object3d,
          arrival: 'fade',
          light: true,
        });
      }
      page.setWave({ origin: [0.5, 0], spread: 0.6, jitter: 0.3 });
      // Petit élan vers le lecteur (le ressort part vers l'arrière), puis la vague coule vers l'orbe.
      void page.formTargets({ ...SPRINGS.flow, velocity: reduced ? 0 : -2.5 });
    });
    // Après la lumière de l'envoi et le balayage (rendus avant dans l'ordre de la timeline) : page nue.
    tl.call(
      () => {
        ctx.sound('dissolve');
        if (!state.installed) return;
        page.highlightRect(null);
        page.opacity = 1;
      },
      undefined,
      t0,
    );
    if (!reduced) {
      tl.to(galaxy, { brightness: base.brightness, duration: 1.2, ease: 'power1.inOut' }, t0 + 0.2);
      immerseTween(tl, world.cameraRig, true, { at: t0 + 0.15, duration: 0.9, reduced });
      immerseTween(tl, world.cameraRig, false, { at: t0 + 2, duration: 1.1, reduced });
    }

    // Étoiles : elles naissent au rythme des arrivées (mouvement réduit : posées en place).
    if (known) {
      if (reduced) {
        tl.call(() => counter.set(state.total), undefined, t0);
      } else {
        tl.fromTo(
          galaxy,
          { birth: 0 },
          {
            birth: 1,
            duration: d.birth,
            ease: 'power1.inOut',
            immediateRender: false,
            onUpdate: () => counter.set(counterValue(galaxy.birth, state.total)),
          },
          L.arrivee - L.dissolution + t0 - 0.05,
        );
      }
    }

    // Ondulation : un front de lumière parcourt l'orbe depuis le point d'impact.
    if (!reduced) {
      const impact = L.arrivee - L.dissolution + t0;
      tl.call(
        () => {
          const center =
            (known && galaxy.getDocumentCenter(documentId)) || nearestOrbPoint(galaxy, state.placement);
          galaxy.setShockOrigin(center);
          galaxy.shockWidth = 0.5;
          galaxy.shockLight = 1;
          galaxy.shockRadius = 0;
        },
        undefined,
        impact,
      );
      // Le segment s'allume (petit rayon, éclat plein), puis le front part et parcourt tout l'orbe.
      tl.fromTo(
        galaxy,
        { shockRadius: 0 },
        { shockRadius: 0.55, duration: 0.35, ease: 'power2.out', immediateRender: false },
        impact,
      );
      tl.to(
        galaxy,
        { shockRadius: ORB.radius * 2.3, duration: d.ripple - 0.5, ease: 'power1.in' },
        impact + 0.5,
      );
      tl.fromTo(
        galaxy,
        { shockGlow: 0 },
        { shockGlow: 1, duration: 0.25, ease: 'power1.out', immediateRender: false },
        impact,
      );
      tl.to(galaxy, { shockGlow: 0, duration: d.ripple - 0.5, ease: 'power1.in' }, impact + 0.5);
      tl.call(() => restoreShock(), undefined, impact + d.ripple);
    }

    // Segment du document : il s'illumine quand la page est posée, puis s'apaise.
    if (known) {
      const glowAt = L.compteur - L.dissolution + t0;
      tl.call(
        () => {
          galaxy.birth = 1;
          counter.set(state.total);
          galaxy.focusDocument(documentId, { duration: 0.35 });
        },
        undefined,
        glowAt,
      );
      tl.call(() => galaxy.focusDocument(null, { duration: 1.1 }), undefined, glowAt + d.glow);
    }
    clock.at(end - 0.05, () => {
      if (page.active) page.reset();
    });
    tl.to({}, { duration: 0.001 }, end);
  }

  /** Erreur (ou envoi annulé) : la page rougit, se froisse et tombe en poussière ; annulé : fondu. */
  function onError(detail, at) {
    if (state.appended) return;
    state.appended = true;
    state.error = detail;
    const F = T.froissement;
    tl.addLabel('froissement', at);
    tl.call(() => stopProcessing(), undefined, at);
    tl.to(galaxy, { brightness: base.brightness, duration: 0.8, ease: 'power1.inOut' }, at);
    if (detail?.code === 'annule') {
      tl.to(page, { opacity: 0, duration: 0.3, ease: 'none' }, at);
      clock.at(at + 0.31, () => page.reset());
      tl.to({}, { duration: 0.001 }, at + 0.32);
      return;
    }
    tl.call(() => ctx.sound('shatter', { volume: 0.45, rate: 1.2 }), undefined, at);
    clock.at(at, () => {
      if (state.installed) page.highlightRect(null);
    });
    if (reduced) tl.set(page, { alert: ALERT }, at);
    else {
      tl.fromTo(
        page,
        { alert: 0 },
        { alert: ALERT, duration: F.crumple, ease: 'power2.out', immediateRender: false },
        at,
      );
      tl.to(page, { opacity: 0.8, duration: F.crumple, ease: 'power1.out' }, at);
    }
    const fallAt = at + F.crumple + F.hold;
    if (reduced) {
      tl.to(page, { opacity: 0, duration: F.fall, ease: 'none' }, fallAt);
    } else {
      clock.at(fallAt, () => {
        if (!state.installed || !state.placement) return;
        page.setTargets(dustTargets(page), {
          space: state.placement.space,
          arrival: 'fade',
          size: 1.0,
          glow: 0.5,
          gain: 0.6,
          wobble: 0.01,
        });
        page.setWave({ origin: [0.5, 0], spread: 0.55, jitter: 0.6 });
        void page.formTargets(SPRINGS.fall);
      });
    }
    clock.at(fallAt + F.fall, () => {
      if (page.active) page.reset();
    });
    tl.to({}, { duration: 0.001 }, fallAt + F.fall + 0.01);
  }

  function restoreShock() {
    galaxy.shockGlow = 0;
    galaxy.shockLight = 0;
    galaxy.shockRadius = base.shockRadius;
  }

  /**
   * Données reçues en direct : ajoutées à l'instant courant. Réponse très rapide (dépôt local) : la page
   * finit d'éclore avant de partir, 800 ms au plus (le message HTML, lui, est déjà affiché).
   */
  const live = (handler) => (detail) => {
    if (state.appended) return;
    const now = tl.time();
    handler(detail, Math.max(L.envoi, now, Math.min(now + INFO_BUDGET, FORMED)));
    if (gate?.waiting) gate.open();
    else if (tl.paused() && ctx.started && !ready?.waiting) tl.play();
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
  clock.finalize(tl.duration());

  /** État final stable : étoiles toutes là, segment au repos, orbe rallumé, page retirée. */
  const settle = () => {
    stopProcessing();
    galaxy.birth = 1;
    if (state.total) counter.set(state.total);
    if (state.documentId !== null) galaxy.focusDocument(null, { duration: 0 });
    restoreShock();
    gsap.killTweensOf(galaxy, 'brightness');
    galaxy.brightness = base.brightness;
    page.reset();
  };
  ctx.controls.finishStable = settle;
  ctx.controls.abandon = settle;
  ctx.cleanup(() => {
    stopProcessing();
    if (galaxy.brightness !== base.brightness) {
      gsap.to(galaxy, { brightness: base.brightness, duration: 0.3, overwrite: 'auto' });
    }
    if (galaxy.shockLight > 0) restoreShock();
  });
  ctx.state = state;
  return tl;
}

/**
 * Rectangle de la page à l'écran (pixels CSS) :
 * - grand écran (zone de la scène à droite de la colonne) : au bord gauche de la zone, à hauteur du
 *   formulaire de dépôt, à gauche de l'orbe ;
 * - mobile et tablette : petite page en haut à droite, au-dessus du contenu ;
 * - fx-lab : à gauche de l'orbe.
 * @param {import('../world/World.js').World} world
 * @param {HTMLElement | null | undefined} root
 * @param {import('./timing.js').Variant} variant
 */
export function pageRect(world, root, variant) {
  const v = world.viewport;
  const area = root?.querySelector?.('[data-stage-area]');
  const a = area instanceof HTMLElement ? area.getBoundingClientRect() : null;
  const form = root?.querySelector?.('[data-upload-form]');
  const f = form instanceof HTMLElement ? form.getBoundingClientRect() : null;
  if (a && a.width > 200 && a.height > 200) {
    const height = Math.min(a.height * 0.5, 440);
    const width = height / Math.SQRT2;
    const top = Math.max(
      a.top + 72,
      Math.min((f?.top ?? a.top + a.height * 0.25) - 10, a.bottom - height - 32),
    );
    return { left: a.left + Math.max(20, a.width * 0.05), top, width, height };
  }
  if (variant.mobile || !root?.querySelector?.('[data-lab-status]')) {
    const height = Math.min(v.height * 0.28, 300);
    const width = height / Math.SQRT2;
    return { left: v.left + v.width - width - 18, top: v.top + 84, width, height };
  }
  const height = v.height * 0.62;
  return { left: v.left + v.width * 0.07, top: v.top + v.height * 0.2, width: height / Math.SQRT2, height };
}

/**
 * Nébuleuse de l'éclosion : nuage gaussien aplati autour du point de dépôt (repère de la page, largeur 1).
 * @param {number} count
 * @param {{x: number, y: number}} origin
 */
export function nebula(count, origin) {
  const out = new Float32Array(count * 3);
  const random = mulberry32(0x2f6b ^ count);
  const gauss = () => Math.sqrt(-2 * Math.log(Math.max(1e-6, random()))) * Math.cos(2 * Math.PI * random());
  for (let i = 0; i < count; i++) {
    out[i * 3] = origin.x + gauss() * 0.16;
    out[i * 3 + 1] = origin.y + gauss() * 0.22;
    out[i * 3 + 2] = 0.05 + gauss() * 0.12;
  }
  return out;
}

/**
 * Noyau de l'éclosion dans le repère de la page (largeur 1, y vers le haut) et origine de la vague (u, v) :
 * le point de dépôt s'il est connu, sinon près du bord gauche (la page sort de la colonne).
 * @param {{left: number, top: number, width: number, height: number}} rect
 * @param {number} aspect
 * @param {{x: number, y: number} | undefined} point
 */
function bloomOrigin(rect, aspect, point) {
  const fit = Math.min(rect.width, rect.height / Math.max(1e-3, aspect));
  const cx = rect.left + rect.width / 2;
  const cy = rect.top + rect.height / 2;
  let x = -0.36;
  let y = 0;
  if (point && Number.isFinite(point.x) && Number.isFinite(point.y)) {
    x = Math.max(-0.75, Math.min(0.75, (point.x - cx) / fit));
    y = Math.max(-aspect * 0.75, Math.min(aspect * 0.75, -(point.y - cy) / fit));
  }
  const u = Math.max(0, Math.min(1, x + 0.5));
  const v = Math.max(0, Math.min(1, 0.5 - y / Math.max(1e-3, aspect)));
  return { x, y, u, v };
}

/**
 * Point de l'orbe le plus proche de la page (impact sans étoile).
 * @param {any} galaxy
 * @param {{center: import('three').Vector3} | null} placement
 */
function nearestOrbPoint(galaxy, placement) {
  galaxy.object3d.updateWorldMatrix(true, false);
  const origin = galaxy.object3d.getWorldPosition(new Vector3());
  if (!placement) return origin;
  const dir = placement.center.clone().sub(origin);
  if (dir.lengthSq() < 1e-6) dir.set(-1, 0, 0);
  return origin.addScaledVector(dir.normalize(), ORB.radius);
}

/**
 * Compteur décoratif « N passages ajoutés » (aria-hidden : le message de ui/upload.js est la source exacte).
 * @param {import('./director.js').SequenceContext} ctx
 */
function createCounter(ctx) {
  const host =
    ctx.root?.querySelector?.('[data-upload-status]') ??
    ctx.root?.querySelector?.('[data-lab-status]') ??
    null;
  if (!(host instanceof HTMLElement) || typeof document === 'undefined') {
    return { set: () => {} };
  }
  host.parentElement?.querySelector('[data-upload-counter]')?.remove();
  const box = document.createElement('div');
  box.dataset.uploadCounter = '';
  box.className = 'grid gap-1 text-sm';
  const count = document.createElement('p');
  count.className = 'tabular text-ink';
  count.setAttribute('aria-hidden', 'true');
  box.append(count);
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
  };
}
