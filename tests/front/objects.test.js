// Objets 3D testés par leur logique, sans WebGL : création, API publique, dispose() des ressources.
import { describe, expect, it, vi } from 'vitest';
import { PerspectiveCamera } from 'three';
import { BAND_COUNT, Galaxy, HALO_COUNT, ORB_COUNT } from '../../front/src/objects/Galaxy.js';
import { PARTICLE_COUNT, Prism } from '../../front/src/objects/Prism.js';
import {
  EDGE_FALLOFF,
  HALO_MAX,
  PRISM_SHAPE,
  ROLE,
  samplePrism,
  shardPartition,
} from '../../front/src/objects/prism-sampling.js';
import { mulberry32 } from '../../front/src/world/rng.js';
import demo from '../../front/src/lab/fixtures/demo-galaxy.json';

describe('Galaxy', () => {
  it('crée un seul Points avec les attributs attendus', () => {
    const galaxy = new Galaxy({ quality: 'haute' });
    galaxy.setData(demo);
    const geometry = galaxy.object3d.geometry;
    expect(galaxy.object3d.isPoints).toBe(true);
    for (const name of ['position', 'aType', 'aKind', 'aDoc', 'aSeed', 'aSize', 'aDist', 'aHit', 'aFrom']) {
      expect(geometry.getAttribute(name)).toBeDefined();
    }
    expect(galaxy.count).toBe(demo.stars.length);
    expect(galaxy.documents).toHaveLength(20);
    // étoiles + ancres de document + bande + halo + orbe, toujours un seul Points
    const kinds = Array.from(geometry.getAttribute('aKind').array);
    const count = (kind) => kinds.filter((k) => k === kind).length;
    expect(count(0)).toBe(demo.stars.length);
    expect(count(1)).toBe(20);
    expect(count(2)).toBe(BAND_COUNT.haute);
    expect(count(3)).toBe(HALO_COUNT.haute);
    expect(count(4)).toBe(ORB_COUNT.haute);
    // Orbe héros : 40 000 à 70 000 grains en haute, moins en basse, plus en ultra.
    expect(ORB_COUNT.haute).toBeGreaterThanOrEqual(40000);
    expect(ORB_COUNT.haute).toBeLessThanOrEqual(70000);
    expect(ORB_COUNT.basse).toBeLessThan(ORB_COUNT.haute);
    expect(ORB_COUNT.ultra).toBeGreaterThan(ORB_COUNT.haute);
    expect(geometry.getAttribute('position').count).toBe(kinds.length);
    expect(geometry.getAttribute('aDist').array[0]).toBe(1);
  });

  it('ne colore que les étoiles réelles : bande, halo et orbe sont du décor neutre', () => {
    const galaxy = new Galaxy({ quality: 'haute' });
    galaxy.setData(demo);
    const geometry = galaxy.object3d.geometry;
    const kind = geometry.getAttribute('aKind').array;
    const doc = geometry.getAttribute('aDoc').array;
    // Une étoile colorée par passage, jamais plus : les étoiles sont en tête du tampon, dans l'ordre du layout.
    for (let i = 0; i < galaxy.count; i++) expect(kind[i]).toBe(0);
    for (let i = galaxy.count; i < kind.length; i++) expect(kind[i]).not.toBe(0);
    // Chaque étoile connaît son document ; le décor n'en a pas.
    const firstStar = demo.stars.find((s) => galaxy.layout.index.get(s.chunk_id) === 0);
    const rank = galaxy.documents.findIndex((d) => d.id === firstStar.document_id);
    expect(doc[0]).toBe(rank);
    // Bande, halo et orbe : aucun document, ni teinte de type.
    const type = geometry.getAttribute('aType').array;
    for (let i = 0; i < kind.length; i++) {
      if (kind[i] >= 2) {
        expect(doc[i]).toBe(-1);
        expect(type[i]).toBe(3);
      }
    }
    // Le nombre de grains de décor ne change pas le nombre d'étoiles annoncé.
    galaxy.setQuality('ultra');
    expect(galaxy.count).toBe(demo.stars.length);
  });

  it('affiche des constellations vides sans planter', () => {
    const galaxy = new Galaxy({ quality: 'haute' });
    expect(galaxy.setData({ ...demo, stars: [] })).toEqual({ count: 0, total: 0, sampled: false });
    expect(galaxy.documents).toHaveLength(20);
    galaxy.setHits([1, 2, 3]);
    galaxy.setDistances(new Map([[1, 0.2]]));
    galaxy.update(0.016, 1);
  });

  it('donne la position monde d’une étoile, null pour un passage inconnu', () => {
    const galaxy = new Galaxy({ quality: 'haute' });
    galaxy.setData(demo);
    const p = galaxy.getStarPosition(demo.stars[0].chunk_id);
    expect(p).not.toBeNull();
    expect(Number.isFinite(p.x + p.y + p.z)).toBe(true);
    expect(galaxy.getStarPosition(-1)).toBeNull();
    expect(galaxy.getDocumentCenter(demo.documents[0].id)).not.toBeNull();
  });

  it('allume le top-K par mise à jour partielle (addUpdateRange)', () => {
    const galaxy = new Galaxy({ quality: 'haute' });
    galaxy.setData(demo);
    const hit = galaxy.object3d.geometry.getAttribute('aHit');
    const spy = vi.spyOn(hit, 'addUpdateRange');
    const ids = demo.stars.slice(10, 13).map((s) => s.chunk_id);
    galaxy.setHits(ids);
    expect(spy).toHaveBeenCalledWith(0, galaxy.count);
    expect(hit.array[galaxy.layout.index.get(ids[0])]).toBe(1);
    expect(hit.array[galaxy.layout.index.get(ids[2])]).toBe(3);
    galaxy.clearHits();
    expect(hit.array[galaxy.layout.index.get(ids[0])]).toBe(0);
  });

  it('plafonne les étoiles en basse (8 000) et l’annonce', () => {
    const big = { documents: [{ id: 1, title: 'x', type: 'pdf' }], stars: [] };
    for (let i = 0; i < 9000; i++) big.stars.push({ chunk_id: i + 1, document_id: 1, position: i });
    const galaxy = new Galaxy({ quality: 'basse' });
    galaxy.setData(big);
    expect(galaxy.total).toBe(9000);
    expect(galaxy.sampled).toBe(true);
    expect(galaxy.count).toBeLessThanOrEqual(8000);
  });

  it('libère l’ancienne géométrie à chaque changement de données ou de niveau', () => {
    const galaxy = new Galaxy({ quality: 'haute' });
    const first = galaxy.object3d.geometry;
    const spy = vi.spyOn(first, 'dispose');
    galaxy.setData(demo);
    expect(spy).toHaveBeenCalledTimes(1);
    const second = galaxy.object3d.geometry;
    const spy2 = vi.spyOn(second, 'dispose');
    galaxy.setQuality('basse');
    expect(spy2).toHaveBeenCalledTimes(1);
  });

  it('dispose() libère géométrie et matériau', () => {
    const galaxy = new Galaxy({ quality: 'haute' });
    const geometry = vi.spyOn(galaxy.object3d.geometry, 'dispose');
    const material = vi.spyOn(galaxy.material, 'dispose');
    galaxy.dispose();
    expect(geometry).toHaveBeenCalled();
    expect(material).toHaveBeenCalled();
  });

  it('reste immobile en mouvement réduit (scintillement coupé)', () => {
    const galaxy = new Galaxy({ quality: 'haute', reducedMotion: true });
    expect(galaxy.material.uniforms.uTwinkle.value).toBe(0);
    galaxy.setReducedMotion(false);
    expect(galaxy.material.uniforms.uTwinkle.value).toBe(1);
  });
});

