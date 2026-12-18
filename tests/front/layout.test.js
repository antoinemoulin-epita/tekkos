import { describe, expect, it } from 'vitest';
import {
  CONSTELLATION_RADIUS,
  constellationRadius,
  constellationShape,
  documentCenter,
  dustFilaments,
  FILAMENT,
  filamentLinks,
  layoutConstellations,
  layoutDocument,
  nebulaPoints,
  ORB,
  ORBIT,
  ORBIT_NORMAL,
  orbPoints,
  orbRadius,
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
      if (kind === 'torus') {
        // Le tour de l'anneau, dans l'ordre du texte : l'angle autour de l'axe croît avec le rang.
        let previous = Math.atan2(along(offsets[0], shape.v), along(offsets[0], shape.u));
        let turn = 0;
        const angles = offsets.map((d) => {
          const a = Math.atan2(along(d, shape.v), along(d, shape.u));
          let delta = a - previous;
          if (delta > Math.PI) delta -= 2 * Math.PI;
          if (delta < -Math.PI) delta += 2 * Math.PI;
          previous = a;
          turn += delta;
          return turn;
        });
        expect(correlation(ranks, angles), kind).toBeGreaterThan(0.95);
        expect(Math.abs(angles.at(-1) - angles[0]), kind).toBeGreaterThan(Math.PI * 1.6);
      } else {
        // Formes étoilées : d'un pôle à l'autre, la hauteur sur l'axe descend avec le rang.
        expect(
          correlation(
            ranks,
            offsets.map((d) => -along(d, shape.axis)),
          ),
          kind,
        ).toBeGreaterThan(0.75);
      }
      // Les étoiles sont sur la surface : jamais au centre de la forme.
      for (const d of offsets) expect(Math.hypot(...d), kind).toBeGreaterThan(shape.radius * 0.25);
    }
    expect(seen.size).toBe(SHAPES.length);
  });

  it('tire la nébuleuse d’un document de façon reproductible, sur sa surface, normales unitaires ou nulles', () => {
    const layout = layoutConstellations(demo);
    const kinds = new Set();
    for (const doc of layout.documents) {
      kinds.add(doc.shape.kind);
      const a = nebulaPoints(doc.center, doc.shape, doc.id, 400);
      const b = nebulaPoints(doc.center, doc.shape, doc.id, 400);
      expect(Array.from(a.positions)).toEqual(Array.from(b.positions));
      expect(a.positions).toHaveLength(1200);
      let surface = 0;
      for (let i = 0; i < 400; i++) {
        const n = Math.hypot(a.normals[i * 3], a.normals[i * 3 + 1], a.normals[i * 3 + 2]);
        if (n > 0) {
          surface++;
          expect(n).toBeCloseTo(1, 5);
        }
        const p = a.positions.subarray(i * 3, i * 3 + 3);
        const d = Math.hypot(p[0] - doc.center[0], p[1] - doc.center[1], p[2] - doc.center[2]);
        expect(d).toBeLessThan(doc.shape.radius * 1.15);
      }
      // Silhouette née de la densité : presque tous les grains sur la surface (le tore : tous), un voile
      // intérieur très léger pour les autres formes.
      if (doc.shape.kind === 'torus') expect(surface).toBe(400);
      else expect(surface / 400).toBeGreaterThan(0.82);
    }
    expect(kinds.size).toBeGreaterThanOrEqual(4);
  });

  it('tire les grains uniformément en aire, même sur un ellipsoïde aplati', () => {
    // Ellipsoïde aplati le long de son axe (1 × 0,5 × 1) : les calottes |x, z| < 0,5 portent 18,5 % de l'aire
    // (intégrale de surface) ; un tirage naïf par direction (p = S·d) n'en mettrait que 13,4 %.
    const shape = {
      ...constellationShape([0, 0, 0], 1, 100),
      kind: 'ellipsoid',
      scale: [1, 0.5, 1],
      axis: [0, 1, 0],
      u: [1, 0, 0],
      v: [0, 0, 1],
      radius: 1,
    };
    const { positions, normals } = nebulaPoints([0, 0, 0], shape, 7, 20000);
    let polar = 0;
    let surface = 0;
    for (let i = 0; i < 20000; i++) {
      if (normals[i * 3 + 1] === 0 && normals[i * 3] === 0 && normals[i * 3 + 2] === 0) continue;
      surface++;
      if (Math.hypot(positions[i * 3], positions[i * 3 + 2]) < 0.5) polar++;
    }
    expect(polar / surface).toBeGreaterThan(0.165);
    expect(polar / surface).toBeLessThan(0.205);
  });

  it('ne pose jamais une nébuleuse dans une autre, et un nouveau document ne déplace personne', () => {
    for (const data of [demo, galaxy([3, 40, 7, 120, 9, 60, 200, 15, 33, 80, 5, 140])]) {
      const layout = layoutConstellations(data);
      const docs = layout.documents;
      for (let a = 0; a < docs.length; a++) {
        for (let b = a + 1; b < docs.length; b++) {
          const A = docs[a].center;
          const B = docs[b].center;
          const d = Math.hypot(A[0] - B[0], A[1] - B[1], A[2] - B[2]);
          expect(d).toBeGreaterThan(docs[a].shape.radius + docs[b].shape.radius);
        }
      }
    }
    // Sans voisins, le centre est celui du rang seul ; un document ajouté (M4) tombe au même endroit que dans
    // une disposition complète.
    expect(documentCenter(4, 0.6, [])).toEqual(documentCenter(4, 0.6));
    const before = layoutConstellations(galaxy([4, 6, 9]));
    const added = layoutDocument(
      { id: 13, type: 'pdf' },
      3,
      galaxy([0, 0, 0, 5]).stars.map((s) => ({ ...s, document_id: 13 })),
      before.documents,
    );
    const full = layoutConstellations({
      documents: [...galaxy([4, 6, 9]).documents, { id: 13, title: 'x', type: 'pdf' }],
      stars: [
        ...galaxy([4, 6, 9]).stars,
        ...galaxy([0, 0, 0, 5]).stars.map((s) => ({ ...s, document_id: 13 })),
      ],
    });
    expect(added.center).toEqual(full.documents[3].center);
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

  it('relie les nébuleuses par des filaments reproductibles qui ne traversent pas le prisme', () => {
    const layout = layoutConstellations(demo);
    const links = filamentLinks(layout.documents);
    expect(links.length).toBeGreaterThan(10);
    for (const [a, b] of links) {
      // Toujours vers un rang précédent : un document ajouté ne change pas les liens des autres.
      expect(a).toBeLessThan(b);
      const A = layout.documents[a].center;
      const B = layout.documents[b].center;
      for (let k = 0; k <= 20; k++) {
        const t = k / 20;
        const x = A[0] + (B[0] - A[0]) * t;
        const z = A[2] + (B[2] - A[2]) * t;
        expect(Math.hypot(x, z)).toBeGreaterThan(FILAMENT.clearance - 0.2);
      }
    }
    const fewer = filamentLinks(layout.documents.slice(0, 12));
    expect(links.slice(0, fewer.length)).toEqual(fewer);

    const a = dustFilaments(layout.documents, { perUnit: 100 });
    const b = dustFilaments(layout.documents, { perUnit: 100 });
    expect(Array.from(a.positions)).toEqual(Array.from(b.positions));
    expect(a.positions).toHaveLength(a.seeds.length * 3);
    expect(a.seeds.length).toBeGreaterThan(500);
    expect(a.positions.every(Number.isFinite)).toBe(true);
    // Plafond respecté (arrondi par filament).
    expect(dustFilaments(layout.documents, { perUnit: 100, cap: 300 }).seeds.length).toBeLessThanOrEqual(
      300 + links.length,
    );
    // Moins de deux documents : aucun filament.
    expect(dustFilaments(layout.documents.slice(0, 1)).seeds.length).toBe(0);
  });

  it('tire l’orbe qui englobe la scène de façon reproductible', () => {
    const radius = orbRadius(20);
    expect(radius).toBeGreaterThan(ORBIT.inner + 2);
    expect(orbRadius(80)).toBeGreaterThan(radius);
    const a = orbPoints(500, radius, mulberry32(3));
    const b = orbPoints(500, radius, mulberry32(3));
    expect(Array.from(a.positions)).toEqual(Array.from(b.positions));
    for (let i = 0; i < 500; i++) {
      const r = Math.hypot(a.positions[i * 3], a.positions[i * 3 + 1], a.positions[i * 3 + 2]);
      expect(Math.abs(r - radius)).toBeLessThan(radius * ORB.thickness * 5);
      expect(Math.hypot(a.normals[i * 3], a.normals[i * 3 + 1], a.normals[i * 3 + 2])).toBeCloseTo(1, 5);
    }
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
