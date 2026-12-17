/**
 * M2 : le récit de la page d'accueil (palier 3). THE_PLAN §6 M2.
 *
 * Étiquettes (une par chapitre, data-chapter-name) : documents, passages, etoiles, sonde, reponse.
 * 1. documents : une feuille d'exemple entre dans le cadre, se remplit de texte et rejoint le prisme ;
 * 2. passages : le balayage parcourt la feuille (découpage ; les chiffres réels sont dans le HTML) ;
 * 3. etoiles : la feuille se dissout en une particule par passage, qui deviennent les étoiles d'une
 *    nouvelle constellation ; la caméra recule sur toute la galaxie ;
 * 4. sonde : une sonde apparaît, l'onde colore les étoiles selon leur distance, les K étoiles s'allument ;
 * 5. reponse : les fils vont aux K étoiles, refluent en capsule (le prompt) qui rejoint le prisme ; le
 *    prisme s'illumine.
 *
 * Données : jeu de démonstration local (lab/fixtures : galaxie de 20 documents, une question et ses
 * distances, un dépôt de 42 passages), annoncé « exemple » par [data-sample-notice]. Aucun appel serveur.
 * Les chiffres affichés (1 000, 150, K, seuil) sont ceux du HTML (configuration réelle) ; la 3D illustre.
 *
 * Timeline « scrubable » : uniquement des fromTo (immediateRender: false) sur les paramètres publics des
 * objets, posés une fois à la construction ; aucun rappel (tl.call) : le défilement peut aller et venir,
 * et fx-lab (t = défilement simulé) peut sauter à n'importe quel instant. Le pilotage par le défilement
 * (ScrollTrigger, Lenis, épingles, mouvement réduit) est dans sequences/story.js.
 */
import { Vector3 } from 'three';
import { gsap } from './gsap.js';
import {
  applyPose,
  arcControl,
  bezierPoint,
  dollyPose,
  probeRestPoint,
  questionPose,
  stationPose,
  topTargets,
} from './helpers.js';
import { sample } from './sample.js';
import { m02Timings, rankTop } from './timing.js';

export const meta = Object.freeze({
  id: 'm02',
  titre: 'Récit de l’accueil',
  palier: 3,
  labels: ['documents', 'passages', 'etoiles', 'sonde', 'reponse'],
  station: 'home',
  fixtures: ['retrieval', 'ingest'],
});

/**
 * Monte le point visé (et la caméra) d'une fraction de la distance : la scène descend dans l'image.
 * @param {{position: Vector3, target: Vector3}} pose
 * @param {number} amount
 */
function liftPose(pose, amount) {
  const dy = pose.position.distanceTo(pose.target) * amount;
  pose.position.y += dy;
  pose.target.y += dy;
}

/** Opacité des fils une fois la capsule partie (filigrane). */
const THREAD_REST = 0.35;

/**
 * Charge les données d'exemple si elles ne sont pas fournies (page d'accueil réelle).
 * @param {{data: any}} ctx
 */
export async function prepare(ctx) {
  const data = ctx.data;
  const [galaxy, retrieval, ingest] = await Promise.all([
    data.galaxy ?? import('../lab/fixtures/demo-galaxy.json').then((m) => m.default),
    data.retrieval ?? import('../lab/fixtures/demo-retrieval.json').then((m) => m.default),
    data.ingest ?? import('../lab/fixtures/demo-ingest.json').then((m) => m.default),
  ]);
  Object.assign(data, { galaxy, retrieval, ingest });
}

/**
 * @param {import('./director.js').SequenceContext} ctx data : {galaxy, retrieval, ingest}
 * @returns {gsap.core.Timeline}
 */
