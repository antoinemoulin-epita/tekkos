/**
 * M9 : panne et bascule (palier 4). THE_PLAN §6 M9.
 *
 * Étiquettes : fracture, alerte, recomposition, secours.
 * 1. fracture : le verre du prisme est remplacé par ses éclats (même position), qui s'écartent en
 *    tournant (1,1 s) ; la lueur rouge monte ; le brouillage (aberration chromatique, grain) arrive ;
 * 2. alerte : lueur rouge qui bat à 2,5 Hz (3 clignements par seconde au plus : le garde-fou du prisme
 *    le garantit quoi qu'il arrive) ; la séquence attend les premiers tokens du secours ;
 * 3. recomposition : au premier tekkos:token (ou à la réponse complète), les éclats se réassemblent
 *    (1,2 s), la lueur et le brouillage s'éteignent ;
 * 4. secours : prisme intact, état « réponse ».
 *
 * Déclencheur : tekkos:incident {from, to, reason} (événement SSE `incident`, CONTRACTS §5). Le bandeau
 * « Fournisseur principal indisponible, bascule vers le secours » puis la pastille « Secours : … » sont en
 * HTML (ui/incident.js) : la séquence ne porte aucune information qui n'y soit pas.
 *
 * Attentes : premier token, `answer-done`, `notfound` ou `error` (la panne visuelle ne survit jamais à la
 * question) ; au plus INCIDENT_TIMEOUT_MS (30 s) ; règle des 800 ms : un token arrivé pendant la fracture
 * accélère la timeline pour que la recomposition commence au plus 800 ms après lui.
 * Mouvement réduit : fissures sans envol, lueur fixe, brouillage léger et fixe, fondus de 0,2 s.
 * Caméra : si elle n'est pas déjà à la pose de la question (M5), elle y recule pendant la fracture (les
 * éclats écartés restent dans l'image) ; mobile : recul plus grand ; mouvement réduit : saut sans vol.
 * Immersion (cameraRig.immersion) : la caméra se rapproche pendant la fracture et l'alerte, puis revient
 * pendant la recomposition (aucune en mouvement réduit).
 */
import { gsap } from './gsap.js';
import {
  addGate,
  applyPose,
  cameraTween,
  capturePose,
  immerseTween,
  questionPose,
  stationPose,
} from './helpers.js';
import {
  ALERT_BLINK_HZ,
  catchUpScale,
  INCIDENT_TIMEOUT_MS,
  INFO_BUDGET,
  m09Timings,
  REDUCED_SHATTER,
} from './timing.js';

export const meta = Object.freeze({
  id: 'm09',
  titre: 'Panne et bascule',
  palier: 4,
  labels: ['fracture', 'alerte', 'recomposition', 'secours'],
  station: 'chat',
  fixtures: [],
});

/** Incident d'exemple de fx-lab (CONTRACTS C-05). */
export const SAMPLE_INCIDENT = Object.freeze({
  from: 'cohere',
  to: 'mistral',
  reason: 'fournisseur_indisponible',
});
/** Tenue minimale de l'alerte en direct (s) : la panne se voit, même si le secours répond tout de suite. */
const LIVE_HOLD = 0.4;
/** Brouillage au plus fort (aberration et grain) ; mouvement réduit : léger et fixe. */
const GLITCH = 0.7;
const GLITCH_REDUCED = 0.25;

/**
 * @param {import('./director.js').SequenceContext} ctx data : {incident, hold?}
 * @returns {gsap.core.Timeline}
 */
