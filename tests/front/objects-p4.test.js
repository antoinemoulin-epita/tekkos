// Palier 4 et corrections demandées par les séquences, testés par leur logique, sans WebGL :
// panne du prisme de lumière (éclats de grains), garde-fou des clignements, finale (logo, morphose), carte (filtre, mise en avant, clic),
// étoiles cachées conservées au rechargement, trajet de la capsule, arrêt et pose de la caméra.
import { describe, expect, it, vi } from 'vitest';
import { PerspectiveCamera, Vector3 } from 'three';
import { Capsule } from '../../front/src/objects/Capsule.js';
import { FlashGuard, MAX_FLASHES_PER_SECOND } from '../../front/src/objects/flash-guard.js';
import { Galaxy } from '../../front/src/objects/Galaxy.js';
import {
  fallbackLogo,
  LogoStars,
  MAX_LOGO_POINTS,
  maskFromImage,
  sampleMask,
} from '../../front/src/objects/LogoStars.js';
import { createPrismGeometry, Prism, SHARD_COUNT } from '../../front/src/objects/Prism.js';
import {
  CameraRig,
  FIT_ASPECT,
  fitZoom,
  IMMERSE_ZOOM,
  immersionRoom,
  STATIONS,
} from '../../front/src/world/camera-rig.js';
import { PostFX } from '../../front/src/world/postfx.js';
import { mulberry32 } from '../../front/src/world/rng.js';
import { defaultViewport } from '../../front/src/world/screen.js';
import demo from '../../front/src/lab/fixtures/demo-galaxy.json';
import ingest from '../../front/src/lab/fixtures/demo-ingest.json';

function camera() {
  const cam = new PerspectiveCamera(40, 1280 / 720, 0.1, 200);
  cam.position.set(0, 0, 30);
  cam.lookAt(0, 0, 0);
  cam.updateMatrixWorld();
  return cam;
}

function ctx(quality = 'haute', extra = {}) {
  return { quality, camera: camera(), rng: mulberry32(1), viewport: defaultViewport(), ...extra };
}

/** Avance un objet de `seconds` par pas de 1/60 s. */
function run(object, seconds) {
  for (let t = 0; t < seconds; t += 1 / 60) object.update(1 / 60, t);
}

describe('éclats du prisme de lumière', () => {
  it('12 éclats en basse, 18 en haute, 24 en ultra ; un numéro d’éclat par grain', () => {
    for (const level of ['basse', 'haute', 'ultra']) {
      const { geometry, shards } = createPrismGeometry(level);
      const ids = new Set(Array.from(geometry.getAttribute('aShard').array));
      expect(ids.size).toBe(SHARD_COUNT[level]);
      expect(shards.centers).toHaveLength(SHARD_COUNT[level] * 3);
      geometry.dispose();
    }
  });
});

describe('garde-fou des clignements', () => {
  it('ne laisse jamais passer plus de 3 montées par seconde', () => {
    const guard = new FlashGuard();
    // Signal carré à 10 Hz pendant 3 s, à 60 images par seconde.
    for (let frame = 0; frame < 180; frame++) {
      const t = frame / 60;
      guard.step(Math.floor(t * 20) % 2 === 0 ? 1 : 0, 1 / 60);
    }
    expect(guard.onsets).toBeLessThanOrEqual(MAX_FLASHES_PER_SECOND * 3);
  });

  it('suit sans retard un battement lent', () => {
    const guard = new FlashGuard();
    let maxError = 0;
    for (let frame = 0; frame < 180; frame++) {
      const target = 0.5 + 0.5 * Math.sin((frame / 60) * Math.PI * 2 * 1.5);
      maxError = Math.max(maxError, Math.abs(guard.step(target, 1 / 60) - target));
    }
    expect(maxError).toBeLessThan(1e-6);
  });
});

