/**
 * M7 : l'introuvable mis en scène (palier 2). THE_PLAN §6 M7.
 *
 * Étiquettes : onde, echos, froid, extinction.
 * 1. onde : l'onde part de la sonde et colore la galaxie selon les distances réelles ; l'anneau du seuil
 *    apparaît autour de la sonde ; aucune étoile ne s'allume (rien n'est sous le seuil) ;
 * 2. echos : les échos des meilleurs passages tombent à leur distance réelle, tous hors de l'anneau ;
 * 3. froid : la sonde vire au bleu froid ; le prisme reste sans réponse ;
 * 4. extinction : la sonde s'éteint ; l'anneau et ses échos restent visibles jusqu'à la question suivante.
 *
 * Déclencheurs (régisseur) : `retrieval` dont la meilleure distance dépasse le seuil (la sonde de M5
 * continue, sans saut), ou `notfound` reçu seul. Le message, la meilleure distance, le seuil et les actions
 * « Reformuler » et « Voir le passage le plus proche » sont en HTML (ui/chat.js) : la séquence n'ajoute
 * aucune information, elle la montre.
 *
 * Immersion (cameraRig.immersion) : la caméra se rapproche pendant l'onde et les échos, puis revient à
 * l'extinction (aucune en mouvement réduit).
 *
 * Critères d'acceptation (THE_PLAN §6 M7) : aucune réponse inventée (le prisme ne passe jamais à
 * « answer ») ; meilleure distance et seuil affichés (HTML, et échos hors de l'anneau) ; crédits : HTML.
 */
import { EASES, gsap } from './gsap.js';
import {
  applyPose,
  cameraTween,
  capturePose,
  immerseTween,
  probeRestPoint,
  questionPose,
  stationPose,
} from './helpers.js';
import { m07Timings } from './timing.js';

export const meta = Object.freeze({
  id: 'm07',
  titre: 'Introuvable',
  palier: 2,
  labels: ['onde', 'echos', 'froid', 'extinction'],
  station: 'chat',
  fixtures: ['notfound'],
});

/** Opacité de l'anneau une fois la séquence finie (il reste lisible jusqu'à la question suivante). */
const RING_REST = 0.75;

/**
 * @param {import('./director.js').SequenceContext} ctx data : {retrieval, notfound?, continued?}
 * @returns {gsap.core.Timeline}
 */
