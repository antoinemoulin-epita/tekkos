// Palier 4 et corrections demandées par les séquences, testés par leur logique, sans WebGL :
// éclats du prisme, garde-fou des clignements, finale (logo, morphose), carte (filtre, mise en avant, clic),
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
import { createShardGeometry, Prism, SHARD_COUNT } from '../../front/src/objects/Prism.js';
import {
  buildShardGeometry,
  clipPolyhedron,
  extrudeSection,
  fracture,
  massProperties,
} from '../../front/src/objects/prism-shards.js';
import { CameraRig, STATIONS } from '../../front/src/world/camera-rig.js';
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

function square(n) {
  const section = [];
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    section.push({ x: Math.cos(a), y: Math.sin(a) });
  }
  return section;
}

describe('éclats procéduraux du prisme', () => {
  it('coupe un polyèdre convexe en deux moitiés dont les volumes s’ajoutent', () => {
    const cube = extrudeSection(square(4), 2);
    const total = massProperties(cube).volume;
    expect(total).toBeCloseTo(4, 5);
    const n = new Vector3(1, 1, 0).normalize();
    const a = clipPolyhedron(cube, n, -0.1);
    const b = clipPolyhedron(cube, n.clone().negate(), 0.1);
    expect(massProperties(a).volume + massProperties(b).volume).toBeCloseTo(total, 6);
    // La coupe ferme chaque moitié par une face intérieure.
    expect(a.faces.some((f) => f.inner)).toBe(true);
  });

  it('pave exactement le prisme avec le nombre d’éclats voulu, mêmes éclats à chaque fois', () => {
    const base = extrudeSection(square(24), 2.5);
    const total = massProperties(base).volume;
    const shards = fracture(base, 18, mulberry32(3));
    expect(shards).toHaveLength(18);
    const sum = shards.reduce((s, p) => s + massProperties(p).volume, 0);
    expect(sum).toBeCloseTo(total, 6);
    const again = fracture(base, 18, mulberry32(3));
    expect(massProperties(again[5]).volume).toBe(massProperties(shards[5]).volume);
  });

  it('fusionne les éclats dans une géométrie aux attributs du shader', () => {
    const shards = fracture(extrudeSection(square(12), 2), 12, mulberry32(5));
    const geometry = buildShardGeometry(shards, mulberry32(6));
    const count = geometry.getAttribute('position').count;
    expect(count % 3).toBe(0);
    for (const name of ['normal', 'aCenter', 'aDrift', 'aInner']) {
      expect(geometry.getAttribute(name).count).toBe(count);
    }
    expect(geometry.getAttribute('aSpin').itemSize).toBe(4);
    const inner = Array.from(geometry.getAttribute('aInner').array);
    expect(inner.some((v) => v === 1)).toBe(true);
    expect(inner.some((v) => v === 0)).toBe(true);
  });

  it('12 éclats en basse, 18 en haute, 24 en ultra ; géométrie légère', () => {
    for (const level of ['basse', 'haute', 'ultra']) {
      const geometry = createShardGeometry(SHARD_COUNT[level]);
      const centers = new Set();
      const c = geometry.getAttribute('aCenter');
      for (let i = 0; i < c.count; i++) centers.add(`${c.getX(i)},${c.getY(i)},${c.getZ(i)}`);
      expect(centers.size).toBe(SHARD_COUNT[level]);
      expect(c.count / 3).toBeLessThan(3000);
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
  it('remplace le verre par ses éclats, puis le rend intact', async () => {
    const prism = new Prism({ quality: 'haute' });
    expect(prism.shards.visible).toBe(false);
    expect(prism.fractured).toBe(false);
    prism.shatter = 0.5;
    expect(prism.glass.visible).toBe(false);
    expect(prism.shards.visible).toBe(true);
    expect(prism.shardUniforms.uShatter.value).toBe(0.5);
    // Même position : les éclats sont dans le groupe du prisme.
    expect(prism.shards.parent).toBe(prism.object3d);

    const fractured = prism.fracture({ duration: 0.5 });
    run(prism, 0.6);
    await fractured;
    expect(prism.shatter).toBe(1);
    expect(prism.alertGlow).toBe(1);
    expect(prism.shardUniforms.uAlert.value).toBeGreaterThan(0);
    expect(prism.core.visible).toBe(true);

    const back = prism.reassemble({ duration: 0.5 });
    run(prism, 0.6);
    await back;
    expect(prism.shatter).toBe(0);
    expect(prism.alertGlow).toBe(0);
    expect(prism.glass.visible).toBe(true);
    expect(prism.shards.visible).toBe(false);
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

  it('en mouvement réduit : fissures sans envol', async () => {
    const prism = new Prism({ quality: 'haute', reducedMotion: true });
    const done = prism.fracture();
    run(prism, 0.3);
    await done;
    expect(prism.shatter).toBeGreaterThan(0);
    expect(prism.shatter).toBeLessThan(0.2);
  });

  it('change de verre et de découpe au changement de niveau, libère tout à dispose()', () => {
    const prism = new Prism({ quality: 'haute' });
    const material = vi.spyOn(prism.shards.material, 'dispose');
    const geometry = vi.spyOn(prism.shards.geometry, 'dispose');
    prism.setQuality('basse');
    expect(material).toHaveBeenCalled();
    expect(geometry).toHaveBeenCalled();
    expect(prism.shards.material.transmission).toBe(0);
    const spies = [vi.spyOn(prism.shards.geometry, 'dispose'), vi.spyOn(prism.shards.material, 'dispose')];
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

  it('désigne étoiles puis poussière, chaque point du logo une seule fois, pas les ancres', () => {
    const galaxy = new Galaxy(ctx());
    galaxy.setData(demo);
    expect(galaxy.morphCapacity).toBe(demo.stars.length + 1600);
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
    const [start, end, anchor] = galaxy.material.uniforms.uFocusRange.value.toArray();
    const ids = new Set(demo.stars.filter((s) => s.document_id === doc.id).map((s) => s.chunk_id));
    expect(end - start).toBe(ids.size);
    for (let i = start; i < end; i++) expect(ids.has(galaxy.layout.chunkIds[i])).toBe(true);
    expect(anchor).toBe(galaxy.count + 3);
    expect(galaxy.material.uniforms.uFocus.value).toBe(1);
    expect(galaxy.focusDocument(null, { duration: 0 })).toBeNull();
    expect(galaxy.material.uniforms.uFocus.value).toBe(0);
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