export function build(ctx) {
  const { world, variant, data } = ctx;
  const { galaxy, prism, cameraRig: rig } = world;
  const paper = world.paper;
  const probe = world.probe;
  const threads = world.threads;
  const capsule = world.capsule;
  const T = m02Timings();
  const L = T.labels;
  const tl = gsap.timeline({ paused: true });
  for (const [name, at] of Object.entries(L)) tl.addLabel(name, at);

  // --- Données d'exemple : galaxie, nouvelle constellation (cachée), question ---
  if (data.galaxy) {
    galaxy.setData(data.galaxy);
    sample.shown = true;
  }
  const ingest = data.ingest;
  const stars = galaxy.addStars(ingest.chunks, ingest.document, { hidden: true });
  const retrieval = data.retrieval;
  galaxy.setRetrieval(retrieval);
  galaxy.field = 0;
  galaxy.ignite = 0;
  galaxy.shockWidth = 1.8;
  galaxy.shockGlow = 0;
  galaxy.birth = 0;
  prism.setState('idle');
  prism.glow = 0;

  // --- Poses de la caméra ---
  const P0 = stationPose(rig, 'home');
  const P1 = dollyPose(P0, 0.3);
  const P1b = {
    ...dollyPose(P0, 0.34),
    position: dollyPose(P0, 0.34).position.add(new Vector3(1.4, 0.5, 0)),
  };
  const P3 = questionPose(P0, 1.45);
  const P4 = questionPose(P0, 1.3);
  P4.position.y += 2.2;
  const P5 = dollyPose(P4, 0.15);

  // --- Feuille : trajet vers le prisme, puis dissolution vers la nouvelle constellation ---
  const prismPoint = new Vector3();
  prism.object3d.getWorldPosition(prismPoint);
  prismPoint.y = 0;
  const S = new Vector3(-2.3, 1.3, 2.6).add(prismPoint);
  const E = new Vector3(-0.55, 0.2, 0.8).add(prismPoint);
  const sheetPoint = new Vector3();
  paper.reset();
  paper.setType(ingest.document.type ?? 'pdf');
  paper.placeAt(S);
  const plan = paper.prepareDissolve(stars.positions, { space: stars.space });
  paper.opacity = 0;
  paper.progress = 0;

  // --- Sonde, onde, fils, capsule ---
  const probePoint = probeRestPoint(P4, { mobile: variant.mobile });
  // Mobile : le texte épinglé occupe le haut de l'écran ; la caméra vise plus haut pour que la scène
  // s'affiche dans la moitié basse (même cadrage relatif, à toutes les distances).
  if (variant.mobile) for (const pose of [P1, P1b, P3, P4, P5]) liftPose(pose, 0.2);
  probe.reset();
  probe.showAt(probePoint);
  probe.opacity = 0;
  galaxy.setShockOrigin(probePoint);
  const extent = galaxy.shockExtent(probePoint);
  galaxy.shockRadius = 0;
  const { ranked } = rankTop(retrieval.top);
  const targets = topTargets(galaxy, ranked);
  const k = targets.length;
  threads.clear();
  threads.setStrands(
    probe.center,
    targets.map((t) => t.local),
    { space: galaxy.object3d, types: targets.map((t) => t.type) },
  );
  threads.opacity = 0;
  capsule.reset();
  const capsuleCtrl = arcControl(probePoint, prismPoint, 0.25);

  /** Ajoute un fromTo de 0 à 1 sur un mandataire, avec un rendu à chaque mise à jour. */
  const span = (from, to, render, ease = 'none') => {
    const proxy = { k: 0 };
    tl.fromTo(
      proxy,
      { k: 0 },
      { k: 1, duration: to - from, ease, immediateRender: false, onUpdate: () => render(proxy.k) },
      from,
    );
  };
  const camera = (from, to, A, B, ease = 'power1.inOut') =>
    span(from, to, (x) => applyPose(rig, A, B, x), ease);
  const clamp = gsap.utils.clamp(0, 1);

  // 1. documents
  const D = L.documents;
  camera(D, D + 1.8, P0, P1);
  span(
    D + 0.15,
    D + 1.85,
    (x) => {
      paper.placeAt(sheetPoint.lerpVectors(S, E, x));
      paper.opacity = clamp(x * 4);
      paper.progress = clamp((x - 0.1) / 0.7);
    },
    'power2.inOut',
  );
  span(D + 1.5, D + 2, (x) => {
    prism.glow = 0.3 * x;
  });

  // 2. passages
  const Pa = L.passages;
  camera(Pa, Pa + 1.8, P1, P1b);
  span(Pa + 0.1, Pa + 0.4, (x) => {
    paper.scan = x;
  });
  span(Pa + 0.4, Pa + 1.2, (x) => {
    prism.glow = 0.3 + 0.15 * x;
  });
  span(Pa + 1.6, Pa + 2, (x) => {
    paper.scan = 1 - x;
  });

  // 3. etoiles
  const Et = L.etoiles;
  camera(Et, Et + 1.6, P1b, P3);
  span(Et, Et + 0.6, (x) => {
    prism.glow = 0.45 * (1 - x);
  });
  span(Et + 0.1, Et + 1.8, (x) => {
    paper.dissolve = x;
    galaxy.birth = plan.particles > 0 ? paper.arrived : x;
  });

  // 4. sonde
  const So = L.sonde;
  camera(So, So + 0.8, P3, P4);
  span(So, So + 0.35, (x) => {
    probe.opacity = x;
  });
  span(
    So + 0.45,
    So + 1.45,
    (x) => {
      galaxy.shockRadius = x * extent;
      galaxy.shockGlow = x > 0 && x < 1 ? Math.sin(Math.PI * x) : 0;
      galaxy.field = clamp(x * 1.25);
    },
    'power1.out',
  );
  span(So + 1.45, So + 1.95, (x) => {
    galaxy.ignite = x * k;
  });

  // 5. reponse
  const R = L.reponse;
  camera(R, R + 1.6, P4, P5);
  span(R, R + 0.1, (x) => {
    threads.opacity = x;
  });
  span(R + 0.05, R + 0.85, (x) => {
    for (let i = 0; i < k; i++) threads.setProgress(i, clamp((x * (k + 2) - i) / 3));
  });
  span(R + 0.95, R + 1.35, (x) => {
    threads.retract = x;
    probe.opacity = 1 - 0.65 * x;
  });
  span(R + 1.1, R + 1.8, (x) => {
    if (x <= 0) {
      capsule.opacity = 0;
      return;
    }
    bezierPoint(capsule.position, probePoint, capsuleCtrl, prismPoint, x);
    capsule.opacity = x < 0.85 ? clamp(x * 6) : clamp((1 - x) / 0.15);
    capsule.scale = x < 0.85 ? 0.4 + 0.6 * clamp(x * 4) : 0.3 + 0.7 * clamp((1 - x) / 0.15);
    capsule.glow = 0.6 + (x > 0.85 ? 1.2 * clamp((x - 0.85) / 0.15) : 0);
  });
  span(R + 1.5, R + 1.9, (x) => {
    threads.opacity = 1 - (1 - THREAD_REST) * x;
  });
  span(R + 1.6, T.end, (x) => {
    prism.glow = 0.9 * x;
  });

  ctx.state = { k, particles: plan.particles, extent };
  return tl;
}