export function build(ctx) {
  const { world, variant, data } = ctx;
  const { galaxy, prism, cameraRig: rig } = world;
  const probe = world.probe;
  const ring = world.thresholdRing;
  const T = m07Timings(variant);
  const L = T.labels;
  const d = T.durations;
  const tl = gsap.timeline({ paused: true });

  const retrieval = data.retrieval ?? {};
  const notfound = data.notfound ?? {};
  const threshold = Number(notfound.threshold ?? retrieval.threshold);
  const top = Array.isArray(notfound.top) && notfound.top.length ? notfound.top : (retrieval.top ?? []);
  const distances = top.map((t) => Number(t.distance)).filter(Number.isFinite);

  // Rien de M5 ne reste : ni fils, ni étiquettes, ni capsule.
  const created = world.lazyObjects();
  if ('threads' in created) world.threads.clear();
  if ('labels' in created) world.labels.clear();
  if ('capsule' in created) world.capsule.reset();
  ring.reset();

  const home = stationPose(rig);
  const wide = questionPose(home, variant.mobile ? 1.7 : 1.35);
  const startPose = capturePose(rig);
  const moveCamera = startPose.position.distanceToSquared(wide.position) > 1e-6;
  const rest = probeRestPoint(home, { mobile: variant.mobile });
  const continued = Boolean(data.continued) && probe.active;
  const state = { extent: 20 };

  // --- onde ---
  tl.addLabel('onde', L.onde);
  tl.call(
    () => {
      probe.setWaiting(false);
      if (moveCamera) rig.stop();
      if (moveCamera && variant.reduced) applyPose(rig, startPose, wide, 1);
      if (!continued) {
        probe.showAt(rest);
        probe.opacity = 0;
      }
      probe.coldness = 0;
      galaxy.setRetrieval({ ...retrieval, threshold, top, field: retrieval.field ?? null });
      // Le top n'est pas allumé : aucun passage n'est sous le seuil.
      galaxy.ignite = 0;
      galaxy.setShockOrigin(probe.center);
      state.extent = galaxy.shockExtent(probe.center);
      galaxy.field = 1;
      galaxy.shockWidth = 1.6;
      galaxy.shockRadius = variant.reduced ? state.extent : 0;
      galaxy.shockGlow = 0;
      ring.follow(probe.center);
      ring.setThreshold(threshold);
      ring.setEchoes(distances);
      ring.opacity = 0;
      ring.echoProgress = 0;
      ctx.report('hits', { hits: [], lit: [] });
      if (!variant.reduced) ctx.sound('shock', { volume: 0.6, rate: 0.85 });
    },
    undefined,
    L.onde,
  );
  if (!continued) {
    tl.fromTo(
      probe,
      { opacity: 0 },
      { opacity: 1, duration: variant.reduced ? 0.2 : 0.3, immediateRender: false },
      L.onde,
    );
  }
  // Sonde formée même si M5 a été interrompue pendant la condensation.
  tl.to(probe, { condense: 1, duration: variant.reduced ? 0 : 0.3, ease: 'power1.out' }, L.onde);
  if (!variant.reduced) {
    tl.fromTo(
      galaxy,
      { shockRadius: 0 },
      { shockRadius: () => state.extent, duration: d.shock, ease: 'power1.out', immediateRender: false },
      L.onde,
    );
    tl.fromTo(
      galaxy,
      { shockGlow: 0.8 },
      { shockGlow: 0, duration: d.shock, ease: 'power2.in', immediateRender: false },
      L.onde,
    );
  } else {
    tl.fromTo(
      galaxy,
      { field: 0 },
      { field: 1, duration: d.shock, ease: 'none', immediateRender: false },
      L.onde,
    );
  }
  if (moveCamera && !variant.reduced) cameraTween(tl, rig, startPose, wide, { at: L.onde, duration: 1.1 });
  // Temps fort : immersion pendant l'onde et les échos, retour à l'extinction.
  immerseTween(tl, rig, true, { at: L.onde, duration: d.shock, reduced: variant.reduced });
  immerseTween(tl, rig, false, { at: L.extinction, duration: d.fade, reduced: variant.reduced });
  tl.fromTo(
    ring,
    { opacity: 0 },
    { opacity: 1, duration: d.ring, ease: 'power1.out', immediateRender: false },
    L.onde,
  );

  // --- echos ---
  tl.addLabel('echos', L.echos);
  if (variant.reduced) {
    tl.set(ring, { echoProgress: 1 }, L.echos);
  } else {
    tl.fromTo(
      ring,
      { echoProgress: 0 },
      { echoProgress: 1, duration: d.fall, ease: 'power2.in', immediateRender: false },
      L.echos,
    );
    // L'anneau du seuil s'éclaire une fois, quand les échos le franchissent sans s'y arrêter.
    tl.fromTo(
      ring,
      { ringGlow: 0 },
      { ringGlow: 1, duration: 0.25, ease: 'power2.out', immediateRender: false, yoyo: true, repeat: 1 },
      L.echos + d.fall * 0.7,
    );
  }

  // --- froid ---
  tl.addLabel('froid', L.froid);
  tl.call(() => prism.setState('idle'), undefined, L.froid);
  tl.to(prism, { glow: 0, duration: d.cold, ease: 'power1.out' }, L.froid);
  tl.fromTo(
    probe,
    { coldness: 0 },
    { coldness: 1, duration: d.cold, ease: EASES.prismOut, immediateRender: false },
    L.froid,
  );

  // --- extinction ---
  tl.addLabel('extinction', L.extinction);
  tl.to(probe, { opacity: 0, duration: d.fade, ease: 'power1.in' }, L.extinction);
  tl.to(ring, { opacity: RING_REST, duration: d.fade, ease: 'none' }, L.extinction);
  tl.to({}, { duration: 0.001 }, T.end);
  return tl;
}