describe('Prism de lumière', () => {
  it('expose glow, pulse() et setState()', () => {
    const prism = new Prism({ quality: 'haute' });
    expect(prism.state).toBe('idle');
    prism.setState('thinking');
    expect(prism.state).toBe('thinking');
    prism.setState('inconnu');
    expect(prism.state).toBe('thinking');
    prism.glow = 3;
    expect(prism.glow).toBe(1.5);
    const before = prism.material.uniforms.uGlow.value;
    prism.pulse();
    prism.update(0.016, 1);
    expect(prism.material.uniforms.uGlow.value).toBeGreaterThan(before);
  });

  it('est un seul Points de 20 000 à 40 000 grains en haute, moins en basse, plus en ultra', () => {
    const haute = new Prism({ quality: 'haute' });
    expect(haute.points.isPoints).toBe(true);
    expect(haute.count).toBe(PARTICLE_COUNT.haute);
    expect(PARTICLE_COUNT.haute).toBeGreaterThanOrEqual(20000);
    expect(PARTICLE_COUNT.haute).toBeLessThanOrEqual(40000);
    expect(PARTICLE_COUNT.basse).toBeLessThan(PARTICLE_COUNT.haute);
    expect(PARTICLE_COUNT.ultra).toBeGreaterThan(PARTICLE_COUNT.haute);
    for (const name of ['aNormal', 'aRole', 'aSeed', 'aEdge', 'aShard', 'aCut']) {
      expect(haute.geometry.getAttribute(name).count).toBe(haute.count);
    }
    // Plus de verre, plus de transmission : un seul objet dessiné.
    let meshes = 0;
    haute.object3d.traverse((o) => {
      if (/** @type {any} */ (o).isMesh) meshes++;
    });
    expect(meshes).toBe(0);
  });

  it('change de géométrie au changement de niveau en libérant l’ancienne', () => {
    const prism = new Prism({ quality: 'haute' });
    const old = prism.geometry;
    const spy = vi.spyOn(old, 'dispose');
    prism.setQuality('basse');
    expect(spy).toHaveBeenCalledTimes(1);
    expect(prism.count).toBe(PARTICLE_COUNT.basse);
  });

  it('dispose() libère géométrie et matériau', () => {
    const prism = new Prism({ quality: 'haute' });
    const spies = [vi.spyOn(prism.geometry, 'dispose'), vi.spyOn(prism.material, 'dispose')];
    prism.dispose();
    for (const spy of spies) expect(spy).toHaveBeenCalled();
  });

  it('le pointeur écarte les grains avec un ressort ; rien en mouvement réduit ni en basse', () => {
    const camera = new PerspectiveCamera(40, 16 / 9, 0.1, 100);
    camera.position.set(0, 0, 6);
    camera.updateMatrixWorld();
    const prism = new Prism({ quality: 'haute', camera });
    expect(prism.interactive).toBe(true);
    prism.setPointer(0, 0, true);
    for (let i = 0; i < 30; i++) {
      prism.setPointer(Math.sin(i) * 0.05, 0, true);
      prism.update(1 / 60, i / 60);
    }
    const u = prism.material.uniforms;
    expect(u.uPointerStrength.value).toBeGreaterThan(0.2);
    // Pointeur projeté dans le plan du prisme (face à la caméra, à la profondeur de son centre).
    expect(u.uPointer.value.z).toBeCloseTo(0, 1);
    // Le pointeur passe sur l'interface : le ressort ramène les grains (petit rebond permis), puis s'arrête.
    prism.setPointer(0, 0, false);
    let min = Infinity;
    for (let i = 0; i < 120; i++) {
      prism.update(1 / 60, 1 + i / 60);
      min = Math.min(min, u.uPointerStrength.value);
    }
    expect(Math.abs(u.uPointerStrength.value)).toBeLessThan(0.01);
    expect(min).toBeGreaterThan(-0.3);

    const calm = new Prism({ quality: 'haute', camera, reducedMotion: true });
    calm.setPointer(0, 0, true);
    calm.update(1 / 60, 0);
    expect(calm.interactive).toBe(false);
    expect(calm.material.uniforms.uPointerStrength.value).toBe(0);
    const low = new Prism({ quality: 'basse', camera });
    low.setPointer(0, 0, true);
    low.update(1 / 60, 0);
    expect(low.material.uniforms.uPointerStrength.value).toBe(0);
  });

  it('entrée : les grains convergent en 1,4 s, tout de suite en mouvement réduit', async () => {
    const prism = new Prism({ quality: 'haute' });
    const done = prism.reveal();
    expect(prism.material.uniforms.uReveal.value).toBe(0);
    for (let t = 0; t < 1.5; t += 1 / 60) prism.update(1 / 60, t);
    await done;
    expect(prism.material.uniforms.uReveal.value).toBe(1);
    const calm = new Prism({ quality: 'haute', reducedMotion: true });
    await calm.reveal();
    expect(calm.material.uniforms.uReveal.value).toBe(1);
  });
});

