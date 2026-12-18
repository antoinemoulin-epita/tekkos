import { describe, expect, it } from 'vitest';
import {
  bandPoints,
  bandWiden,
  HALO,
  haloPoints,
  layoutRing,
  ORB,
  orbPoints,
  RING,
  RING_NORMAL,
  RING_X,
  RING_Z,
  ringPoint,
  ringSegments,
  tiltPoint,
  typeCode,
  waveLift,
  WIDEN,
} from '../../front/src/world/layout.js';
import { mulberry32 } from '../../front/src/world/rng.js';
import demo from '../../front/src/lab/fixtures/demo-galaxy.json';

const TAU = Math.PI * 2;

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

const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const EX = tiltPoint(1, 0, 0);
const EZ = tiltPoint(0, 0, 1);

/** Angle d'un point dans le plan de l'anneau. */
const angle = (p) => Math.atan2(dot(p, EZ), dot(p, EX));

/** Abscisse d'un point sur l'anneau (radians depuis RING.start, dans le sens du texte), entre 0 et 2π. */
function abscissa(p) {
  return (((RING.start - angle(p)) % TAU) + TAU) % TAU;
}

/** Écart d'un point à la ligne médiane ondulée de la ceinture, en travers (le long de la normale). */
const across = (p) => dot(p, RING_NORMAL) - waveLift(angle(p));

/** Position d'une étoile de la disposition. */
function starAt(layout, chunkId) {
  const i = layout.index.get(chunkId);
  return Array.from(layout.positions.slice(i * 3, i * 3 + 3));
}

