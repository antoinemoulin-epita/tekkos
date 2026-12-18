/**
 * Aides des séquences : caméra, courbes, portes d'attente, cibles du top, remise à zéro des objets.
 * Tout passe par les API publiques des objets du monde (aucun uniform touché ici).
 */
import { Vector3 } from 'three';
import { STATIONS } from '../world/camera-rig.js';
import { gsap } from './gsap.js';

/**
 * @typedef {import('../world/World.js').World} World
 * @typedef {{position: Vector3, target: Vector3, frameX: number}} CameraPose
 */

// --- Caméra ---

/**
 * Pose courante de la caméra (copie).
 * @param {World['cameraRig']} rig
 * @returns {CameraPose}
 */
export function capturePose(rig) {
  return { position: rig.position.clone(), target: rig.target.clone(), frameX: rig.frameX };
}

/**
 * Pose d'une station (camera-rig.js) ; station inconnue : pose courante. Les stations n'ont pas de
 * décalage propre (frameX 0) : le cadrage de la page vient de cameraRig.setStage.
 * @param {World['cameraRig']} rig
 * @param {string} [name]
 * @returns {CameraPose}
 */
export function stationPose(rig, name = rig.station) {
  const station = STATIONS[name];
  if (!station) return capturePose(rig);
  return {
    position: new Vector3().fromArray(station.position),
    target: new Vector3().fromArray(station.target),
    frameX: 0,
  };
}

/**
 * Pose rapprochée de `amount` (0 à 1) vers la cible, même direction de vue.
 * @param {CameraPose} pose
 * @param {number} amount
 * @returns {CameraPose}
 */
export function dollyPose(pose, amount) {
  return {
    position: pose.position.clone().lerp(pose.target, amount),
    target: pose.target.clone(),
    frameX: pose.frameX,
  };
}

/**
 * Pose qui regarde un point à `distance`, dans la direction de vue de `pose` (comme cameraRig.focusOn).
 * @param {CameraPose} pose
 * @param {Vector3} point
 * @param {number} distance
 * @param {number} [frameX]
 * @returns {CameraPose}
 */
export function focusPose(pose, point, distance, frameX = 0) {
  const dir = pose.position.clone().sub(pose.target);
  if (dir.lengthSq() < 1e-8) dir.set(0, 0, 1);
  dir.normalize();
  return { position: point.clone().addScaledVector(dir, distance), target: point.clone(), frameX };
}

/**
 * Pose la caméra entre deux poses (k de 0 à 1).
 * @param {World['cameraRig']} rig
 * @param {CameraPose} from
 * @param {CameraPose} to
 * @param {number} k
 */
export function applyPose(rig, from, to, k) {
  rig.position.lerpVectors(from.position, to.position, k);
  rig.target.lerpVectors(from.target, to.target, k);
  rig.frameX = from.frameX + (to.frameX - from.frameX) * k;
}

/**
 * Ajoute à la timeline un trajet de caméra entre deux poses connues à la construction.
 * @param {gsap.core.Timeline} tl
 * @param {World['cameraRig']} rig
 * @param {CameraPose} from
 * @param {CameraPose} to
 * @param {{at: number | string, duration: number, ease?: string}} options
 */
export function cameraTween(tl, rig, from, to, { at, duration, ease = 'prism.out' }) {
  const proxy = { k: 0 };
  tl.fromTo(
    proxy,
    { k: 0 },
    {
      k: 1,
      duration,
      ease,
      immediateRender: false,
      onUpdate: () => applyPose(rig, from, to, proxy.k),
    },
    at,
  );
}

/**
 * Immersion d'un temps fort dans une timeline (CameraRig.immersion, 0 à 1) : la caméra se rapproche
 * (`on`), puis revient. Animée par la timeline, pour que les sauts aux étiquettes (fx-lab) soient exacts ;
 * elle ne retarde aucune information (rien n'attend sa fin). Mouvement réduit : rien (pas de mouvement de
 * caméra).
 * @param {gsap.core.Timeline} tl
 * @param {World['cameraRig']} rig
 * @param {boolean} on
 * @param {{at: number | string, duration: number, reduced?: boolean}} options
 */
export function immerseTween(tl, rig, on, { at, duration, reduced = false }) {
  if (reduced) return;
  tl.to(rig, { immersion: on ? 1 : 0, duration, ease: on ? 'prism.out' : 'power2.inOut' }, at);
}

/**
 * Décalage supplémentaire (frameX) qui ramène le point visé au centre de l'écran, quel que soit le cadrage
 * de la page (M6 : la page de la source se place par rapport à l'écran et au panneau HTML, pas à la zone).
 * @param {World['cameraRig']} rig
 */
export function screenCenterFrameX(rig) {
  return -(rig.stageTarget?.x ?? 0);
}

// --- Courbes ---

