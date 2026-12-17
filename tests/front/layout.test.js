import { describe, expect, it } from 'vitest';
import {
  CONSTELLATION_RADIUS,
  constellationRadius,
  documentCenter,
  dustField,
  layoutConstellations,
  nebulaPoints,
  SHELL_FLATTEN,
  SHELL_RADIUS,
  typeCode,
} from '../../front/src/world/layout.js';
import { mulberry32 } from '../../front/src/world/rng.js';
import demo from '../../front/src/lab/fixtures/demo-galaxy.json';

function galaxy(counts) {
  const documents = counts.map((_, i) => ({
    id: 10 + i,
    title: `Doc ${i}`,
    type: ['pdf', 'docx', 'txt'][i % 3],
  }));
  const stars = [];
  let chunk = 1;
  counts.forEach((n, i) => {
    for (let p = 0; p < n; p++) stars.push({ chunk_id: chunk++, document_id: 10 + i, position: p });
  });
  return { documents, stars };
}

describe('disposition des constellations', () => {
  it('place une étoile par passage', () => {
    const layout = layoutConstellations(demo);
    expect(layout.count).toBe(demo.stars.length);
    expect(layout.total).toBe(demo.stars.length);
    expect(layout.sampled).toBe(false);
    expect(layout.positions).toHaveLength(demo.stars.length * 3);
    expect(layout.documents).toHaveLength(demo.documents.length);
    expect(layout.index.size).toBe(demo.stars.length);
  });

  it('est déterministe : mêmes données, mêmes positions', () => {
    const a = layoutConstellations(demo);
    const b = layoutConstellations(structuredClone(demo));
    expect(Array.from(a.positions)).toEqual(Array.from(b.positions));
    expect(Array.from(a.seeds)).toEqual(Array.from(b.seeds));
  });

  it('ne dépend pas de l’ordre de réception des étoiles', () => {
    const data = galaxy([5, 3]);
    const shuffled = { ...data, stars: [...data.stars].reverse() };
    const a = layoutConstellations(data);
    const b = layoutConstellations(shuffled);
    const posOf = (layout, chunkId) =>
      Array.from(layout.positions.slice(layout.index.get(chunkId) * 3, layout.index.get(chunkId) * 3 + 3));
    for (const star of data.stars) expect(posOf(b, star.chunk_id)).toEqual(posOf(a, star.chunk_id));
  });

  it('ne déplace pas les constellations existantes quand un document est ajouté', () => {
    const before = layoutConstellations(galaxy([4, 6]));
    const after = layoutConstellations(galaxy([4, 6, 9]));
    expect(after.documents[0].center).toEqual(before.documents[0].center);
    expect(after.documents[1].center).toEqual(before.documents[1].center);
    expect(Array.from(after.positions.slice(0, 30))).toEqual(Array.from(before.positions.slice(0, 30)));
  });

  it('pose les centres sur la coquille (rayon 9, aplatie verticalement)', () => {
    for (let rank = 0; rank < 30; rank++) {
      const [x, y, z] = documentCenter(rank);
      expect(Math.hypot(x, y / SHELL_FLATTEN, z)).toBeCloseTo(SHELL_RADIUS, 5);
    }
  });

  it('pose les étoiles d’un document sur sa coquille aplatie, dans l’ordre du texte d’un pôle à l’autre', () => {
    const layout = layoutConstellations(galaxy([60]));
    const doc = layout.documents[0];
    const { u, v, axis, flat, radius } = doc.shape;
    expect(radius).toBeCloseTo(constellationRadius(60), 9);
    expect(radius).toBeLessThanOrEqual(CONSTELLATION_RADIUS.max);
    const heights = [];
    for (let i = 0; i < layout.count; i++) {
      const d = [0, 1, 2].map((k) => layout.positions[i * 3 + k] - doc.center[k]);
      const dot = (w) => d[0] * w[0] + d[1] * w[1] + d[2] * w[2];
      // Rayon dans le repère de la coquille (hauteur ramenée par l'aplatissement) : R à 10 % près.
      const r = Math.hypot(dot(u), dot(axis) / flat, dot(v));
      expect(r / radius).toBeGreaterThan(0.88);
      expect(r / radius).toBeLessThan(1.12);
      heights.push(dot(axis));
    }
    // Premier passage près d'un pôle, dernier près de l'autre.
    expect(heights[0]).toBeGreaterThan(0);
    expect(heights.at(-1)).toBeLessThan(0);
  });

  it('tire la nébuleuse d’un document de façon reproductible, normales unitaires sur la coquille', () => {
    const doc = layoutConstellations(galaxy([30])).documents[0];
    const a = nebulaPoints(doc.center, doc.shape, doc.id, 400);
    const b = nebulaPoints(doc.center, doc.shape, doc.id, 400);
    expect(Array.from(a.positions)).toEqual(Array.from(b.positions));
    expect(a.positions).toHaveLength(1200);
    let shell = 0;
    for (let i = 0; i < 400; i++) {
      const n = Math.hypot(a.normals[i * 3], a.normals[i * 3 + 1], a.normals[i * 3 + 2]);
      if (n > 0) {
        shell++;
        expect(n).toBeCloseTo(1, 5);
      }
    }
    expect(shell / 400).toBeGreaterThan(0.7);
  });

  it('ignore les étoiles d’un document inconnu', () => {
    const data = galaxy([3]);
    data.stars.push({ chunk_id: 999, document_id: 404, position: 0 });
    const layout = layoutConstellations(data);
    expect(layout.count).toBe(3);
    expect(layout.index.has(999)).toBe(false);
  });

  it('accepte une galaxie sans étoiles (list_chunk_refs absente) et une réponse vide', () => {
    const empty = layoutConstellations({ documents: demo.documents, stars: [] });
    expect(empty.count).toBe(0);
    expect(empty.documents).toHaveLength(20);
    expect(empty.documents.every((d) => d.stars === 0)).toBe(true);
    expect(layoutConstellations(null).count).toBe(0);
  });

  it('échantillonne régulièrement au-delà du plafond, sans changer les positions gardées', () => {
    const full = layoutConstellations(demo);
    const capped = layoutConstellations(demo, { maxStars: 500 });
    expect(capped.sampled).toBe(true);
    expect(capped.total).toBe(demo.stars.length);
    expect(capped.count).toBeGreaterThanOrEqual(499);
    expect(capped.count).toBeLessThanOrEqual(500);
    const chunkId = capped.chunkIds[17];
    const i = capped.index.get(chunkId);
    const j = full.index.get(chunkId);
    expect(Array.from(capped.positions.slice(i * 3, i * 3 + 3))).toEqual(
      Array.from(full.positions.slice(j * 3, j * 3 + 3)),
    );
  });

  it('code les types de document', () => {
    expect(typeCode('pdf')).toBe(0);
    expect(typeCode('docx')).toBe(1);
    expect(typeCode('txt')).toBe(2);
    expect(typeCode('inconnu')).toBe(2);
  });

  it('tire la poussière de fond de façon reproductible', () => {
    const a = dustField(50, mulberry32(3));
    const b = dustField(50, mulberry32(3));
    expect(Array.from(a.positions)).toEqual(Array.from(b.positions));
    expect(a.positions).toHaveLength(150);
  });
});

describe('fixtures de démonstration', () => {
  it('contiennent 20 documents annoncés comme exemple et environ 1 500 passages', () => {
    expect(demo.example).toBe(true);
    expect(demo.documents).toHaveLength(20);
    expect(demo.documents.every((d) => d.title.startsWith('Exemple'))).toBe(true);
    expect(demo.stars.length).toBeGreaterThanOrEqual(1400);
    expect(demo.stars.length).toBeLessThanOrEqual(1600);
    expect(new Set(demo.documents.map((d) => d.type))).toEqual(new Set(['pdf', 'docx', 'txt']));
  });
});
