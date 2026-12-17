// Objets 3D testés par leur logique, sans WebGL : création, API publique, dispose() des ressources.
import { describe, expect, it, vi } from 'vitest';
import { Galaxy } from '../../front/src/objects/Galaxy.js';
import { Prism } from '../../front/src/objects/Prism.js';
import demo from '../../front/src/lab/fixtures/demo-galaxy.json';

describe('Galaxy', () => {
  it('crée un seul Points avec les attributs attendus', () => {
    const galaxy = new Galaxy({ quality: 'haute' });
    galaxy.setData(demo);
    const geometry = galaxy.object3d.geometry;
    expect(galaxy.object3d.isPoints).toBe(true);
    for (const name of ['position', 'aType', 'aSeed', 'aSize', 'aDist', 'aHit']) {
      expect(geometry.getAttribute(name)).toBeDefined();
    }
    expect(galaxy.count).toBe(demo.stars.length);
    expect(galaxy.documents).toHaveLength(20);
    // étoiles + ancres de document + poussière (haute : 1 600)
    expect(geometry.getAttribute('position').count).toBe(demo.stars.length + 20 + 1600);
    expect(geometry.getAttribute('aDist').array[0]).toBe(1);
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

describe('Prism', () => {
  it('expose glow, pulse() et setState()', () => {
    const prism = new Prism({ quality: 'haute' });
    expect(prism.state).toBe('idle');
    prism.setState('thinking');
    expect(prism.state).toBe('thinking');
    prism.setState('inconnu');
    expect(prism.state).toBe('thinking');
    prism.glow = 3;
    expect(prism.glow).toBe(1.5);
    prism.pulse();
    prism.update(0.016, 1);
    expect(prism.core.visible).toBe(true);
  });

  it('utilise la transmission en ultra et haute, pas en basse', () => {
    const ultra = new Prism({ quality: 'ultra' });
    expect(ultra.glass.material.transmission).toBe(1);
    expect(ultra.glass.material.dispersion).toBeGreaterThan(0);
    const haute = new Prism({ quality: 'haute' });
    expect(haute.glass.material.transmission).toBe(1);
    expect(haute.glass.material.dispersion).toBe(0);
    const basse = new Prism({ quality: 'basse' });
    expect(basse.glass.material.transmission).toBe(0);
    expect(basse.glass.material.transparent).toBe(true);
  });

  it('change de matériau au changement de niveau en libérant l’ancien', () => {
    const prism = new Prism({ quality: 'haute' });
    const old = prism.glass.material;
    const spy = vi.spyOn(old, 'dispose');
    prism.setQuality('basse');
    expect(spy).toHaveBeenCalledTimes(1);
    expect(prism.glass.material).not.toBe(old);
  });

  it('dispose() libère géométrie et matériaux', () => {
    const prism = new Prism({ quality: 'haute' });
    const spies = [
      vi.spyOn(prism.geometry, 'dispose'),
      vi.spyOn(prism.glass.material, 'dispose'),
      vi.spyOn(prism.coreMaterial, 'dispose'),
    ];
    prism.dispose();
    for (const spy of spies) expect(spy).toHaveBeenCalled();
  });

  it('a une géométrie légère (moins de 2 000 triangles)', () => {
    const prism = new Prism({ quality: 'haute' });
    expect(prism.geometry.getAttribute('position').count / 3).toBeLessThan(2000);
  });
});
