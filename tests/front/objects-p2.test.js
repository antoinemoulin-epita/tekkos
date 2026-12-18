// Objets 3D du palier 2 testés par leur logique, sans WebGL : API publique, plafonds, positions, dispose().
import { describe, expect, it, vi } from 'vitest';
import { PerspectiveCamera, Vector3 } from 'three';
import {
  arrivedFraction,
  PaperSheet,
  PARTICLE_CAP,
  planParticles,
  toPositionArray,
} from '../../front/src/objects/PaperSheet.js';
import { Galaxy } from '../../front/src/objects/Galaxy.js';
import { Probe, PROBE_COUNT } from '../../front/src/objects/Probe.js';
import { MAX_STRANDS, Threads } from '../../front/src/objects/Threads.js';
import { Capsule } from '../../front/src/objects/Capsule.js';
import { echoAngles, ThresholdRing } from '../../front/src/objects/ThresholdRing.js';
import { layoutRing, RING } from '../../front/src/world/layout.js';
import { defaultViewport } from '../../front/src/world/screen.js';
import { mulberry32 } from '../../front/src/world/rng.js';
import demo from '../../front/src/lab/fixtures/demo-galaxy.json';
import ingest from '../../front/src/lab/fixtures/demo-ingest.json';
import retrieval from '../../front/src/lab/fixtures/demo-retrieval.json';

