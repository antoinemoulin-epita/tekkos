/**
 * Séquences dans fx-lab (THE_PLAN §4.5) : /fx-lab.php?play=m01…m10&seed=1&quality=haute&data=demo&t=2.4&freeze=1
 * (m01 : couche de l'ouverture, chargement simulé par le temps ; m02 : t simule le défilement de l'accueil,
 * 2 s par chapitre ; m03 : « vraies » étoiles = six documents des fixtures ; m08 : phrase d'exemple, sans
 * voix réelle, battements à cadence estimée ; m09 : incident simulé puis tokens du secours, avec le bandeau
 * HTML ; m10 : finale à la station de la carte, data=demo20k pour 20 000 étoiles).
 *
 * Deux modes :
 * - déterministe (freeze, t > 0, ou saut à une étiquette) : toutes les données des fixtures sont données à
 *   la construction ; la timeline est placée à l'instant voulu (seek, rappels compris) et le monde est figé
 *   au même instant (même rotation de la galaxie) : une capture par étiquette, reproductible ;
 * - joué (par défaut) : la séquence est construite comme en vrai, sans les données du serveur, et les
 *   événements sont simulés sur le bus avec un rythme réaliste (progression de l'envoi, retrieval après
 *   0,9 s, morceaux de réponse toutes les 50 ms, fermeture du panneau). C'est le chemin du régisseur.
 */
import { loadFixtures } from '../lab/presets.js';
import { emit } from '../bridge/events.js';
import { createRun } from './director.js';
import { gsap } from './gsap.js';
import { questionPose, retireObjects, stationPose } from './helpers.js';
import { mountIncident } from '../ui/incident.js';
import { SAMPLE_SPEECH } from './m08-voix.js';
import { SAMPLE_INCIDENT } from './m09-panne.js';
import { sample } from './sample.js';
import { SEQUENCES } from './index.js';
import { chooseVariant, MOBILE_MAX_WIDTH } from './timing.js';

/** @type {{run: ReturnType<typeof createRun>, unmount?: () => void} | null} */
let active = null;
/** Données de galaxie de référence (rétablies avant chaque séquence : M4 y ajoute des étoiles). */
let base = null;

/** @param {object | null} data */
export function setLabBase(data) {
  base = data;
}

/** Arrête la séquence du banc d'essai (démontage de fx-lab). */
export function stopLabSequence() {
  active?.run.stop({ reset: 'hard' });
  active?.unmount?.();
  active = null;
}

/**
 * Étiquettes d'une séquence avec leurs instants (construction à blanc, déterministe).
 * @param {import('../world/World.js').World} world
 * @param {string} id
 */
export async function labelsOf(world, id) {
  const sequence = SEQUENCES[id];
  if (!sequence) return null;
  const fixtures = await loadFixtures(/** @type {any} */ (sequence.meta.fixtures));
  const { run, tl } = await build(world, id, fixtures, { deterministic: true, root: null, at: 0 });
  const labels = { ...tl.labels, end: tl.duration() };
  run.stop({ reset: 'hard' });
  if (base) world.galaxy.setData(base);
  return labels;
}

/**
 * Joue (ou fige) une séquence avec les fixtures.
 * @param {import('../world/World.js').World} world
 * @param {string} id
 * @param {{t?: number, freeze?: boolean, label?: string | null, root?: HTMLElement | null}} [options]
 * @returns {Promise<{tl: gsap.core.Timeline, time: number, run: ReturnType<typeof createRun>}>}
 */
export async function runLabSequence(world, id, { t = 0, freeze = false, label = null, root = null } = {}) {
  const sequence = SEQUENCES[id];
  if (!sequence) throw new Error(`Séquence inconnue : ${id}`);
  stopLabSequence();
  retireObjects(world, { soft: false });
  if (base) world.galaxy.setData(base);
  const deterministic = freeze || t > 0 || label !== null;

  const fixtures = await loadFixtures(/** @type {any} */ (sequence.meta.fixtures));
  // Instant de départ : connu avant la construction pour un saut à une t donnée ; pour une étiquette, on
  // construit d'abord à blanc pour lire son instant.
  let time = t;
  if (label !== null) {
    const probe = await build(world, id, fixtures, { deterministic: true, root, at: 0 });
    time = probe.tl.labels[label] ?? 0;
    probe.run.stop({ reset: 'hard' });
    if (base) world.galaxy.setData(base);
  }
  const { run, tl } = await build(world, id, fixtures, { deterministic, root, at: time });
  active = { run, unmount: id === 'm09' ? mountLabIncident(root) : undefined };
  if (deterministic) {
    tl.seek(time, false);
    // Glyphes des étiquettes prêts avant l'image figée (whenReady se résout aussi pour un texte inchangé).
    if (id === 'm05' && time >= (tl.labels.shock ?? Infinity)) await world.labels.whenReady();
    // M9 : le bandeau HTML montre l'état de cet instant (bascule, puis pastille du secours).
    if (id === 'm09') {
      emit('incident', SAMPLE_INCIDENT);
      if (time >= (tl.labels.recomposition ?? Infinity)) emit('token', { t: '' });
    }
    if (freeze) world.freezeAt(time);
    else {
      world.resume();
      run.ctx.started = true;
      tl.play();
    }
  } else {
    world.resume();
    run.ctx.started = true;
    tl.play();
    simulate(run, id, fixtures);
  }
  return { tl, time, run };
}

