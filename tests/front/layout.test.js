import { describe, expect, it } from 'vitest';
import {
  CONSTELLATION_RADIUS,
  constellationRadius,
  constellationShape,
  documentCenter,
  dustField,
  layoutConstellations,
  nebulaPoints,
  ORBIT,
  ORBIT_NORMAL,
  SHAPES,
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

  it('pose les centres dans un disque épais autour du prisme, sans jamais le traverser', () => {
    const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
    for (let rank = 0; rank < 80; rank++) {
      for (const radius of [0, constellationRadius(6), CONSTELLATION_RADIUS.max]) {
        const center = documentCenter(rank, radius);
        // Hors du plan : au plus la demi-épaisseur du disque.
        expect(Math.abs(dot(center, ORBIT_NORMAL))).toBeLessThanOrEqual(ORBIT.thickness + 1e-9);
        // Le prisme (rayon hors tout 1, demi-hauteur 1,3) reste dégagé : la constellation ne le touche pas.
        const axial = Math.hypot(center[0], center[2]) - 1;
        const vertical = Math.abs(center[1]) - 1.3;
        const gap = vertical > 0 ? Math.hypot(Math.max(0, axial), vertical) : axial;
        expect(gap - radius).toBeGreaterThan(0.3);
      }
    }
    // Le centre ne dépend que du rang et de la taille du document : mêmes valeurs à chaque appel.
    expect(documentCenter(7, 0.8)).toEqual(documentCenter(7, 0.8));
  });

  it('donne à chaque document sa forme, son orientation et une taille qui suit √n', () => {
    const layout = layoutConstellations(demo);
    const kinds = new Set(layout.documents.map((d) => d.shape.kind));
    // Variété réelle sur les 20 documents d'exemple : au moins quatre formes.
    expect(kinds.size).toBeGreaterThanOrEqual(4);
    for (const kind of kinds) expect(SHAPES).toContain(kind);
    // Orientations différentes : les axes ne sont pas tous parallèles.
    const axes = layout.documents.map((d) => d.shape.axis);
    const aligned = axes.filter(
      (a) => Math.abs(a[0] * axes[0][0] + a[1] * axes[0][1] + a[2] * axes[0][2]) > 0.95,
    );
    expect(aligned.length).toBeLessThan(axes.length / 2);
    // Taille : croissante avec le nombre de passages, du simple au triple sur les exemples.
    const sorted = [...layout.documents].sort((a, b) => a.stars - b.stars);
    for (let i = 1; i < sorted.length; i++) {
      expect(sorted[i].shape.radius).toBeGreaterThanOrEqual(sorted[i - 1].shape.radius);
    }
    expect(sorted.at(-1).shape.radius / sorted[0].shape.radius).toBeGreaterThan(2.5);
    // Densité de poussière propre à chaque document.
    expect(new Set(layout.documents.map((d) => d.shape.density.toFixed(3))).size).toBeGreaterThan(10);
    // Même forme à chaque visite.
    expect(constellationShape([0, 0, 0], 103, 196)).toEqual(constellationShape([0, 0, 0], 103, 196));
  });

  it('pose les étoiles d’un document dans sa forme, dans l’ordre du texte', () => {
    /** Corrélation de Pearson entre deux suites. */
    const correlation = (xs, ys) => {
      const mean = (v) => v.reduce((a, b) => a + b, 0) / v.length;
      const mx = mean(xs);
      const my = mean(ys);
      let sxy = 0;
      let sxx = 0;
      let syy = 0;
      xs.forEach((x, i) => {
        sxy += (x - mx) * (ys[i] - my);
        sxx += (x - mx) ** 2;
        syy += (ys[i] - my) ** 2;
      });
      return sxy / Math.sqrt(sxx * syy);
    };
    // Un document de 60 passages de chaque forme : ids choisis jusqu'à couvrir les cinq formes.
    const seen = new Set();
    for (let id = 1; id < 400 && seen.size < SHAPES.length; id++) {
      const kind = constellationShape([0, 0, 0], id, 60).kind;
      if (seen.has(kind)) continue;
      seen.add(kind);
      const data = {
        documents: [{ id, title: 'Doc', type: 'pdf' }],
        stars: Array.from({ length: 60 }, (_, p) => ({
          chunk_id: id * 1000 + p,
          document_id: id,
          position: p,
        })),
      };
      const layout = layoutConstellations(data);
      const { center, shape } = layout.documents[0];
      const offsets = Array.from({ length: layout.count }, (_, i) =>
        [0, 1, 2].map((k) => layout.positions[i * 3 + k] - center[k]),
      );
      for (const d of offsets) expect(Math.hypot(...d), kind).toBeLessThan(shape.radius * 1.3);
      const ranks = offsets.map((_, i) => i);
      const along = (d, w) => d[0] * w[0] + d[1] * w[1] + d[2] * w[2];
      if (kind === 'shell' || kind === 'cloud') {
        // D'un pôle à l'autre : la hauteur sur l'axe descend avec le rang.
        expect(
          correlation(
            ranks,
            offsets.map((d) => -along(d, shape.axis)),
          ),
          kind,
        ).toBeGreaterThan(0.75);
      } else if (kind === 'disc' || kind === 'spiral') {
        // Du centre vers le bord.
        expect(
          correlation(
            ranks,
            offsets.map((d) => Math.hypot(...d)),
          ),
          kind,
        ).toBeGreaterThan(0.75);
      } else {
        // Anneau : le tour, deux passages voisins sont proches (chemin continu).
        let step = 0;
        let spread = 0;
        offsets.forEach((d, i) => {
          if (i > 0) step += Math.hypot(...d.map((v, k) => v - offsets[i - 1][k]));
          spread += Math.hypot(...d.map((v, k) => v - offsets[(i * 37 + 11) % offsets.length][k]));
        });
        expect(step / (offsets.length - 1)).toBeLessThan((spread / offsets.length) * 0.4);
      }
    }
    expect(seen.size).toBe(SHAPES.length);
  });

  it('tire la nébuleuse d’un document de façon reproductible, normales unitaires ou nulles', () => {
    for (const id of [101, 103, 108, 111, 114]) {
      const doc = layoutConstellations(demo).documents.find((d) => d.id === id);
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
        const p = a.positions.subarray(i * 3, i * 3 + 3);
        const d = Math.hypot(p[0] - doc.center[0], p[1] - doc.center[1], p[2] - doc.center[2]);
        expect(d).toBeLessThan(doc.shape.radius * 1.4);
      }
      // Surfaces (coquille, anneau) : grains avec normale ; volumes (disque, spirale, nuage) : sans.
      if (doc.shape.kind === 'shell') expect(shell / 400).toBeGreaterThan(0.7);
      if (doc.shape.kind === 'ring') expect(shell).toBe(400);
      if (['disc', 'spiral', 'cloud'].includes(doc.shape.kind)) expect(shell).toBe(0);
    }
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