/**
 * Point de contrôle d'un arc (Bézier quadratique) au-dessus du milieu du segment.
 * @param {Vector3} from
 * @param {Vector3} to
 * @param {number} arc hauteur relative
 * @param {Vector3} [out]
 */
export function arcControl(from, to, arc, out = new Vector3()) {
  const distance = from.distanceTo(to);
  out.copy(from).lerp(to, 0.5);
  out.y += distance * arc;
  return out;
}

/**
 * Point d'une Bézier quadratique (sans allocation).
 * @param {Vector3} out
 * @param {Vector3} from
 * @param {Vector3} ctrl
 * @param {Vector3} to
 * @param {number} k
 */
export function bezierPoint(out, from, ctrl, to, k) {
  const u = 1 - k;
  out.set(
    u * u * from.x + 2 * u * k * ctrl.x + k * k * to.x,
    u * u * from.y + 2 * u * k * ctrl.y + k * k * to.y,
    u * u * from.z + 2 * u * k * ctrl.z + k * k * to.z,
  );
  return out;
}

/**
 * Pose de la question (M5, M7) : la station reculée, pour que la sonde, le prisme et les étoiles du top
 * tiennent dans l'image (à la station du chat, la caméra est dans la coquille de la galaxie).
 * @param {CameraPose} pose pose de la station
 * @param {number} [factor] recul (distance multipliée)
 * @returns {CameraPose}
 */
export function questionPose(pose, factor = 1.9) {
  return {
    position: pose.target.clone().lerp(pose.position, factor),
    target: pose.target.clone(),
    frameX: pose.frameX,
  };
}

const _up = new Vector3(0, 1, 0);

/**
 * Point de repos de la sonde : devant le prisme, décalé à gauche et un peu en hauteur dans l'image, pour
 * que la sonde ne se cache pas dans le verre et que la capsule ait un trajet visible jusqu'au prisme.
 * @param {CameraPose} pose pose de la station
 * @param {{mobile?: boolean}} [options]
 */
export function probeRestPoint(pose, { mobile = false } = {}) {
  const view = pose.position.clone().sub(pose.target).normalize();
  const right = new Vector3().crossVectors(_up, view).normalize();
  // Écran étroit : la sonde au-dessus du prisme plutôt qu'à côté (elle sortirait du cadre).
  return pose.target
    .clone()
    .lerp(pose.position, 0.4)
    .addScaledVector(right, mobile ? -0.7 : -2.1)
    .addScaledVector(_up, mobile ? 1.6 : 0.7);
}

/**
 * Projette un point du monde en pixels CSS de la fenêtre.
 * @param {import('three').Camera} camera
 * @param {{left: number, top: number, width: number, height: number}} viewport
 * @param {Vector3} point
 */
export function worldToScreen(camera, viewport, point) {
  const v = point.clone().project(camera);
  return {
    x: viewport.left + ((v.x + 1) / 2) * viewport.width,
    y: viewport.top + ((1 - v.y) / 2) * viewport.height,
  };
}

// --- Données ---

/**
 * Étoiles du top présentes dans la galaxie, dans le repère de la galaxie, dans l'ordre des rangs.
 * @param {World['galaxy']} galaxy
 * @param {Array<{n: number, chunk_id: number, distance: number, type?: string, mime_type?: string}>} ranked
 * @returns {Array<{n: number, chunkId: number, distance: number, type: string, local: Vector3}>}
 */
export function topTargets(galaxy, ranked) {
  const items = [];
  for (const t of ranked) {
    const local = galaxy.getStarLocalPosition(t.chunk_id);
    if (!local) continue;
    items.push({ n: t.n, chunkId: t.chunk_id, distance: Number(t.distance), type: typeOf(t), local });
  }
  return items;
}

/**
 * Type d'un passage (pdf, docx, txt), depuis `type` ou `mime_type`.
 * @param {{type?: string, mime_type?: string}} item
 */
export function typeOf(item) {
  if (item?.type === 'pdf' || item?.type === 'docx' || item?.type === 'txt') return item.type;
  const mime = String(item?.mime_type ?? '');
  if (mime.includes('pdf')) return 'pdf';
  if (mime.includes('wordprocessingml')) return 'docx';
  return 'txt';
}

/**
 * Vrai si l'événement retrieval annonce un « introuvable » (meilleure distance au-delà du seuil).
 * @param {any} retrieval
 */
export function isNotFound(retrieval) {
  const best = Number(retrieval?.best_distance);
  const threshold = Number(retrieval?.threshold);
  return Number.isFinite(best) && Number.isFinite(threshold) && best > threshold;
}

// --- Attentes ---