/**
 * @param {import('../world/World.js').World} world
 * @param {string} id
 * @param {any} fixtures
 * @param {{deterministic: boolean, root: HTMLElement | null, at: number}} options
 */
async function build(world, id, fixtures, { deterministic, root, at }) {
  const sequence = SEQUENCES[id];
  // Le monde est posé à l'instant de départ (rotation de la galaxie) avant que la séquence lise les positions.
  world.loop.setTime(at);
  world.cameraRig.goTo(sequence.meta.station, { immediate: true });
  setupBefore(world, id, fixtures);
  world.renderFrame(0);
  const variant = chooseVariant({
    reduced: world.reducedMotion,
    width: window.innerWidth,
    quality: world.quality,
  });
  // deterministic : la timeline est l'horloge des images en particules (sequences/matter.js).
  const data = { ...(await labData(id, fixtures, { deterministic })), deterministic };
  const run = createRun({ id, world, data, variant, lab: true, root, silent: () => deterministic });
  const { timeline: tl } = await run.build();
  if (!tl) throw new Error(`Séquence ${id} non construite`);
  return { run, tl };
}

/**
 * État du monde avant la séquence (M6 : la question vient d'être posée, son top est allumé).
 * @param {import('../world/World.js').World} world
 * @param {string} id
 * @param {any} fixtures
 */
function setupBefore(world, id, fixtures) {
  // M3 a pu laisser la galaxie dispersée : état de repos avant toute séquence.
  world.galaxy.opacity = 1;
  world.galaxy.object3d.scale.setScalar(1);
  // M3 : la galaxie de démonstration joue les étoiles d'exemple de l'accueil.
  sample.shown = id === 'm03';
  // M8 : la voix suit une réponse ; la caméra est à la pose de la question laissée par M5.
  if (id === 'm08') {
    const wide = questionPose(
      stationPose(world.cameraRig),
      window.innerWidth <= MOBILE_MAX_WIDTH ? 1.7 : 1.35,
    );
    world.cameraRig.pose(wide.position, wide.target, { immediate: true, frameX: wide.frameX });
  }
  if (id !== 'm06' || !fixtures.retrieval) return;
  const { galaxy } = world;
  galaxy.setRetrieval(fixtures.retrieval);
  galaxy.field = 1;
  galaxy.ignite = fixtures.retrieval.top.length;
}

/**
 * Données de la séquence. Mode joué : seulement ce que l'interface donne au déclenchement.
 * @param {string} id
 * @param {any} fixtures
 * @param {{deterministic: boolean}} options
 */
async function labData(id, fixtures, { deterministic }) {
  switch (id) {
    case 'm01':
      return {};
    case 'm02':
      return { galaxy: base ?? undefined, retrieval: fixtures.retrieval, ingest: fixtures.ingest };
    case 'm03':
      return { real: realSubset(base) };
    case 'm04': {
      // Le fichier d'exemple, comme un File choisi au dépôt : sa vraie première page devient la matière.
      const { ingest } = fixtures;
      const type = ingest.document.type;
      const file = await demoFile(type);
      const start = { type, file, title: ingest.document.title };
      return deterministic ? { ...start, ingest } : start;
    }
    case 'm05': {
      const { retrieval } = fixtures;
      return deterministic ? { question: retrieval.question, retrieval } : { question: retrieval.question };
    }
    case 'm06': {
      const entry = fixtures.retrieval.top[0];
      const { default: url } = await import('../lab/fixtures/demo-source.pdf?url');
      // Même origine (build servi par Apache) : URL directe ; sinon (serveur Vite en dev) : octets.
      const file =
        new URL(url, location.href).origin === location.origin
          ? { fileUrl: url }
          : { data: await (await fetch(url)).arrayBuffer() };
      return { chunkId: entry.chunk_id, entry, file, hold: deterministic ? 1.5 : undefined };
    }
    case 'm07':
      return { retrieval: fixtures.notfound.retrieval, notfound: fixtures.notfound.notfound };
    case 'm08':
      return { text: SAMPLE_SPEECH, rate: 1 };
    case 'm09':
      return deterministic ? { incident: SAMPLE_INCIDENT, hold: 1.5 } : { incident: SAMPLE_INCIDENT };
    case 'm10':
      return {};
    default:
      return {};
  }
}

