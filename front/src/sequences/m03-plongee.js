/**
 * M3 : la plongée après la connexion (palier 3). THE_PLAN §6 M3.
 *
 * Déclencheur : navigation htmx de la page de connexion vers le tableau de bord (tekkos:navigate
 * {page: 'dashboard', from: 'login'}), donc juste après une connexion réussie.
 * Étiquettes : dispersion, cartes, vol, apparition (≤ 1,8 s).
 * 1. dispersion : les étoiles d'exemple (ou la poussière seule) s'écartent et s'éteignent ;
 * 2. cartes : les cartes du tableau de bord glissent en cascade (déjà lisibles : départ à 35 %) ;
 * 3. vol : la caméra plonge vers le centre de la galaxie et ressort à la station « tableau de bord » ;
 * 4. apparition : les étoiles réelles de l'utilisateur (galaxy_data.php, émis par bridge/data.js) se
 *    resserrent et apparaissent ; leur nombre est le vrai nombre de passages.
 *
 * Jamais d'étoiles d'exemple mélangées aux vraies : la galaxie reste éteinte de l'arrivée des vraies données
 * (setData les remplace d'un coup) jusqu'à l'apparition ; si elles ne sont pas arrivées à l'apparition, la
 * timeline attend (2,5 s au plus), puis vide la galaxie d'exemple et la montre vide.
 * Le tableau de bord est utilisable tout de suite (le vol est décoratif) ; toute action de l'utilisateur
 * (clic, touche, molette, toucher) termine la séquence sur son état final (régisseur).
 * Mouvement réduit : pas de vol (World fait un fondu de l'image et un saut de caméra), galaxie en fondu de
 * 0,2 s, cartes inchangées. Dans fx-lab : les « vraies » étoiles sont un sous-ensemble des fixtures.
 */
import { Vector3 } from 'three';
import { gsap } from './gsap.js';
import { addGate, bezierPoint, capturePose, holdCamera, stationPose } from './helpers.js';
import { EMPTY_SAMPLE, sample } from './sample.js';
import { m03Timings, REAL_STARS_TIMEOUT_MS } from './timing.js';

export const meta = Object.freeze({
  id: 'm03',
  titre: 'Plongée',
  palier: 3,
  labels: ['dispersion', 'cartes', 'vol', 'apparition'],
  station: 'auth',
  fixtures: [],
});

/**
 * @param {import('./director.js').SequenceContext} ctx data : {real?} (fx-lab : données « réelles »)
 * @returns {gsap.core.Timeline}
 */
export function build(ctx) {
  const { world, variant, data } = ctx;
  const { galaxy, cameraRig: rig } = world;
  const T = m03Timings(variant);
  const L = T.labels;
  const d = T.durations;
  const tl = gsap.timeline({ paused: true });
  for (const [name, at] of Object.entries(L)) tl.addLabel(name, at);
  const scale = galaxy.object3d.scale;
  const state = { real: false, held: false };
  const look = { out: 0, in: 0 };

  /** Pose la galaxie selon la dispersion (out) et l'apparition (in). */
  const apply = () => {
    let s;
    if (look.in > 0) {
      galaxy.opacity = look.in;
      s = 0.78 + 0.22 * look.in;
    } else {
      // Vraies étoiles arrivées pendant la dispersion : elles restent éteintes jusqu'à l'apparition.
      galaxy.opacity = state.real ? 0 : 1 - look.out;
      s = 1 + 0.6 * look.out;
    }
    scale.setScalar(variant.reduced ? 1 : s);
  };

  /** Plus d'étoiles d'exemple à l'écran, quoi qu'il arrive. */
  const dropSample = () => {
    if (sample.shown) {
      galaxy.setData(EMPTY_SAMPLE);
      sample.shown = false;
    }
  };

  // --- dispersion ---
  tl.fromTo(
    look,
    { out: 0 },
    { out: 1, duration: d.out, ease: 'power2.in', immediateRender: false, onUpdate: apply },
    L.dispersion,
  );
  tl.call(() => ctx.sound('dissolve', { volume: 0.35 }), undefined, L.dispersion);

  // --- cartes : glissement en cascade, déjà lisibles (le tableau de bord sert tout de suite) ---
  const cards = variant.reduced ? [] : [...(ctx.root?.querySelectorAll('main .card') ?? [])];
  if (cards.length) {
    tl.fromTo(
      cards,
      { opacity: 0.35, y: 18 },
      {
        opacity: 1,
        y: 0,
        duration: d.cards,
        stagger: d.cardStagger,
        ease: 'power2.out',
        clearProps: 'opacity,transform',
      },
      L.cartes,
    );
  }

  // --- vol : plongée vers le centre, sortie à la station du tableau de bord ---
  if (!variant.reduced) {
    holdCamera(rig);
    state.held = true;
    const from = capturePose(rig);
    const to = stationPose(rig, 'dashboard');
    const ctrl = to.target.clone().lerp(from.position.clone().lerp(to.position, 0.5), 0.45);
    const fly = { k: 0 };
    const point = new Vector3();
    tl.fromTo(
      fly,
      { k: 0 },
      {
        k: 1,
        duration: d.fly,
        ease: 'power2.inOut',
        immediateRender: false,
        onUpdate: () => {
          rig.position.copy(bezierPoint(point, from.position, ctrl, to.position, fly.k));
          rig.target.lerpVectors(from.target, to.target, fly.k);
          rig.frameX = from.frameX + (to.frameX - from.frameX) * fly.k;
        },
      },
      L.vol,
    );
  }

  // --- porte : les vraies étoiles doivent être là avant l'apparition ---
  /** @type {ReturnType<typeof addGate> | null} */
  let gate = null;
  if (data.real) {
    // fx-lab : données « réelles » posées pendant que la galaxie est éteinte.
    tl.call(
      () => {
        galaxy.setData(data.real);
        sample.shown = false;
        state.real = true;
      },
      undefined,
      L.apparition - 0.01,
    );
  } else {
    gate = addGate(tl, L.apparition - 0.01, { isOpen: () => state.real });
    ctx.listen('galaxy', () => {
      state.real = true;
      if (look.in === 0) apply();
      gate?.open();
    });
    ctx.timeout(REAL_STARS_TIMEOUT_MS, () => {
      if (state.real) return;
      // galaxy_data.php n'a pas répondu : jamais d'exemple sur la page d'un utilisateur connecté.
      dropSample();
      state.real = true;
      gate?.open();
    });
  }

  // --- apparition ---
  tl.fromTo(
    look,
    { in: 0 },
    { in: 1, duration: d.in, ease: 'power2.out', immediateRender: false, onUpdate: apply },
    L.apparition,
  );
  tl.call(() => ctx.sound('recompose', { volume: 0.4 }), undefined, L.apparition);
  tl.to({}, { duration: 0.001 }, T.end);

  /** État final stable : galaxie entière, sans exemple, cartes rendues à leur style. */
  const settle = () => {
    if (!state.real) dropSample();
    look.in = 1;
    galaxy.opacity = 1;
    scale.setScalar(1);
    if (cards.length) gsap.set(cards, { clearProps: 'opacity,transform' });
  };
  ctx.controls.isWaiting = () => Boolean(gate?.waiting);
  ctx.controls.finishStable = settle;
  // Arrêt avant la fin (navigation, interruption pendant l'attente) : la caméra rejoint la station courante.
  ctx.controls.abandon = () => {
    settle();
    if (state.held) void rig.goTo(rig.station, { duration: 0.6 });
  };
  ctx.state = state;
  return tl;
}
