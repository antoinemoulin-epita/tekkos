/**
 * M1 : l'ouverture (palier 3). THE_PLAN §6 M1.
 *
 * Étiquettes : noir, fil, impact, logo, interface.
 * 1. noir (0 à 0,5 s) : fond noir, grain léger ;
 * 2. fil : un fil de lumière entre dans le cadre ; sa longueur suit la vraie progression du chargement du
 *    monde (tekkos:world-progress, émis par boot/world-loader.js d'après les étapes du chargement et le
 *    LoadingManager de world/assets.js) ; à « impact », si le monde n'est pas prêt, la timeline attend au
 *    plus `maxWait` (fin et attente ≤ 4,5 s), puis repart quoi qu'il arrive ;
 * 3. impact : le fil frappe le prisme (un seul éclat), qui se décompose en six rayons colorés ;
 * 4. logo : les rayons dessinent les lettres TEKKOS (traits SVG, stroke-dashoffset avec pathLength = 1) ;
 * 5. interface : la couche s'efface, la page apparaît.
 *
 * La couche est du DOM (ui/opening-layer.js) au-dessus de la page, sans 3D : l'ouverture se joue pendant
 * que le monde charge. En direct, ui/opening.js la crée dès le premier script, puis charge ce module
 * (morceau partagé avec GSAP) et joue la timeline. Ce module n'importe que gsap et eases.js (pas de three,
 * pas de SplitText ni de ScrollTrigger) : il ne pèse presque rien de plus que GSAP lui-même.
 *
 * Variantes : mouvement réduit et niveau repli (logo fixe, fondu de 300 ms) ; mobile (composition en
 * portrait, mêmes horaires). Dans fx-lab, la progression du chargement est simulée par le temps.
 *
 * Critères d'acceptation (THE_PLAN §6 M1) : ≤ 4,5 s (plafond aussi tenu par ui/opening.js) ; passable
 * (bouton après 1 s, Échap, clic) ; une fois par session ; contenu HTML dans le DOM dès le départ (seule la
 * partie dessinée est aria-hidden) ; couche fixe, aucun décalage de mise en page.
 */
import { gsap } from 'gsap';
import { EASES } from './eases.js';
import { labLoadProgress, m01Timings, threadLength } from './timing.js';
import { createOpeningLayer } from '../ui/opening-layer.js';

export const meta = Object.freeze({
  id: 'm01',
  titre: 'Ouverture',
  palier: 3,
  labels: ['noir', 'fil', 'impact', 'logo', 'interface'],
  station: 'home',
  fixtures: [],
});

/** Opacité du grain au repos. */
const GRAIN = 0.07;

/**
 * @param {{variant: {reduced: boolean, mobile: boolean}, data?: any, lab?: boolean,
 *   controls?: Record<string, Function>, cleanup?: (fn: () => void) => void}} ctx
 *   data : {layer?, progress?: () => number, deadline?: number (performance.now() en ms)}
 * @returns {gsap.core.Timeline}
 */