/** Fichiers d'exemple par type (inventés, servis par notre domaine avec le build). */
const DEMO_FILES = Object.freeze({
  pdf: {
    load: () => import('../lab/fixtures/demo-page.pdf?url'),
    name: 'guide-planning.pdf',
    mime: 'application/pdf',
  },
  txt: {
    load: () => import('../lab/fixtures/demo-note.txt?url'),
    name: 'notes-comite.txt',
    mime: 'text/plain',
  },
  docx: {
    load: () => import('../lab/fixtures/demo-procedure.docx?url'),
    name: 'procedure-retour.docx',
    mime: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  },
});

/**
 * Fichier d'exemple d'un type, comme un File choisi au dépôt.
 * @param {string} type
 */
async function demoFile(type) {
  const fixture = DEMO_FILES[/** @type {keyof typeof DEMO_FILES} */ (type)] ?? DEMO_FILES.pdf;
  const { default: url } = await fixture.load();
  const bytes = await (await fetch(url)).arrayBuffer();
  return new File([bytes], fixture.name, { type: fixture.mime });
}

/**
 * M3 dans fx-lab : « vraies » étoiles d'un utilisateur, ici les six premiers documents des fixtures.
 * @param {any} data
 */
function realSubset(data) {
  if (!data) return { version: 1, layout: 'constellations', documents: [], stars: [] };
  const documents = data.documents.slice(0, 6);
  const ids = new Set(documents.map((d) => d.id));
  return { ...data, documents, stars: data.stars.filter((s) => ids.has(s.document_id)) };
}

/** Réponse d'exemple (inventée, liée aux fixtures) découpée en morceaux comme un flux réel. */
const DEMO_ANSWER =
  "D'après le contrat de maintenance, le technicien intervient dans un délai de quatre heures ouvrées " +
  "après l'appel au support [1]. Si la panne ne peut pas être réparée sur place, une imprimante de prêt " +
  'est installée sous deux jours ouvrés [2].';

/**
 * Événements simulés du serveur et de l'interface (mode joué).
 * @param {ReturnType<typeof createRun>} run
 * @param {string} id
 * @param {any} fixtures
 */
function simulate(run, id, fixtures) {
  const at = (seconds, fn) => run.ctx.track(gsap.delayedCall(seconds, fn));
  if (id === 'm04') {
    const total = 1_800_000;
    for (let i = 1; i <= 12; i++) {
      at(0.35 + i * 0.1, () => emit('upload-progress', { loaded: Math.round((total * i) / 12), total }));
    }
    at(2.6, () => emit('ingested', fixtures.ingest));
  } else if (id === 'm05') {
    const { retrieval } = fixtures;
    at(0.9, () => emit('retrieval', retrieval));
    const chunks = DEMO_ANSWER.match(/.{1,6}/gs) ?? [];
    const start = 2.4;
    chunks.forEach((t, i) => at(start + i * 0.05, () => emit('token', { t })));
    at(start + chunks.length * 0.05 + 0.2, () =>
      emit('answer-done', { status: 'answered', answer: DEMO_ANSWER, sources: retrieval.top.slice(0, 5) }),
    );
  } else if (id === 'm06') {
    at(3.4, () => run.ctx.controls.close?.());
  } else if (id === 'm09') {
    // Le fournisseur principal a échoué ; le secours répond 2,6 s plus tard.
    at(0, () => emit('incident', SAMPLE_INCIDENT));
    const chunks = DEMO_ANSWER.match(/.{1,6}/gs) ?? [];
    chunks.forEach((t, i) => at(2.6 + i * 0.05, () => emit('token', { t })));
  }
}

/**
 * M9 dans fx-lab : zone de réponse d'exemple avec le bandeau de bascule (ui/incident.js).
 * @param {HTMLElement | null} root
 * @returns {(() => void) | undefined}
 */
function mountLabIncident(root) {
  if (!root) return undefined;
  const zone = document.createElement('section');
  zone.setAttribute('data-chat-result', '');
  zone.setAttribute('aria-label', 'Réponse (exemple)');
  zone.className = 'lab-incident fixed bottom-4 left-4 z-10 grid max-w-md gap-2';
  root.append(zone);
  const unmount = mountIncident(zone);
  return () => {
    unmount();
    zone.remove();
  };
}