describe('Prism, panne (M9)', () => {
  it('écarte les éclats de grains, puis les remet exactement en place', async () => {
    const prism = new Prism({ quality: 'haute' });
    const u = prism.material.uniforms;
    expect(prism.fractured).toBe(false);
    prism.shatter = 0.5;
    expect(prism.fractured).toBe(true);
    expect(u.uShatter.value).toBe(0.5);
    // Un seul objet dessiné : les éclats sont les grains du prisme, dans son groupe.
    expect(prism.points.parent).toBe(prism.object3d);

    const fractured = prism.fracture({ duration: 0.5 });
    run(prism, 0.6);
    await fractured;
    expect(prism.shatter).toBe(1);
    expect(prism.alertGlow).toBe(1);
    expect(u.uAlert.value).toBeGreaterThan(0);

    const back = prism.reassemble({ duration: 0.5 });
    run(prism, 0.6);
    await back;
    expect(prism.shatter).toBe(0);
    expect(prism.alertGlow).toBe(0);
    expect(u.uShatter.value).toBe(0);
    expect(prism.fractured).toBe(false);
  });

  it('plafonne le battement et filtre une lueur animée trop vite', () => {
    const prism = new Prism({ quality: 'haute' });
    prism.blinkRate = 10;
    expect(prism.blinkRate).toBe(MAX_FLASHES_PER_SECOND);
    prism.blinkRate = 0;
    for (let frame = 0; frame < 120; frame++) {
      prism.alertGlow = frame % 2;
      prism.update(1 / 60, frame / 60);
    }
    expect(prism._guard.onsets).toBeLessThanOrEqual(MAX_FLASHES_PER_SECOND * 2 + 1);
  });

  it('en mouvement réduit : fissures sans envol, ni frémissement ni tourbillon', async () => {
    const prism = new Prism({ quality: 'haute', reducedMotion: true });
    const done = prism.fracture();
    run(prism, 0.3);
    await done;
    expect(prism.shatter).toBeGreaterThan(0);
    expect(prism.shatter).toBeLessThan(0.2);
    prism.setState('alert');
    run(prism, 0.5);
    expect(prism.material.uniforms.uShiver.value).toBe(0);
    prism.setState('thinking');
    run(prism, 0.5);
    expect(prism.material.uniforms.uSwirl.value).toBe(0);
  });

  it('change de découpe au changement de niveau, libère tout à dispose()', () => {
    const prism = new Prism({ quality: 'haute' });
    const geometry = vi.spyOn(prism.geometry, 'dispose');
    prism.setQuality('basse');
    expect(geometry).toHaveBeenCalled();
    expect(new Set(Array.from(prism.geometry.getAttribute('aShard').array)).size).toBe(SHARD_COUNT.basse);
    // Les éclats en trop du niveau précédent sont remis à zéro dans les uniforms.
    const centers = prism.material.uniforms.uShardCenter.value;
    expect(Array.from(centers.slice(SHARD_COUNT.basse * 3)).every((v) => v === 0)).toBe(true);
    const spies = [vi.spyOn(prism.geometry, 'dispose'), vi.spyOn(prism.material, 'dispose')];
    prism.dispose();
    for (const spy of spies) expect(spy).toHaveBeenCalled();
  });
});

describe('PostFX, brouillage', () => {
  it('garde le brouillage en basse (pas de composer) et le borne à 0..1', () => {
    const postfx = new PostFX(/** @type {any} */ ({}), /** @type {any} */ ({}), camera(), 'basse');
    postfx.setGlitch(2);
    expect(postfx.glitch).toBe(1);
    postfx.glitch = -1;
    expect(postfx.glitch).toBe(0);
  });
});