describe('disposition en anneau', () => {
  it('place une étoile par passage', () => {
    const layout = layoutRing(demo);
    expect(layout.count).toBe(demo.stars.length);
    expect(layout.total).toBe(demo.stars.length);
    expect(layout.sampled).toBe(false);
    expect(layout.positions).toHaveLength(demo.stars.length * 3);
    expect(layout.documents).toHaveLength(demo.documents.length);
    expect(layout.index.size).toBe(demo.stars.length);
  });

  it('est déterministe : mêmes données, mêmes positions', () => {
    const a = layoutRing(demo);
    const b = layoutRing(structuredClone(demo));
    expect(Array.from(a.positions)).toEqual(Array.from(b.positions));
    expect(Array.from(a.seeds)).toEqual(Array.from(b.seeds));
  });

  it('ne dépend pas de l’ordre de réception des étoiles ni des documents', () => {
    const data = galaxy([5, 3, 8]);
    const shuffled = { documents: [...data.documents].reverse(), stars: [...data.stars].reverse() };
    const a = layoutRing(data);
    const b = layoutRing(shuffled);
    for (const star of data.stars) expect(starAt(b, star.chunk_id)).toEqual(starAt(a, star.chunk_id));
  });

  it('découpe l’anneau en un segment par document, de longueur proportionnelle à n + 1', () => {
    const counts = [4, 40, 0, 120];
    const segments = ringSegments(counts);
    expect(segments).toHaveLength(4);
    // Tour complet : segments et espaces égaux couvrent exactement 2π.
    const gap = segments[1].start - (segments[0].start + segments[0].span);
    expect(gap).toBeGreaterThan(0);
    expect(gap).toBeLessThanOrEqual(RING.gap + 1e-12);
    for (let k = 1; k < 4; k++) {
      expect(segments[k].start - (segments[k - 1].start + segments[k - 1].span)).toBeCloseTo(gap, 12);
    }
    const last = segments[3];
    expect(last.start + last.span + gap / 2).toBeCloseTo(TAU, 10);
    expect(segments[0].start).toBeCloseTo(gap / 2, 12);
    // Longueurs proportionnelles à n + 1 (un document vide garde un petit segment).
    expect(segments[1].span / segments[0].span).toBeCloseTo(41 / 5, 9);
    expect(segments[3].span / segments[2].span).toBeCloseTo(121, 9);
    // Beaucoup de documents : les espaces prennent au plus RING.gapShare du tour.
    const many = ringSegments(new Array(200).fill(10));
    const spans = many.reduce((sum, s) => sum + s.span, 0);
    expect(TAU - spans).toBeLessThanOrEqual(TAU * RING.gapShare + 1e-9);
    expect(ringSegments([])).toEqual([]);
  });

  it('pose chaque document sur son segment, centre au milieu, dans l’ordre des id', () => {
    const layout = layoutRing(demo);
    const segments = ringSegments(layout.documents.map((d) => d.stars));
    const ids = layout.documents.map((d) => d.id);
    expect(ids).toEqual([...ids].sort((a, b) => a - b));
    layout.documents.forEach((doc, k) => {
      expect(doc.start).toBeCloseTo(segments[k].start, 12);
      expect(doc.span).toBeCloseTo(segments[k].span, 12);
      // Centre : milieu du segment, sur la ligne médiane ondulée de la ceinture, à RING.radius du centre.
      expect(Math.hypot(...doc.center)).toBeCloseTo(RING.radius, 9);
      expect(across(doc.center)).toBeCloseTo(0, 9);
      expect(abscissa(doc.center)).toBeCloseTo(doc.start + doc.span / 2, 6);
    });
  });

  it('pose les étoiles d’un document le long de son segment, dans l’ordre du texte', () => {
    const layout = layoutRing(demo);
    const widen = bandWiden(layout.total);
    for (const doc of layout.documents) {
      const stars = demo.stars
        .filter((s) => s.document_id === doc.id)
        .sort((a, b) => a.position - b.position || a.chunk_id - b.chunk_id);
      let previous = -Infinity;
      for (const star of stars) {
        const p = starAt(layout, star.chunk_id);
        // Dans la ceinture : posée sur la surface de l'orbe (à peine gonflée), près de la ligne médiane.
        expect(Math.abs(Math.hypot(p[0], p[1], p[2]) - RING.radius)).toBeLessThan(RING.spread * widen * 2.7);
        expect(Math.abs(across(p))).toBeLessThan(RING.lift * widen * 2.7);
        expect(Math.hypot(...p)).toBeGreaterThan(ORB.radius * 0.98);
        expect(Math.hypot(...p)).toBeLessThan(ORB.radius * 1.03);
        // Dans le segment de son document, abscisse croissante avec la position dans le texte.
        const s = abscissa(p);
        expect(s).toBeGreaterThanOrEqual(doc.start - 1e-9);
        expect(s).toBeLessThanOrEqual(doc.start + doc.span + 1e-9);
        expect(s).toBeGreaterThan(previous);
        previous = s;
      }
    }
  });

  it('un nouveau document (id plus grand) prend le dernier segment ; les autres se resserrent', () => {
    const before = layoutRing(galaxy([4, 6]));
    const after = layoutRing(galaxy([4, 6, 9]));
    expect(after.documents[2].start).toBeGreaterThan(after.documents[1].start + after.documents[1].span);
    // Les autres documents gardent leur ordre et leur part relative ; ils glissent le long de l'anneau
    // (Galaxy anime la transition), sans changer de place relative.
    expect(after.documents[0].start).toBeLessThanOrEqual(before.documents[0].start + 1e-12);
    expect(after.documents[1].span / after.documents[0].span).toBeCloseTo(
      before.documents[1].span / before.documents[0].span,
      9,
    );
    expect(abscissa(after.documents[1].center)).toBeLessThan(abscissa(before.documents[1].center));
    // Une grande galaxie bouge à peine : un document de 42 passages déplace les autres de quelques degrés.
    const big = layoutRing(demo);
    const more = layoutRing({
      documents: [...demo.documents, { id: 999, title: 'Nouveau', type: 'pdf' }],
      stars: [
        ...demo.stars,
        ...Array.from({ length: 42 }, (_, p) => ({ chunk_id: 900000 + p, document_id: 999, position: p })),
      ],
    });
    const moved = Math.abs(abscissa(more.documents[10].center) - abscissa(big.documents[10].center));
    expect(moved).toBeLessThan(0.15);
  });

  it('ignore les étoiles d’un document inconnu', () => {
    const data = galaxy([3]);
    data.stars.push({ chunk_id: 999, document_id: 404, position: 0 });
    const layout = layoutRing(data);
    expect(layout.count).toBe(3);
    expect(layout.index.has(999)).toBe(false);
  });

  it('accepte une galaxie sans étoiles (list_chunk_refs absente) et une réponse vide', () => {
    const empty = layoutRing({ documents: demo.documents, stars: [] });
    expect(empty.count).toBe(0);
    expect(empty.documents).toHaveLength(20);
    expect(empty.documents.every((d) => d.stars === 0)).toBe(true);
    // Segments égaux.
    expect(empty.documents[7].span).toBeCloseTo(empty.documents[0].span, 12);
    expect(layoutRing(null).count).toBe(0);
  });

  it('échantillonne régulièrement au-delà du plafond, sans changer les positions gardées', () => {
    const full = layoutRing(demo);
    const capped = layoutRing(demo, { maxStars: 500 });
    expect(capped.sampled).toBe(true);
    expect(capped.total).toBe(demo.stars.length);
    expect(capped.count).toBeGreaterThanOrEqual(499);
    expect(capped.count).toBeLessThanOrEqual(500);
    const chunkId = capped.chunkIds[17];
    expect(starAt(capped, chunkId)).toEqual(starAt(full, chunkId));
  });

  it('élargit un peu la bande des grandes galaxies', () => {
    expect(bandWiden(10)).toBe(1);
    expect(bandWiden(WIDEN.ref)).toBe(1);
    expect(bandWiden(WIDEN.ref * 2)).toBeCloseTo(Math.SQRT2, 9);
    expect(bandWiden(1e6)).toBe(WIDEN.max);
  });

  it('code les types de document', () => {
    expect(typeCode('pdf')).toBe(0);
    expect(typeCode('docx')).toBe(1);
    expect(typeCode('txt')).toBe(2);
    expect(typeCode('inconnu')).toBe(2);
  });

  it('incline l’anneau une fois pour toutes (repère orthonormé)', () => {
    expect(Math.hypot(...RING_NORMAL)).toBeCloseTo(1, 12);
    expect(dot(EX, RING_NORMAL)).toBeCloseTo(0, 12);
    expect(dot(EZ, RING_NORMAL)).toBeCloseTo(0, 12);
    expect(Array.from(RING_X)).toEqual(EX);
    expect(Array.from(RING_Z)).toEqual(EZ);
    // Vu de l'accueil (+z, un peu au-dessus), l'anneau est une bande fine qui monte vers la droite.
    expect(RING_NORMAL[1]).toBeGreaterThan(0.8);
    expect(RING_NORMAL[0]).toBeLessThan(0);
    const p = ringPoint(1.2, RING.radius, 0);
    expect(Math.hypot(...p)).toBeCloseTo(RING.radius, 12);
  });

  it('pose la ceinture sur la sphère : ligne médiane ondulée, points à la distance voulue du centre', () => {
    // Ceinture de l'orbe lui-même, à peine gonflée.
    expect(RING.radius).toBeGreaterThan(ORB.radius);
    expect(RING.radius).toBeLessThan(ORB.radius * 1.03);
    // Ondulation douce, périodique sur le tour (nombre entier d'ondulations), d'amplitude RING.wave.
    expect(Number.isInteger(RING.waveFreq)).toBe(true);
    expect(waveLift(0.7 + TAU)).toBeCloseTo(waveLift(0.7), 12);
    let max = 0;
    for (let k = 0; k < 360; k++) max = Math.max(max, Math.abs(waveLift((k / 360) * TAU)));
    expect(max).toBeCloseTo(RING.wave, 3);
    expect(RING.wave).toBeLessThan(RING.radius * 0.05);
    // Un point écarté de la ligne médiane reste sur la sphère de rayon `radial` : la ceinture épouse la courbure.
    for (const s of [0, 1.1, 2.5, 4.2]) {
      for (const offset of [-0.2, 0, 0.15]) {
        const p = ringPoint(s, 3, offset);
        expect(Math.hypot(...p)).toBeCloseTo(3, 9);
        expect(across(p)).toBeCloseTo(offset, 9);
        expect(abscissa(p)).toBeCloseTo(s, 9);
      }
    }
  });

  it('tire l’orbe, le halo et la bande de décor de façon reproductible', () => {
    const a = orbPoints(500, mulberry32(3));
    const b = orbPoints(500, mulberry32(3));
    expect(Array.from(a.positions)).toEqual(Array.from(b.positions));
    for (let i = 0; i < 500; i++) {
      const r = Math.hypot(a.positions[i * 3], a.positions[i * 3 + 1], a.positions[i * 3 + 2]);
      expect(Math.abs(r - ORB.radius)).toBeLessThan(ORB.radius * ORB.thickness * 5);
    }
    const halo = haloPoints(800, mulberry32(4));
    let near = 0;
    for (let i = 0; i < 800; i++) {
      const r = Math.hypot(halo.positions[i * 3], halo.positions[i * 3 + 1], halo.positions[i * 3 + 2]);
      expect(r).toBeGreaterThanOrEqual(ORB.radius * HALO.inner - 1e-5);
      expect(r).toBeLessThanOrEqual(ORB.radius * (HALO.inner + HALO.max) + 1e-5);
      if (r < ORB.radius * (HALO.inner + HALO.reach)) near++;
    }
    // Clairsemé et plus dense près de la surface.
    expect(near / 800).toBeGreaterThan(0.5);
    const band = bandPoints(2000, mulberry32(5));
    expect(Array.from(band.positions)).toEqual(Array.from(bandPoints(2000, mulberry32(5)).positions));
    let around = 0;
    let onLine = 0;
    for (let i = 0; i < 2000; i++) {
      const p = Array.from(band.positions.subarray(i * 3, i * 3 + 3));
      if (Math.abs(Math.hypot(p[0], p[1], p[2]) - RING.radius) < RING.decorSpread * 2) around++;
      // Autour de la ligne médiane ondulée (le shader garde l'ondulation quand les grains coulent).
      if (Math.abs(across(p)) < RING.decorLift * 2) onLine++;
    }
    expect(around / 2000).toBeGreaterThan(0.9);
    expect(onLine / 2000).toBeGreaterThan(0.9);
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