export function build(ctx) {
  const { world, variant, data } = ctx;
  const { prism } = world;
  const postfx = world.postfx;
  const live = data.hold === undefined;
  const T = m09Timings(variant, { hold: live ? LIVE_HOLD : data.hold });
  const L = T.labels;
  const d = T.durations;
  const tl = gsap.timeline({ paused: true });
  const previousBlink = prism.blinkRate;
  const state = { recovered: !live, reason: /** @type {string | null} */ (null) };
  const shatterTo = variant.reduced ? REDUCED_SHATTER : 1;
  // Pose de la question (comme M5 et M7) : les éclats écartés restent dans l'image.
  const rig = world.cameraRig;
  const wide = questionPose(stationPose(rig), variant.mobile ? 1.7 : 1.35);
  const startPose = capturePose(rig);
  const moveCamera = startPose.position.distanceToSquared(wide.position) > 1e-6;
  const glitchTo = variant.reduced ? GLITCH_REDUCED : GLITCH;

  // --- fracture ---
  tl.addLabel('fracture', L.fracture);
  tl.call(
    () => {
      prism.setState('alert');
      prism.blinkRate = variant.reduced ? 0 : ALERT_BLINK_HZ;
      if (moveCamera) rig.stop();
      if (moveCamera && variant.reduced) applyPose(rig, startPose, wide, 1);
      ctx.sound('shatter', { volume: variant.reduced ? 0.5 : 0.9 });
    },
    undefined,
    L.fracture,
  );
  tl.fromTo(
    prism,
    { shatter: 0 },
    { shatter: shatterTo, duration: d.shatter, ease: 'power3.out', immediateRender: false },
    L.fracture,
  );
  tl.fromTo(
    prism,
    { alertGlow: 0 },
    { alertGlow: 1, duration: d.alertIn, ease: 'power1.out', immediateRender: false },
    L.fracture,
  );
  if (moveCamera && !variant.reduced) {
    cameraTween(tl, rig, startPose, wide, { at: L.fracture, duration: d.shatter });
  }
  // Temps fort : immersion pendant la fracture (tenue pendant l'alerte), retour à la recomposition.
  immerseTween(tl, rig, true, { at: L.fracture, duration: d.shatter, reduced: variant.reduced });
  if (postfx) {
    tl.fromTo(
      postfx,
      { glitch: 0 },
      { glitch: glitchTo, duration: d.glitchIn, ease: 'power1.out', immediateRender: false },
      L.fracture,
    );
  }

  // --- alerte ---
  tl.addLabel('alerte', L.alerte);
  const gate = addGate(tl, L.recomposition, { isOpen: () => state.recovered });

  // --- recomposition ---
  tl.addLabel('recomposition', L.recomposition);
  tl.call(
    () => {
      tl.timeScale(1);
      ctx.sound('recompose', { volume: variant.reduced ? 0.5 : 0.8 });
    },
    undefined,
    L.recomposition,
  );
  tl.to(prism, { shatter: 0, duration: d.recompose, ease: 'power2.inOut' }, L.recomposition);
  immerseTween(tl, rig, false, { at: L.recomposition, duration: d.recompose, reduced: variant.reduced });
  tl.to(prism, { alertGlow: 0, duration: d.recompose, ease: 'power1.inOut' }, L.recomposition);
  if (postfx) tl.to(postfx, { glitch: 0, duration: d.recompose * 0.75, ease: 'power1.in' }, L.recomposition);

  // --- secours ---
  tl.addLabel('secours', L.secours);
  tl.call(
    () => {
      prism.resetFracture();
      prism.blinkRate = previousBlink;
      // Le secours a répondu : la réponse s'écrit (ou la question s'arrête là : état de repos).
      prism.setState(state.reason === 'answer' || !live ? 'answer' : 'idle');
      if (!variant.reduced && state.reason !== 'error') prism.pulse(0.4);
    },
    undefined,
    L.secours,
  );
  tl.to({}, { duration: 0.001 }, T.end);

  /**
   * Fin de la panne : le secours répond (token, réponse complète), ou la question se termine autrement.
   * @param {'answer' | 'notfound' | 'error' | 'timeout'} reason
   */
  const recover = (reason) => {
    if (state.recovered) return;
    state.recovered = true;
    state.reason = reason;
    const now = tl.time();
    // Règle des 800 ms : la recomposition commence au plus 800 ms après l'arrivée des tokens.
    if (!gate.waiting && now < L.recomposition) {
      tl.timeScale(catchUpScale(L.recomposition - now, INFO_BUDGET));
    }
    gate.open();
  };

  if (live) {
    ctx.listen('token', () => recover('answer'));
    ctx.listen('answer-done', () => recover('answer'));
    ctx.listen('notfound', () => recover('notfound'));
    ctx.listen('error', (detail) => {
      if (detail?.source === 'chat') recover('error');
    });
    ctx.timeout(INCIDENT_TIMEOUT_MS, () => recover('timeout'));
  }

  const stable = () => {
    prism.resetFracture();
    prism.blinkRate = previousBlink;
    if (postfx) postfx.setGlitch(0);
  };
  ctx.controls.recover = recover;
  ctx.controls.isWaiting = () => gate.waiting;
  ctx.controls.finishStable = stable;
  ctx.controls.abandon = stable;
  ctx.cleanup(() => {
    prism.blinkRate = previousBlink;
  });
  ctx.state = state;
  return tl;
}