describe('Galaxy, rechargement pendant M4', () => {
  const reloaded = {
    documents: [...demo.documents, ingest.document],
    stars: [...demo.stars, ...ingest.chunks.map((c) => ({ ...c, document_id: ingest.document.id }))],
  };

  it('garde cachées les étoiles pas encore arrivées quand galaxy_data.php est rechargé', () => {
    const galaxy = new Galaxy(ctx());
    galaxy.setData(demo);
    galaxy.addStars(ingest.chunks, ingest.document);
    galaxy.birth = 0.4;
    galaxy.setData(reloaded);
    expect(galaxy.birth).toBe(0.4);
    const birth = galaxy.object3d.geometry.getAttribute('aBirth');
    const last = galaxy.layout.index.get(ingest.chunks[41].chunk_id);
    const first = galaxy.layout.index.get(ingest.chunks[0].chunk_id);
    expect(birth.getX(last)).toBe(1);
    expect(birth.getX(first)).toBeCloseTo(1 / 42, 6);
    // Une fois toutes arrivées, un rechargement ne cache plus rien.
    galaxy.birth = 1;
    galaxy.setData(reloaded);
    expect(galaxy.birth).toBe(1);
    expect(Array.from(galaxy.object3d.geometry.getAttribute('aBirth').array).every((v) => v === 0)).toBe(
      true,
    );
  });

  it('montre tout si le document en route n’est pas dans les nouvelles données', () => {
    const galaxy = new Galaxy(ctx());
    galaxy.setData(demo);
    galaxy.addStars(ingest.chunks, ingest.document);
    galaxy.birth = 0.2;
    galaxy.setData(demo);
    expect(galaxy.birth).toBe(1);
  });
});

describe('Galaxy, finale (M10)', () => {
  function logoTargets(n) {
    const out = new Float32Array(n * 3);
    for (let k = 0; k < n; k++) {
      out[k * 3] = (k / n - 0.5) * 10;
      out[k * 3 + 1] = Math.sin(k) * 2;
      out[k * 3 + 2] = 5;
    }
    return out;
  }

  it('désigne étoiles puis décor, chaque point du logo une seule fois, pas les ancres', () => {
    const galaxy = new Galaxy(ctx());
    galaxy.setData(demo);
    const kinds = Array.from(galaxy.object3d.geometry.getAttribute('aKind').array);
    expect(galaxy.morphCapacity).toBe(kinds.filter((k) => k !== 1).length);
    const n = galaxy.setMorphTargets(logoTargets(3000));
    expect(n).toBe(3000);
    const geometry = galaxy.object3d.geometry;
    const aMorph = geometry.getAttribute('aMorph');
    const aTarget = geometry.getAttribute('aTarget');
    const used = new Set();
    let assigned = 0;
    for (let i = 0; i < aMorph.count; i++) {
      if (aMorph.getX(i) < 0.5) continue;
      assigned++;
      expect(aMorph.getX(i)).toBeGreaterThanOrEqual(1);
      expect(aMorph.getX(i)).toBeLessThan(2);
      used.add(`${aTarget.getX(i)},${aTarget.getY(i)}`);
    }
    expect(assigned).toBe(3000);
    expect(used.size).toBe(3000);
    const anchors = galaxy.count;
    for (let k = 0; k < demo.documents.length; k++) expect(aMorph.getX(anchors + k)).toBe(0);
  });

  it('plus d’étoiles que de points : une étoile sur k, aucune poussière', () => {
    const galaxy = new Galaxy(ctx());
    galaxy.setData(demo);
    expect(galaxy.setMorphTargets(logoTargets(100))).toBe(100);
    const aMorph = galaxy.object3d.geometry.getAttribute('aMorph');
    for (let i = galaxy.count; i < aMorph.count; i++) expect(aMorph.getX(i)).toBe(0);
  });

  it('migre puis revient exactement à sa place', async () => {
    const galaxy = new Galaxy(ctx());
    galaxy.setData(demo);
    const before = Float32Array.from(galaxy.object3d.geometry.getAttribute('position').array);
    const going = galaxy.morphTo(logoTargets(2000), { duration: 0.5 });
    run(galaxy, 0.6);
    await going;
    expect(galaxy.morph).toBe(1);
    expect(galaxy.material.uniforms.uMorph.value).toBe(1);
    const back = galaxy.morphBack({ duration: 0.5 });
    run(galaxy, 0.6);
    await back;
    expect(galaxy.morph).toBe(0);
    expect(galaxy.morphAssigned).toBe(0);
    const geometry = galaxy.object3d.geometry;
    expect(Array.from(geometry.getAttribute('aMorph').array).every((v) => v === 0)).toBe(true);
    expect(Array.from(geometry.getAttribute('position').array)).toEqual(Array.from(before));
  });
});