function camera() {
  const cam = new PerspectiveCamera(40, 1280 / 720, 0.1, 200);
  cam.position.set(0, 0, 10);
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

describe('PaperSheet', () => {
  it('répartit les passages sur les particules, 800 au plus en basse', () => {
    expect(PARTICLE_CAP.basse).toBe(800);
    expect(planParticles(42, 800)).toMatchObject({ particles: 42, ratio: 1 });
    const big = planParticles(2000, 800);
    expect(big.particles).toBe(800);
    expect(big.ratio).toBe(2.5);
    expect(big.indices[0]).toBe(0);
    expect(big.indices[799]).toBeLessThan(2000);
    expect(planParticles(0, 800).particles).toBe(0);
  });

  it('accepte Float32Array, tableau de nombres et Vector3[]', () => {
    expect(Array.from(toPositionArray([new Vector3(1, 2, 3), new Vector3(4, 5, 6)]))).toEqual([
      1, 2, 3, 4, 5, 6,
    ]);
    expect(Array.from(toPositionArray([1, 2, 3]))).toEqual([1, 2, 3]);
    const f = new Float32Array([7, 8, 9]);
    expect(toPositionArray(f)).toBe(f);
  });

  it('dissout la feuille en N particules qui visent exactement les positions données', () => {
    const paper = new PaperSheet(ctx('haute'));
    paper.setType('docx');
    paper.placeAt(new Vector3(-2, 0, 4));
    paper.show();
    const targets = Array.from({ length: 42 }, (_, i) => new Vector3(i, i * 2, -i));
    const result = paper.dissolveTo(targets, 2);
    expect(result).toMatchObject({ particles: 42, ratio: 1 });
    const end = paper.particles.geometry.getAttribute('aEnd');
    expect(end.count).toBe(42);
    expect(end.getX(10)).toBe(10);
    expect(end.getY(10)).toBe(20);
    expect(end.getZ(41)).toBe(-41);
    // Délais croissants : les particules partent dans l'ordre du texte.
    const delay = paper.particles.geometry.getAttribute('aDelay');
    expect(delay.getX(0)).toBe(0);
    expect(delay.getX(41)).toBeGreaterThan(delay.getX(20));
    run(paper, 1);
    expect(paper.dissolve).toBeGreaterThan(0.3);
    expect(paper.particles.visible).toBe(true);
    run(paper, 1.2);
    expect(paper.dissolve).toBe(1);
    expect(paper.arrived).toBe(1);
    expect(paper.active).toBe(false);
  });

  it('plafonne à 800 particules en basse et renvoie le ratio passages par particule', () => {
    const paper = new PaperSheet(ctx('basse'));
    const positions = new Float32Array(2000 * 3).map((_, i) => i);
    const result = paper.prepareDissolve(positions);
    expect(result.particles).toBe(800);
    expect(result.ratio).toBe(2.5);
    expect(paper.particles.geometry.getAttribute('position').count).toBe(800);
  });

  it('donne la fraction des particules arrivées pour galaxy.birth', () => {
    expect(arrivedFraction(0)).toBe(0);
    expect(arrivedFraction(0.55)).toBe(0);
    expect(arrivedFraction(1)).toBe(1);
    expect(arrivedFraction(0.775)).toBeCloseTo(0.5);
  });

  it('lisse la progression réelle et balaie pendant le traitement', () => {
    const paper = new PaperSheet(ctx());
    paper.show();
    paper.setProgress(0.5);
    paper.setProgress(0.3); // un événement en retard ne fait pas reculer la feuille
    run(paper, 1);
    expect(paper.progress).toBeCloseTo(0.5, 2);
    paper.setProcessing(true);
    run(paper, 0.5);
    expect(paper.scan).toBe(1);
    expect(paper.sheetMaterial.uniforms.uScan.value).toBe(1);
  });

  it('se froisse et rougit en cas d’erreur ; en mouvement réduit, rougit sans se déformer', () => {
    const paper = new PaperSheet(ctx());
    paper.show();
    paper.crumple(0.5);
    run(paper, 0.6);
    expect(paper.crumpled).toBe(1);
    expect(paper.sheetMaterial.uniforms.uRed.value).toBeGreaterThan(0.8);
    const calm = new PaperSheet(ctx('haute', { reducedMotion: true }));
    calm.show();
    calm.crumple();
    run(calm, 0.2);
    expect(calm.crumpled).toBe(0);
    expect(calm.sheetMaterial.uniforms.uRed.value).toBe(1);
  });

  it('dispose() libère géométries et matériaux', () => {
    const paper = new PaperSheet(ctx());
    paper.prepareDissolve([new Vector3(1, 1, 1)]);
    const spies = [
      vi.spyOn(paper.sheet.geometry, 'dispose'),
      vi.spyOn(paper.sheetMaterial, 'dispose'),
      vi.spyOn(paper.particles.geometry, 'dispose'),
      vi.spyOn(paper.particleMaterial, 'dispose'),
    ];
    paper.dispose();
    for (const spy of spies) expect(spy).toHaveBeenCalled();
  });
});

describe('Galaxy, palier 2', () => {
  it('ajoute les étoiles d’un document déposé sur le dernier segment ; les autres glissent sans saut', () => {
    const galaxy = new Galaxy(ctx());
    galaxy.setData(demo);
    const before = galaxy.layout;
    const result = galaxy.addStars(ingest.chunks, ingest.document);
    expect(result.count).toBe(ingest.chunk_count);
    expect(result.positions).toHaveLength(ingest.chunk_count * 3);
    expect(result.space).toBe(galaxy.object3d);
    expect(galaxy.count).toBe(demo.stars.length + ingest.chunk_count);
    // Mêmes positions qu'une disposition complète avec le nouveau document (le dernier segment).
    const full = layoutRing({
      documents: [...demo.documents, ingest.document],
      stars: [...demo.stars, ...ingest.chunks.map((c) => ({ ...c, document_id: ingest.document.id }))],
    });
    expect(Array.from(galaxy.layout.positions)).toEqual(Array.from(full.positions));
    const i = full.index.get(ingest.chunks[5].chunk_id);
    expect(result.positions[15]).toBeCloseTo(full.positions[i * 3], 5);
    expect(result.positions[16]).toBeCloseTo(full.positions[i * 3 + 1], 5);
    expect(full.documents.at(-1).id).toBe(ingest.document.id);
    // Les étoiles déjà là partent de leur ancienne place (aFrom) et glissent jusqu'à la nouvelle.
    const from = galaxy.object3d.geometry.getAttribute('aFrom');
    const old = demo.stars[100].chunk_id;
    const j = galaxy.layout.index.get(old);
    const k = before.index.get(old);
    expect(from.getX(j)).toBeCloseTo(before.positions[k * 3], 6);
    expect(from.getZ(j)).toBeCloseTo(before.positions[k * 3 + 2], 6);
    const fresh = galaxy.layout.index.get(ingest.chunks[0].chunk_id);
    expect(from.getX(fresh)).toBe(galaxy.layout.positions[fresh * 3]);
    expect(galaxy.relayout).toBe(0);
    expect(galaxy.material.uniforms.uRelayout.value).toBe(0);
    run(galaxy, 1.3);
    expect(galaxy.relayout).toBe(1);
    // Cachées jusqu'à leur arrivée.
    expect(galaxy.birth).toBe(0);
    const birth = galaxy.object3d.geometry.getAttribute('aBirth');
    const last = galaxy.layout.index.get(ingest.chunks[41].chunk_id);
    expect(birth.getX(last)).toBe(1);
    expect(birth.getX(0)).toBe(0);
  });

  it('en mouvement réduit, la nouvelle disposition est prise sans glissement', () => {
    const galaxy = new Galaxy(ctx('haute', { reducedMotion: true }));
    galaxy.setData(demo);
    galaxy.addStars(ingest.chunks, ingest.document, { hidden: false });
    expect(galaxy.relayout).toBe(1);
    // Mêmes données rechargées : rien ne bouge, aucun glissement.
    const still = new Galaxy(ctx());
    still.setData(demo);
    still.setData(structuredClone(demo));
    expect(still.relayout).toBe(1);
  });

  it('renvoie les positions existantes si le document est déjà dans la galaxie', () => {
    const galaxy = new Galaxy(ctx());
    galaxy.setData(demo);
    const doc = demo.documents[0];
    const stars = demo.stars.filter((s) => s.document_id === doc.id);
    const result = galaxy.addStars(stars, doc, { hidden: false });
    expect(result.count).toBe(stars.length);
    expect(galaxy.count).toBe(demo.stars.length);
    expect(galaxy.birth).toBe(1);
  });

  it('pose distances, seuil et top-K d’un événement retrieval', () => {
    const galaxy = new Galaxy(ctx());
    galaxy.setData(demo);
    const out = galaxy.setRetrieval(retrieval);
    expect(out).toEqual({ colored: 500, hits: 5, missing: [] });
    expect(galaxy.threshold).toBe(0.5);
    const dist = galaxy.object3d.geometry.getAttribute('aDist');
    const top = retrieval.top[0];
    expect(dist.getX(galaxy.layout.index.get(top.chunk_id))).toBeCloseTo(top.distance, 4);
    const hit = galaxy.object3d.geometry.getAttribute('aHit');
    expect(hit.getX(galaxy.layout.index.get(retrieval.top[2].chunk_id))).toBe(3);
    expect(galaxy.highlight(retrieval.top[1].chunk_id)).toBe(true);
    expect(galaxy.material.uniforms.uHighlight.value).toBe(2);
    expect(galaxy.highlight(123456)).toBe(false);
    galaxy.clearHits();
    expect(galaxy.field).toBe(0);
    expect(galaxy.shockRadius).toBeGreaterThan(1000);
  });

  it('pickHit() ne trouve que les étoiles allumées du top, près du point visé', () => {
    const cam = camera();
    cam.position.set(0, 0, 25);
    cam.lookAt(0, 0, 0);
    cam.updateMatrixWorld();
    const galaxy = new Galaxy({ quality: 'haute', camera: cam });
    galaxy.setViewport({ ...defaultViewport(), width: 1280, height: 720 });
    galaxy.setData(demo);
    galaxy.setRetrieval(retrieval);
    const target = galaxy.getStarPosition(retrieval.top[0].chunk_id).project(cam);
    expect(galaxy.pickHit(target.x, target.y)).toBe(retrieval.top[0].chunk_id);
    expect(galaxy.pickHit(target.x + 0.5, target.y + 0.5)).toBeNull();
    galaxy.ignite = 0;
    expect(galaxy.pickHit(target.x, target.y)).toBeNull();
  });

  it('calcule le rayon que l’onde doit atteindre', () => {
    const galaxy = new Galaxy(ctx());
    galaxy.setData(demo);
    const extent = galaxy.shockExtent(new Vector3(0, 0, 0));
    // Toutes les étoiles sont sur l'anneau : rayon de l'anneau plus l'étalement de la bande et le front.
    expect(extent).toBeGreaterThan(RING.radius + galaxy.shockWidth);
    expect(extent).toBeLessThan(RING.radius + 0.6 + galaxy.shockWidth);
  });
});

describe('Probe', () => {
  it('a moins de particules en basse', () => {
    expect(new Probe(ctx('basse')).count).toBe(PROBE_COUNT.basse);
    expect(new Probe(ctx('haute')).count).toBe(PROBE_COUNT.haute);
  });

  it('se condense depuis un rectangle d’écran puis voyage jusqu’à la cible', async () => {
    const probe = new Probe(ctx());
    const done = probe.condenseFrom({ left: 400, top: 600, width: 480, height: 40 }, { depth: 4 });
    const start = probe.object3d.geometry.getAttribute('aStart');
    // Les particules naissent sur le plan à 4 unités devant la caméra (z = 10 - 4).
    expect(start.getZ(0)).toBeCloseTo(6, 3);
    expect(probe.active).toBe(true);
    run(probe, 0.7);
    await done;
    expect(probe.condense).toBe(1);
    const travel = probe.travelTo(new Vector3(3, 1, -2), { duration: 0.5 });
    run(probe, 0.6);
    await travel;
    expect(probe.center.distanceTo(new Vector3(3, 1, -2))).toBeLessThan(1e-6);
  });

  it('pulse en attente, vire au froid, s’éteint', async () => {
    const probe = new Probe(ctx());
    probe.showAt(new Vector3());
    probe.setWaiting(true);
    probe.setCold(true);
    run(probe, 1);
    expect(probe.waiting).toBe(true);
    expect(probe.coldness).toBe(1);
    const off = probe.fadeOut(0.3);
    run(probe, 0.4);
    await off;
    expect(probe.active).toBe(false);
    expect(probe.object3d.visible).toBe(false);
  });

  it('saute à la cible en mouvement réduit', async () => {
    const probe = new Probe(ctx('haute', { reducedMotion: true }));
    probe.showAt(new Vector3());
    await probe.travelTo(new Vector3(5, 0, 0));
    expect(probe.center.x).toBe(5);
  });

  it('libère l’ancienne géométrie au changement de niveau, et tout à dispose()', () => {
    const probe = new Probe(ctx());
    const old = vi.spyOn(probe.object3d.geometry, 'dispose');
    probe.setQuality('basse');
    expect(old).toHaveBeenCalled();
    const spies = [vi.spyOn(probe.object3d.geometry, 'dispose'), vi.spyOn(probe.material, 'dispose')];
    probe.dispose();
    for (const spy of spies) expect(spy).toHaveBeenCalled();
  });
});

describe('Threads', () => {
  it('pose K fils (16 au plus) et ne dessine que ceux-là', () => {
    const threads = new Threads(ctx());
    const from = new Vector3();
    const targets = Array.from({ length: 20 }, (_, i) => new Vector3(i, 2, -3));
    expect(threads.setStrands(from, targets)).toBe(MAX_STRANDS);
    const k = threads.setStrands(from, targets.slice(0, 5), { types: ['pdf', 'pdf', 'txt', 'pdf', 'docx'] });
    expect(k).toBe(5);
    const segments = threads.object3d.geometry.userData.segments;
    expect(threads.object3d.geometry.drawRange.count).toBe(5 * segments * 6);
    expect(threads.strands).toHaveLength(5);
  });

  it('trace les fils un à un, reflue, et fait pulser le fil n (≤ 3 fois par seconde)', async () => {
    const threads = new Threads(ctx());
    const from = new Vector3();
    threads.setStrands(from, [new Vector3(1, 0, 0), new Vector3(0, 1, 0), new Vector3(0, 0, 1)]);
    const drawn = threads.draw({ duration: 0.5, stagger: 0.1 });
    run(threads, 0.25);
    expect(threads.strands[0].progress).toBeGreaterThan(threads.strands[2].progress);
    run(threads, 0.6);
    await drawn;
    expect(threads.strands.every((s) => s.progress === 1)).toBe(true);
    threads.pulse(2);
    threads.update(1 / 60);
    expect(threads.material.uniforms.uPulse.value[1]).toBeGreaterThanOrEqual(0);
    threads.update(0.1);
    const before = threads.material.uniforms.uPulse.value[1];
    threads.pulse(2); // trop tôt : ignorée
    threads.update(1 / 60);
    expect(threads.material.uniforms.uPulse.value[1]).toBeGreaterThan(before);
    threads.pulse(9); // hors du top : sans effet
    await Promise.all([threads.converge(0.2), Promise.resolve(run(threads, 0.3))]);
    expect(threads.retract).toBe(1);
  });

  it('dispose() libère géométrie et matériau', () => {
    const threads = new Threads(ctx());
    const spies = [vi.spyOn(threads.object3d.geometry, 'dispose'), vi.spyOn(threads.material, 'dispose')];
    threads.dispose();
    for (const spy of spies) expect(spy).toHaveBeenCalled();
  });
});

describe('Capsule', () => {
  it('naît, file vers le prisme et s’y fond', async () => {
    const capsule = new Capsule(ctx());
    capsule.show(new Vector3(2, 1, 3));
    run(capsule, 0.4);
    expect(capsule.opacity).toBe(1);
    const move = capsule.moveTo(new Vector3(0, 0, 0), { duration: 0.5 });
    run(capsule, 0.6);
    await move;
    expect(capsule.position.length()).toBeLessThan(1e-6);
    const absorbed = capsule.absorb({ duration: 0.3 });
    run(capsule, 0.4);
    await absorbed;
    expect(capsule.active).toBe(false);
  });

  it('dispose() libère géométrie et matériau', () => {
    const capsule = new Capsule(ctx());
    const spies = [vi.spyOn(capsule.object3d.geometry, 'dispose'), vi.spyOn(capsule.material, 'dispose')];
    capsule.dispose();
    for (const spy of spies) expect(spy).toHaveBeenCalled();
  });
});

describe('ThresholdRing', () => {
  it('place l’anneau au seuil réel et compte les échos dehors', () => {
    const ring = new ThresholdRing(ctx());
    ring.setThreshold(0.5);
    expect(ring.radius).toBeCloseTo(1.1);
    expect(ring.setEchoes([0.58, 0.6, 0.62, 0.64, 0.65])).toBe(5);
    expect(ring.outside).toBe(5);
    ring.setEchoes([0.41, 0.48, 0.52]);
    expect(ring.outside).toBe(1);
    expect(Array.from(ring.material.uniforms.uEchoes.value.slice(0, 4))).toEqual([
      expect.closeTo(0.41, 5),
      expect.closeTo(0.48, 5),
      expect.closeTo(0.52, 5),
      -1,
    ]);
    expect(echoAngles(3)).toHaveLength(3);
  });

  it('suit la sonde et dispose() libère tout', async () => {
    const ring = new ThresholdRing(ctx());
    const center = new Vector3(1, 2, 3);
    ring.follow(center);
    const shown = ring.show(0.2);
    run(ring, 0.3);
    await shown;
    expect(ring.material.uniforms.uCenter.value.equals(center)).toBe(true);
    const spies = [vi.spyOn(ring.object3d.geometry, 'dispose'), vi.spyOn(ring.material, 'dispose')];
    ring.dispose();
    for (const spy of spies) expect(spy).toHaveBeenCalled();
  });
});