/**
 * Porte d'attente dans une timeline : au passage de `at`, si `isOpen()` est faux, la timeline se met en
 * pause (onWait) ; `open()` la relance. Dans fx-lab, les données sont là dès la construction : la porte
 * ne s'arrête jamais et les sauts aux étiquettes restent exacts.
 * @param {gsap.core.Timeline} tl
 * @param {number | string} at
 * @param {{isOpen: () => boolean, onWait?: () => void}} options
 */
export function addGate(tl, at, { isOpen, onWait }) {
  const gate = { waiting: false };
  tl.call(
    () => {
      if (isOpen()) return;
      gate.waiting = true;
      tl.pause();
      onWait?.();
    },
    undefined,
    at,
  );
  return {
    get waiting() {
      return gate.waiting;
    },
    /** Relance la timeline si elle attend à cette porte. */
    open() {
      if (!gate.waiting) return;
      gate.waiting = false;
      tl.play();
    },
  };
}

/**
 * Attend qu'une condition devienne vraie (vérifiée à chaque image du ticker de GSAP : une seule boucle).
 * @param {() => boolean} condition
 * @param {{timeout?: number, signal?: AbortSignal}} [options]
 * @returns {Promise<boolean>} vrai si la condition est remplie, faux à l'expiration ou à l'annulation
 */
export function whenTrue(condition, { timeout = 8000, signal } = {}) {
  return new Promise((resolve) => {
    if (condition()) return resolve(true);
    const start = performance.now();
    const tick = () => {
      if (signal?.aborted) return done(false);
      if (condition()) return done(true);
      if (performance.now() - start > timeout) done(false);
    };
    const done = (value) => {
      gsap.ticker.remove(tick);
      resolve(value);
    };
    gsap.ticker.add(tick);
  });
}

// --- Remise à zéro ---

/**
 * Ramène les objets des séquences à un état stable (aucune animation fantôme) :
 * - soft : fondus courts portés par les objets eux-mêmes (aucune timeline GSAP ne survit) ;
 * - sinon : remise à zéro immédiate.
 * La galaxie perd sa coloration de question et quitte la finale ; le prisme revient au repos, intact ;
 * le mode carte est quitté (sauf keep: ['map'], page carte).
 * @param {World} world
 * @param {{soft?: boolean, keep?: string[]}} [options] keep : objets laissés tels quels (et 'map')
 */
export function retireObjects(world, { soft = true, keep = [] } = {}) {
  const created = world.lazyObjects();
  const has = (name) => name in created && !keep.includes(name);
  if (has('probe')) soft ? world.probe.fadeOut(0.25) : world.probe.reset();
  if (has('threads')) soft ? world.threads.fadeOut(0.25) : world.threads.clear();
  if (has('labels')) soft ? world.labels.fadeOut(0.2) : world.labels.clear();
  if (has('capsule')) world.capsule.reset();
  if (has('paper')) soft ? world.paper.hide(0.25) : world.paper.reset();
  if (has('thresholdRing')) soft ? world.thresholdRing.fadeOut(0.25) : world.thresholdRing.reset();
  if (has('pdfPage')) soft ? world.pdfPage.close() : world.pdfPage.reset();
  // Images en particules (pages, lettres) : fondu court puis retrait ; la séquence suivante qui les
  // reprend arrête ce fondu (gsap.killTweensOf) avant de poser sa source.
  for (const name of ['particlePage', 'particleText']) {
    if (!has(name)) continue;
    const image = world[name];
    gsap.killTweensOf(image);
    if (soft && image.active) {
      gsap.to(image, { opacity: 0, duration: 0.25, ease: 'power1.in', onComplete: () => image.reset() });
    } else image.reset();
  }
  if (!keep.includes('galaxy')) {
    world.galaxy.clearHits();
    world.galaxy.birth = 1;
  }
  if (!keep.includes('galaxy')) {
    // Finale (M10) : chaque point revient à sa place, les cibles du logo sont oubliées.
    if (world.galaxy.morph > 0 || world.galaxy.morphAssigned > 0) {
      world.galaxy.setMorphTargets(null);
      world.galaxy.morph = 0;
    }
  }
  // Orbe écarté pour une page (dépôt, aperçu) : il revient au centre de sa zone.
  if (!keep.includes('aside') && world.cameraRig?.aside > 0)
    void world.cameraRig.setAside(0, { duration: soft ? 0.6 : 0 });
  if (!keep.includes('prism')) {
    world.prism.setState('idle');
    world.prism.glow = 0;
    // Panne (M9) : prisme intact, sans lueur rouge ni brouillage.
    world.prism.resetFracture();
    if (world.postfx) world.postfx.setGlitch(0);
  }
  if (!keep.includes('map') && world.mapMode) world.exitMapMode();
  // Immersion d'un temps fort interrompu : la caméra revient (immédiat pour une remise à zéro franche).
  world.cameraRig?.immerse?.(false, { duration: soft ? 0.4 : 0 });
}