describe('Galaxy, carte (M10)', () => {
  it('filtre les types de documents', () => {
    const galaxy = new Galaxy(ctx());
    galaxy.setData(demo);
    expect(galaxy.typeFilter).toEqual(['pdf', 'docx', 'txt']);
    expect(galaxy.setTypeFilter(['pdf', 'txt'])).toEqual(['pdf', 'txt']);
    run(galaxy, 0.5);
    expect(galaxy.material.uniforms.uTypeMask.value.toArray()).toEqual([1, 0, 1]);
    galaxy.setTypeFilter(null, { duration: 0 });
    expect(galaxy.material.uniforms.uTypeMask.value.toArray()).toEqual([1, 1, 1]);
  });

  it('met en avant une constellation et renvoie son centre', () => {
    const galaxy = new Galaxy(ctx());
    galaxy.setData(demo);
    const doc = demo.documents[3];
    const center = galaxy.focusDocument(doc.id, { duration: 0 });
    expect(center?.distanceTo(galaxy.getDocumentCenter(doc.id))).toBeLessThan(1e-9);
    // Le document mis en avant est désigné par son indice (attribut aDoc de ses étoiles et de sa nébuleuse).
    const index = galaxy.documents.findIndex((d) => d.id === doc.id);
    expect(galaxy.material.uniforms.uFocusDoc.value).toBe(index);
    const aDoc = galaxy.object3d.geometry.getAttribute('aDoc').array;
    const ids = new Set(demo.stars.filter((s) => s.document_id === doc.id).map((s) => s.chunk_id));
    let inDoc = 0;
    for (let i = 0; i < galaxy.count; i++) {
      if (aDoc[i] === index) {
        inDoc++;
        expect(ids.has(galaxy.layout.chunkIds[i])).toBe(true);
      }
    }
    expect(inDoc).toBe(ids.size);
    expect(galaxy.material.uniforms.uFocus.value).toBe(1);
    expect(galaxy.focusDocument(null, { duration: 0 })).toBeNull();
    expect(galaxy.material.uniforms.uFocus.value).toBe(0);
    expect(galaxy.material.uniforms.uFocusDoc.value).toBeLessThan(0);
    expect(galaxy.focusDocument(999999)).toBeNull();
  });

  it('trouve l’étoile visible sous le pointeur, pas celles d’un type filtré', () => {
    const galaxy = new Galaxy(ctx());
    galaxy.setData(demo);
    const docx = demo.documents.find((d) => d.type === 'docx');
    const star = demo.stars.find((s) => s.document_id === docx.id);
    const p = galaxy.getStarPosition(star.chunk_id).project(galaxy.camera);
    const picked = galaxy.pickStar(p.x, p.y);
    expect(picked).not.toBeNull();
    // L'étoile trouvée est à moins du rayon de capture du point visé.
    const q = galaxy.getStarPosition(picked).project(galaxy.camera);
    expect(Math.hypot((q.x - p.x) * 640, (q.y - p.y) * 360)).toBeLessThan(14);
    galaxy.setTypeFilter(['pdf', 'txt'], { duration: 0 });
    const other = galaxy.pickStar(p.x, p.y);
    if (other !== null) expect(demo.stars.find((s) => s.chunk_id === other).document_id).not.toBe(docx.id);
    expect(galaxy.pickStar(5, 5)).toBeNull();
  });
});