describe('échantillonnage du prisme de lumière', () => {
  it('tire des grains autour de la surface arrondie, normales unitaires, mêmes grains à chaque fois', () => {
    const a = samplePrism(4000, mulberry32(7));
    const b = samplePrism(4000, mulberry32(7));
    expect(Array.from(a.position)).toEqual(Array.from(b.position));
    const { radius, height, round } = PRISM_SHAPE;
    // Halo et tube des arêtes : un peu hors de la surface, jamais plus loin que HALO_MAX (et l'écart du tube).
    const margin = round * 2 + HALO_MAX;
    let edges = 0;
    for (let i = 0; i < 4000; i++) {
      const role = a.role[i];
      const [x, y, z] = a.position.subarray(i * 3, i * 3 + 3);
      expect(Math.abs(y)).toBeLessThanOrEqual(height / 2 + margin);
      expect(Math.hypot(x, z)).toBeLessThanOrEqual(radius + margin);
      expect(a.edge[i]).toBeGreaterThanOrEqual(0);
      expect(a.edge[i]).toBeLessThanOrEqual(1);
      if (role === ROLE.surface || role === ROLE.edge) {
        const n = a.normal.subarray(i * 3, i * 3 + 3);
        expect(Math.hypot(n[0], n[1], n[2])).toBeCloseTo(1, 5);
      }
      if (role === ROLE.edge) edges++;
    }
    // Arêtes renforcées : bien plus que leur part d'aire (quelques pour cent).
    expect(edges / 4000).toBeGreaterThan(0.3);
    expect(Array.from(a.role).filter((r) => r === ROLE.beam).length).toBeGreaterThan(100);
  });

  it('dessine la forme par la densité : les grains des faces se concentrent près des arêtes', () => {
    const { edge, role } = samplePrism(20000, mulberry32(11));
    // Grains des faces : proximité de l'arête exp(-d / EDGE_FALLOFF). Gradient : beaucoup près de l'arête
    // (d < EDGE_FALLOFF), un voile épars au milieu des faces (d > 4 EDGE_FALLOFF), pas de bord net.
    let near = 0;
    let far = 0;
    let faces = 0;
    for (let i = 0; i < role.length; i++) {
      if (role[i] !== ROLE.surface) continue;
      faces++;
      if (edge[i] > Math.exp(-1)) near++;
      else if (edge[i] < Math.exp(-4)) far++;
    }
    expect(EDGE_FALLOFF).toBeGreaterThan(0);
    expect(near / faces).toBeGreaterThan(0.35);
    expect(far / faces).toBeGreaterThan(0.2);
    expect(far / faces).toBeLessThan(0.5);
  });

  it('répartit les grains en éclats de Voronoï (12 à 24), bords des coupes marqués', () => {
    const points = samplePrism(3000, mulberry32(3));
    const shards = shardPartition(points.position, 18, mulberry32(4));
    expect(new Set(Array.from(shards.shard)).size).toBe(18);
    expect(shards.centers).toHaveLength(18 * 3);
    expect(shards.spins).toHaveLength(18 * 4);
    expect(shards.drifts).toHaveLength(18 * 3);
    const cut = Array.from(shards.cut);
    expect(cut.some((c) => c > 0.5)).toBe(true);
    expect(cut.some((c) => c === 0)).toBe(true);
    // Chaque grain est dans la cellule de son centre le plus proche.
    const i = 1234;
    const p = points.position.subarray(i * 3, i * 3 + 3);
    const d = (s) =>
      Math.hypot(
        p[0] - shards.centers[s * 3],
        p[1] - shards.centers[s * 3 + 1],
        p[2] - shards.centers[s * 3 + 2],
      );
    const own = d(shards.shard[i]);
    for (let s = 0; s < 18; s++) expect(own).toBeLessThanOrEqual(d(s) + 1e-9);
  });
});