export function build(ctx) {
  const { variant } = ctx;
  const data = ctx.data ?? {};
  const controls = ctx.controls ?? (ctx.controls = {});
  /** @type {import('../ui/opening-layer.js').OpeningLayer} */
  let layer = data.layer;
  if (!layer) {
    // fx-lab : la couche est créée ici, sans bouton, et retirée à l'arrêt de la séquence.
    layer = createOpeningLayer(document, { mobile: variant.mobile, lab: true });
    document.body.append(layer.root);
    ctx.cleanup?.(() => layer.root.remove());
  }
  const P = layer.parts;
  const T = m01Timings(variant);
  const L = T.labels;
  const d = T.durations;
  const tl = gsap.timeline({ paused: true });
  const lab = Boolean(ctx.lab);
  const progressOf = typeof data.progress === 'function' ? data.progress : () => labLoadProgress(tl.time());

  for (const [name, at] of Object.entries(L)) tl.addLabel(name, at);
  const start = layer.geometry.threadStart;
  const entry = layer.points.entry;

  /** @param {number} length 0 à 1 */
  const drawThread = (length) => {
    const offset = String(1 - length);
    P.core.setAttribute('stroke-dashoffset', offset);
    P.halo.setAttribute('stroke-dashoffset', offset);
    P.tip.setAttribute('cx', String(start.x + (entry.x - start.x) * length));
    P.tip.setAttribute('cy', String(start.y + (entry.y - start.y) * length));
    P.tip.setAttribute('opacity', length > 0.001 ? '1' : '0');
  };

  if (variant.reduced) {
    // Logo fixe, pas de fil ni de rayons ; fondu de 300 ms.
    tl.set(P.letters.flat(), { attr: { 'stroke-dashoffset': 0 } }, 0);
    tl.set(P.prism, { attr: { opacity: 0.45 } }, 0);
    tl.set(P.grain, { opacity: GRAIN }, 0);
    tl.to(layer.root, { opacity: 0, duration: d.fade, ease: 'none' }, L.interface);
  } else {
    // --- noir ---
    tl.fromTo(
      P.grain,
      { opacity: 0 },
      { opacity: GRAIN, duration: d.grain, ease: 'none', immediateRender: false },
      L.noir,
    );

    // --- fil : longueur = min(enveloppe, progression réelle) ---
    const envelope = { k: 0 };
    tl.fromTo(
      envelope,
      { k: 0 },
      {
        k: 1,
        duration: d.thread,
        ease: 'power1.inOut',
        immediateRender: false,
        onUpdate: () => drawThread(threadLength(envelope.k, progressOf())),
      },
      L.fil,
    );
    // Le prisme se devine avant l'impact : le fil a une cible.
    tl.fromTo(
      P.prism,
      { attr: { opacity: 0 } },
      { attr: { opacity: 0.45 }, duration: 0.6, ease: 'none', immediateRender: false },
      L.fil + 0.6,
    );

    // Porte d'attente (en direct seulement) : monde pas encore chargé à l'impact.
    if (!lab) {
      tl.call(() => wait(), undefined, L.impact - 0.001);
    }

    // --- impact : un seul éclat du prisme, le fil entre dans le verre ---
    tl.to([P.core, P.halo, P.tip], { attr: { opacity: 0 }, duration: 0.3, ease: 'power1.in' }, L.impact);
    tl.to(P.prism, { attr: { opacity: 1 }, duration: 0.12, ease: 'none' }, L.impact);
    // Un seul éclat (WCAG 2.3.1) : le verre et le halo montent puis redescendent en 0,35 s.
    tl.fromTo(
      [P.prismFill, P.glow],
      { attr: { 'fill-opacity': 0.5, opacity: 0 } },
      {
        attr: { 'fill-opacity': 1, opacity: 1 },
        duration: d.flash * 0.35,
        ease: 'power2.out',
        immediateRender: false,
      },
      L.impact,
    );
    tl.to(
      [P.prismFill, P.glow],
      { attr: { 'fill-opacity': 0.6, opacity: 0.35 }, duration: d.flash * 0.65, ease: 'power2.in' },
      L.impact + d.flash * 0.35,
    );
    P.rays.forEach((ray, i) => {
      tl.fromTo(
        ray,
        { attr: { 'stroke-dashoffset': 1 } },
        { attr: { 'stroke-dashoffset': 0 }, duration: d.ray, ease: EASES.lightSnap, immediateRender: false },
        L.impact + 0.1 + i * d.rayStagger,
      );
    });

    // --- logo : les lettres se tracent, les rayons s'effacent ---
    P.letters.forEach((letter, i) => {
      tl.fromTo(
        letter,
        { attr: { 'stroke-dashoffset': 1 } },
        {
          attr: { 'stroke-dashoffset': 0 },
          duration: d.letter,
          ease: 'power2.inOut',
          immediateRender: false,
        },
        L.logo + i * d.letterStagger,
      );
    });
    tl.to(P.raysGroup, { attr: { opacity: 0 }, duration: 0.4, ease: 'power1.in' }, L.logo + 0.55);
    tl.to(P.prism, { attr: { opacity: 0.35 }, duration: 0.5, ease: 'none' }, L.logo + 0.5);
    tl.to(P.glow, { attr: { opacity: 0 }, duration: 0.6, ease: 'none' }, L.logo + 0.4);

    // --- interface : la couche s'efface ---
    tl.to(layer.root, { opacity: 0, duration: d.fade, ease: 'power2.out' }, L.interface);
    tl.fromTo(
      P.svg,
      { scale: 1 },
      {
        scale: 1.04,
        duration: d.fade,
        ease: 'power1.out',
        immediateRender: false,
        transformOrigin: '50% 50%',
      },
      L.interface,
    );
  }
  tl.to({}, { duration: 0.001 }, T.end);

  /** @type {(() => void) | null} */
  let stopWait = null;
  /** Attend la fin du chargement à l'impact, sans dépasser le plafond de l'ouverture. */
  function wait() {
    if (progressOf() >= 1) return;
    const deadline = Number.isFinite(data.deadline)
      ? data.deadline - (T.end - L.impact) * 1000
      : performance.now() + T.maxWait * 1000;
    const limit = Math.min(deadline, performance.now() + T.maxWait * 1000);
    if (performance.now() >= limit) return;
    tl.pause();
    const tick = () => {
      const progress = progressOf();
      drawThread(threadLength(1, progress));
      if (progress >= 1 || performance.now() >= limit) {
        release();
        tl.play();
      }
    };
    const release = () => {
      gsap.ticker.remove(tick);
      stopWait = null;
    };
    stopWait = release;
    gsap.ticker.add(tick);
  }

  /** Passer : fondu court de la couche (mouvement réduit compris), la timeline s'arrête. */
  controls.skip = () => {
    stopWait?.();
    tl.pause();
    return gsap.to(layer.root, { opacity: 0, duration: variant.reduced ? 0.15 : 0.25, ease: 'none' });
  };
  controls.abandon = () => stopWait?.();
  ctx.cleanup?.(() => stopWait?.());
  return tl;
}