describe('LogoStars', () => {
  function image(width, height, rect) {
    const data = new Uint8Array(width * height);
    for (let y = rect.y0; y < rect.y1; y++) for (let x = rect.x0; x < rect.x1; x++) data[y * width + x] = 255;
    return { width, height, data };
  }

  it('tire les points dans le masque, centrés, largeur 1, un tiers sur les contours', () => {
    const mask = maskFromImage(image(40, 20, { x0: 5, x1: 35, y0: 5, y1: 15 }));
    expect(mask.inside.length).toBe(300);
    expect(mask.edges.length).toBe(2 * 30 + 2 * 8);
    const points = sampleMask(mask, 600, mulberry32(1));
    expect(points).toHaveLength(1800);
    for (let k = 0; k < points.length; k += 3) {
      expect(Math.abs(points[k])).toBeLessThanOrEqual(0.5);
      expect(Math.abs(points[k + 1])).toBeLessThanOrEqual(10 / 30 / 2 + 1e-6);
    }
    // Même graine, mêmes points.
    expect(sampleMask(mask, 600, mulberry32(1))).toEqual(points);
  });

  it('plafonne à 8 000 points, face à la caméra, à la distance demandée', () => {
    const cam = camera();
    const logo = new LogoStars({ quality: 'haute', camera: cam });
    logo.mask = maskFromImage(image(40, 20, { x0: 5, x1: 35, y0: 5, y1: 15 }));
    const targets = logo.getTargets(20000, { distance: 14 });
    expect(targets).toHaveLength(MAX_LOGO_POINTS * 3);
    const forward = cam.getWorldDirection(new Vector3());
    const p = new Vector3();
    for (let k = 0; k < targets.length; k += 300) {
      p.fromArray(targets, k).sub(cam.position);
      expect(p.dot(forward)).toBeCloseTo(14, 0);
    }
    expect(logo.getTargets(10, { camera: null })).toHaveLength(30);
  });

  it('sans masque (pas de canvas) : repli en triangle', () => {
    const logo = new LogoStars({ quality: 'haute' });
    expect(logo.ready).toBe(false);
    expect(logo.getTargets(90)).toHaveLength(270);
    expect(fallbackLogo(30, mulberry32(2))).toHaveLength(90);
  });
});

describe('Capsule, trajet animable', () => {
  it('suit la courbe et s’oriente selon sa tangente', () => {
    const capsule = new Capsule(ctx());
    const from = new Vector3(-2, 0, 0);
    const to = new Vector3(2, 0, 0);
    capsule.setPath(from, to, { arc: 0.25 });
    expect(capsule.position.distanceTo(from)).toBeLessThan(1e-9);
    capsule.travel = 0.5;
    // Milieu de la Bézier : au-dessus du segment, à mi-hauteur de l'arc (1 × 0,5).
    expect(capsule.position.x).toBeCloseTo(0, 6);
    expect(capsule.position.y).toBeCloseTo(0.5, 6);
    // Au sommet, la tangente est horizontale : l'axe de la capsule (y local) pointe vers +x.
    const axis = new Vector3(0, 1, 0).applyQuaternion(capsule.object3d.quaternion);
    expect(axis.x).toBeCloseTo(1, 5);
    capsule.travel = 1;
    expect(capsule.position.distanceTo(to)).toBeLessThan(1e-9);
    capsule.travel = 4;
    expect(capsule.travel).toBe(1);
    capsule.reset();
    expect(capsule.travel).toBe(0);
  });
});

/** Pose de la caméra pour l'instant 0 et matrices à jour (le renderer le fait à chaque image). */
function step(rig, cam) {
  rig.update(0, 0);
  cam.updateMatrixWorld();
}

describe('CameraRig, arrêt et pose', () => {
  it('pose() saute ou vole vers une pose quelconque ; stop() arrête sur place', async () => {
    const cam = camera();
    const rig = new CameraRig(cam);
    await rig.pose(new Vector3(1, 2, 3), [0, 1, 0], { immediate: true });
    expect(rig.position.toArray()).toEqual([1, 2, 3]);
    expect(rig.target.toArray()).toEqual([0, 1, 0]);
    expect(rig.station).toBe('default');

    const flying = rig.goTo('map', { duration: 5 });
    expect(rig.moving).toBe(true);
    rig.stop();
    await flying;
    expect(rig.moving).toBe(false);
    const held = rig.position.clone();
    await new Promise((resolve) => setTimeout(resolve, 40));
    expect(rig.position.distanceTo(held)).toBe(0);
    // goTo et focusOn marchent toujours.
    await rig.goTo('map', { immediate: true });
    expect(rig.position.toArray()).toEqual(STATIONS.map.position);
  });

  it('setStage place le point visé au centre de la zone (décalage du tronc), sans tourner la caméra', () => {
    const cam = camera();
    const rig = new CameraRig(cam);
    rig.goTo('chat', { immediate: true });
    step(rig, cam);
    const quaternion = cam.quaternion.clone();
    const aspect = cam.aspect;
    expect(rig.target.clone().project(cam).x).toBeCloseTo(0, 6);

    rig.setStage({ x: 0.6, y: -0.1, veil: 1, edge: 0.21 }, { immediate: true });
    step(rig, cam);
    const p = rig.target.clone().project(cam);
    expect(p.x).toBeCloseTo(0.6, 6);
    expect(p.y).toBeCloseTo(-0.1, 6);
    expect(cam.quaternion.angleTo(quaternion)).toBeLessThan(1e-6);
    expect(cam.aspect).toBe(aspect);
    expect(rig.stage).toEqual({ x: 0.6, y: -0.1, veil: 1, edge: 0.21, aspect: 16 / 9 });

    // Les stations ne portent plus de décalage : goTo garde le cadrage de la page.
    rig.goTo('dashboard', { immediate: true });
    step(rig, cam);
    expect(rig.frameX).toBe(0);
    expect(rig.target.clone().project(cam).x).toBeCloseTo(0.6, 6);
  });

  it('immersion : zoom de IMMERSE_ZOOM autour du centre de la scène ; rien en mouvement réduit', async () => {
    const cam = camera();
    const rig = new CameraRig(cam);
    rig.goTo('chat', { immediate: true });
    rig.setStage({ x: 0.5, y: 0 }, { immediate: true });
    step(rig, cam);
    const side = rig.target.clone().add(new Vector3(1, 0.5, 0));
    const before = side.clone().project(cam);
    rig.immersion = 1;
    step(rig, cam);
    expect(cam.zoom).toBeCloseTo(1 + IMMERSE_ZOOM, 9);
    // Le centre de la scène ne bouge pas ; un point voisin s'en écarte de 14 %.
    expect(rig.target.clone().project(cam).x).toBeCloseTo(0.5, 6);
    const after = side.clone().project(cam);
    expect(after.x - 0.5).toBeCloseTo((before.x - 0.5) * (1 + IMMERSE_ZOOM), 5);
    expect(after.y).toBeCloseTo(before.y * (1 + IMMERSE_ZOOM), 5);
    await rig.immerse(false, { duration: 0 });
    expect(rig.immersion).toBe(0);

    // Zone étroite (colonne de droite à 1440 px : 568 × 900) : agrandissement réduit d'autant, et l'image
    // est un peu réduite pour que l'orbe et son anneau tiennent dans la largeur (fitZoom).
    rig.setStage({ x: 0.6, y: 0, veil: 1, edge: 0.21, aspect: 568 / 900 }, { immediate: true });
    expect(rig.zoomFor(1)).toBeCloseTo(fitZoom(568 / 900) * (1 + IMMERSE_ZOOM * immersionRoom(568 / 900)), 9);
    expect(rig.zoomFor(1)).toBeLessThan(1.06);
    expect(rig.zoomFor(0)).toBeCloseTo(568 / 900 / FIT_ASPECT, 9);
    expect(immersionRoom(390 / 844)).toBeLessThan(0.05);
    expect(immersionRoom(1440 / 900)).toBe(1);
    // Ajustement : rien à partir de FIT_ASPECT, proportionnel en dessous, borné.
    expect(fitZoom(1440 / 900)).toBe(1);
    expect(fitZoom(FIT_ASPECT)).toBe(1);
    expect(fitZoom(390 / 844)).toBeCloseTo(390 / 844 / FIT_ASPECT, 9);
    expect(fitZoom(0.1)).toBeGreaterThan(0.5);

    const reduced = new CameraRig(camera(), { reducedMotion: true });
    await reduced.immerse(true, { duration: 1 });
    expect(reduced.immersion).toBe(0);
    reduced.immersion = 1;
    expect(reduced.zoomFor()).toBe(1);
  });

  it('écart (aside) : l’orbe glisse vers la droite au-delà de la borne du cadrage, puis revient', async () => {
    const cam = camera();
    const rig = new CameraRig(cam);
    rig.goTo('documents', { immediate: true });
    rig.setStage({ x: 0.6, y: 0, veil: 1, edge: 0.21 }, { immediate: true });
    step(rig, cam);
    expect(rig.target.clone().project(cam).x).toBeCloseTo(0.6, 6);
    // Saut : le centre de la scène passe à 0,6 + 0,55 (au-delà de la borne 0,9 du cadrage seul).
    await rig.setAside(0.55, { duration: 0 });
    step(rig, cam);
    expect(rig.target.clone().project(cam).x).toBeCloseTo(1.15, 6);
    // Borné : l'orbe ne sort jamais en entier de l'image.
    await rig.setAside(5, { duration: 0 });
    expect(rig.aside).toBe(1.2);
    // Transition douce, puis retour à 0.
    const back = rig.setAside(0, { duration: 0.05 });
    expect(rig.aside).toBeGreaterThan(0);
    await back;
    expect(rig.aside).toBe(0);
    // Mouvement réduit : saut.
    const reduced = new CameraRig(camera(), { reducedMotion: true });
    await reduced.setAside(0.4, { duration: 1 });
    expect(reduced.aside).toBe(0.4);
    rig.dispose();
  });

  it('voile : le bord prend sa place quand le voile s’allume, la garde quand il s’éteint', () => {
    const rig = new CameraRig(camera());
    void rig.setStage({ x: 0.6, y: 0, veil: 1, edge: 0.21 }, { duration: 1 });
    expect(rig.stage.edge).toBeCloseTo(0.21, 9);
    expect(rig.stage.veil).toBeLessThan(1);
    rig.setStage({ x: 0.6, y: 0, veil: 1, edge: 0.21 }, { immediate: true });
    void rig.setStage({ x: 0, y: 0, veil: 0, edge: -1 }, { duration: 1 });
    expect(rig.stageTarget.edge).toBeCloseTo(0.21, 9);
    rig.dispose();
  });

  it('mouvement réduit : station et cadrage de la navigation passent dans un seul fondu', async () => {
    const fade = vi.fn((swap) => new Promise((resolve) => setTimeout(() => (swap(), resolve()), 10)));
    const rig = new CameraRig(camera(), { reducedMotion: true, fade });
    const going = rig.goTo('chat', { duration: 1.6 });
    void rig.setStage({ x: 0.6, y: 0, veil: 1, edge: 0.21 }, { duration: 1.6 });
    expect(rig.stage.x).toBe(0);
    await going;
    expect(fade).toHaveBeenCalledTimes(1);
    expect(rig.stage.x).toBeCloseTo(0.6, 9);
    expect(rig.position.toArray()).toEqual(STATIONS.chat.position);
    // Seul (redimensionnement) : son propre fondu.
    await rig.setStage({ x: 0, y: 0, veil: 0 }, { duration: 0.6 });
    expect(fade).toHaveBeenCalledTimes(2);
    expect(rig.stage.x).toBe(0);
  });

  it('en mouvement réduit, stop() annule le saut du fondu en cours', async () => {
    const fade = (swap) => new Promise((resolve) => setTimeout(() => (swap(), resolve()), 10));
    const rig = new CameraRig(camera(), { reducedMotion: true, fade });
    const before = rig.position.clone();
    const going = rig.pose([5, 5, 5], [0, 0, 0], { duration: 1 });
    expect(rig.moving).toBe(true);
    rig.stop();
    await going;
    expect(rig.position.distanceTo(before)).toBe(0);
  });
});
