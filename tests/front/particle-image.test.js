// ParticleImage et ses calculs purs (particle-grid.js), sans WebGL : grille, globe, cibles, ressort, page
// nette, mouvement réduit, libération des ressources.
import { describe, expect, it, vi } from 'vitest';
import { CustomBlending, OneFactor, OneMinusSrcAlphaFactor, Object3D, PerspectiveCamera } from 'three';
import {
  assignTargets,
  buildGrid,
  fibonacciSphere,
  gridSize,
  MAX_PARTICLES,
  pixelInk,
  waveReach,
} from '../../front/src/objects/particle-grid.js';
import {
  COLUMNS,
  HISTORY_LENGTH,
  HISTORY_STEP,
  occlusionRatio,
  ParticleImage,
} from '../../front/src/objects/ParticleImage.js';
import { defaultViewport } from '../../front/src/world/screen.js';

/**
 * Pixels d'une petite « page » : papier blanc, une ligne d'encre noire sur la deuxième ligne.
 * @param {number} columns
 * @param {number} rows
 */
function page(columns, rows) {
  const rgba = new Uint8ClampedArray(columns * rows * 4).fill(255);
  for (let c = 1; c < columns - 1; c++) {
    const o = (columns + c) * 4;
    rgba[o] = 0;
    rgba[o + 1] = 0;
    rgba[o + 2] = 0;
  }
  return rgba;
}

/** Objet prêt à l'emploi, avec une caméra et une grille de 20 × 28. */
function make(options = {}) {
  const camera = new PerspectiveCamera(40, 16 / 9, 0.1, 100);
  camera.position.set(0, 0, 10);
  camera.updateMatrixWorld();
  const image = new ParticleImage({ quality: 'haute', camera, viewport: defaultViewport(), ...options });
  image.setGrid(buildGrid(page(20, 28), 20, 28));
  return image;
}

/** Avance l'objet de `seconds` par images de 1/60 s (comme la boucle). */
function play(image, seconds) {
  for (let i = 0; i < Math.round(seconds * 60); i++) image.update(1 / 60, 0);
}

describe('particle-grid', () => {
  it('dimensionne la grille selon le rapport de l’image, plafond compris', () => {
    expect(gridSize(1000, 1414, 200)).toEqual({ columns: 200, rows: 283 });
    expect(gridSize(1200, 100, 300)).toEqual({ columns: 300, rows: 25 });
    const big = gridSize(1000, 1414, 2000);
    expect(big.columns * big.rows).toBeLessThanOrEqual(MAX_PARTICLES);
    expect(big.rows / big.columns).toBeCloseTo(1.414, 1);
    // Niveaux : 200 colonnes en haute (environ 56 000 particules pour une page A4).
    expect(COLUMNS).toMatchObject({ ultra: 260, haute: 200, basse: 120 });
    const a4 = gridSize(1000, 1414, COLUMNS.haute);
    expect(a4.columns * a4.rows).toBeGreaterThan(55000);
    expect(a4.columns * a4.rows).toBeLessThan(58000);
  });

  it('lit l’encre d’un pixel : papier 0, noir 1, seuil du papier', () => {
    expect(pixelInk(255, 255, 255, 0.06)).toBe(0);
    expect(pixelInk(0, 0, 0, 0.06)).toBe(1);
    expect(pixelInk(247, 243, 234, 0.06)).toBe(0);
    // Trait fin moyenné par la grille (gris moyen) : plein grâce au seuil haut.
    expect(pixelInk(60, 60, 60, 0.06, 0.72)).toBe(1);
    expect(pixelInk(160, 160, 160, 0.06, 0.72)).toBeGreaterThan(0.4);
  });

  it('pose une particule par case, dans l’ordre de lecture, avec la couleur de son pixel', () => {
    const grid = buildGrid(page(20, 28), 20, 28);
    expect(grid.count).toBe(560);
    expect(grid.aspect).toBeCloseTo(1.4, 6);
    // Première case : en haut à gauche ; dernière : en bas à droite.
    expect(grid.positions[0]).toBeCloseTo(-0.5 + 0.5 / 20, 6);
    expect(grid.positions[1]).toBeCloseTo(0.7 - 0.7 / 28, 6);
    expect(grid.positions[559 * 3]).toBeCloseTo(0.5 - 0.5 / 20, 6);
    expect(grid.positions[559 * 3 + 1]).toBeCloseTo(-0.7 + 0.7 / 28, 6);
    // Ligne d'encre : deuxième ligne, colonnes 1 à 18.
    expect(Array.from(grid.colors.slice(21 * 4, 21 * 4 + 4))).toEqual([0, 0, 0, 255]);
    expect(grid.ink[21]).toBe(1);
    expect(grid.ink[0]).toBe(0);
    // Graines reproductibles.
    expect(buildGrid(page(20, 28), 20, 28).seeds).toEqual(grid.seeds);
  });

  it('ne garde que l’encre pour un texte court (skipBlank)', () => {
    const grid = buildGrid(page(20, 28), 20, 28, { skipBlank: true });
    expect(grid.count).toBe(18);
    for (let i = 0; i < grid.count; i++) expect(grid.ink[i]).toBe(1);
    // Les graines des cases gardées sont celles de la grille complète.
    const full = buildGrid(page(20, 28), 20, 28);
    expect(grid.seeds[0]).toBe(full.seeds[21]);
  });

  it('tire un globe en spirale de Fibonacci : rayon, pôles, centre, densité régulière', () => {
    const points = fibonacciSphere(2000, { radius: 3, center: [1, 2, 3] });
    expect(points).toHaveLength(6000);
    let mean = [0, 0, 0];
    for (let i = 0; i < 2000; i++) {
      const x = points[i * 3] - 1;
      const y = points[i * 3 + 1] - 2;
      const z = points[i * 3 + 2] - 3;
      expect(Math.hypot(x, y, z)).toBeCloseTo(3, 5);
      mean = [mean[0] + x, mean[1] + y, mean[2] + z];
    }
    // Indice 0 au pôle haut, dernier au pôle bas ; moyenne au centre (répartition uniforme).
    expect(points[1] - 2).toBeGreaterThan(2.99);
    expect(points[1999 * 3 + 1] - 2).toBeLessThan(-2.99);
    for (const m of mean) expect(Math.abs(m / 2000)).toBeLessThan(0.01);
    // Inclinaison : le pôle haut bascule, le rayon reste.
    const tilted = fibonacciSphere(10, { tilt: [0.5, 0.3] });
    expect(tilted[1]).toBeLessThan(0.999);
    expect(Math.hypot(tilted[0], tilted[1], tilted[2])).toBeCloseTo(1, 5);
  });

  it('répartit les particules sur les cibles par indice ou dans l’ordre de lecture', () => {
    const targets = new Float32Array([0, 0, 0, 10, 0, 0, 20, 0, 0]);
    const byIndex = assignTargets(6, targets);
    expect(Array.from(byIndex.filter((_, i) => i % 3 === 0))).toEqual([0, 10, 20, 0, 10, 20]);
    const reading = assignTargets(6, targets, { assign: 'reading' });
    expect(Array.from(reading.filter((_, i) => i % 3 === 0))).toEqual([0, 0, 10, 10, 20, 20]);
    const cloud = assignTargets(300, targets, { assign: 'reading', jitter: 0.5 });
    for (let i = 0; i < 300; i++) {
      const t = Math.min(2, Math.floor((i * 3) / 300));
      const d = Math.hypot(cloud[i * 3] - t * 10, cloud[i * 3 + 1], cloud[i * 3 + 2]);
      expect(d).toBeLessThanOrEqual(0.5 + 1e-6);
    }
    expect(assignTargets(4, new Float32Array(0))).toEqual(new Float32Array(12));
  });

  it('normalise la vague par le coin le plus loin', () => {
    expect(waveReach(0.5, 0, 1.4)).toBeCloseTo(Math.hypot(0.5, 1.4), 6);
    expect(waveReach(0, 0.5, 1)).toBeCloseTo(Math.hypot(1, 0.5), 6);
  });
});

describe('ParticleImage', () => {
  it('dessine toutes les particules en un seul Points (plus la page nette, cachée)', () => {
    const image = make();
    expect(image.active).toBe(true);
    expect(image.count).toBe(560);
    expect(image.points.isPoints).toBe(true);
    const geometry = image.points.geometry;
    for (const name of ['position', 'aColor', 'aSeed', 'aTarget'])
      expect(geometry.getAttribute(name)).toBeDefined();
    expect(geometry.getAttribute('aColor').normalized).toBe(true);
    expect(image.crisp.visible).toBe(false);
    expect(image.object3d.children).toHaveLength(2);
    expect(image.material.uniforms.uHistory.value).toHaveLength(HISTORY_LENGTH);
    expect(HISTORY_LENGTH * HISTORY_STEP).toBeGreaterThan(0.75);
  });

  it('coule vers les cibles avec le ressort et résout la promesse quand tout est posé', async () => {
    const image = make();
    const space = new Object3D();
    image.setTargets(fibonacciSphere(image.count, { radius: 2 }), { space, light: true });
    expect(image.material.uniforms.uTargetLight.value).toBe(1);
    const done = vi.fn();
    image.formTargets().then(done);
    play(image, 0.3);
    expect(image.morph).toBeGreaterThan(0);
    expect(image.morph).toBeLessThan(1.2);
    // La vague : l'historique garde des valeurs plus anciennes (plus petites) que la valeur courante.
    const history = image.material.uniforms.uHistory.value;
    expect(history[0]).toBeCloseTo(image.morph, 6);
    expect(history[20]).toBeLessThan(history[0]);
    // Dépassement léger, puis repos exact.
    let max = 0;
    for (let i = 0; i < 180; i++) {
      image.update(1 / 60, 0);
      max = Math.max(max, image.morph);
    }
    expect(max).toBeGreaterThan(1);
    expect(max).toBeLessThan(1.1);
    play(image, 2);
    await Promise.resolve();
    expect(image.morph).toBe(1);
    expect(image.settled).toBe(true);
    expect(done).toHaveBeenCalledWith(true);
  });

  it('résout par false une formation interrompue, et l’affectation de morph pose tout sans mouvement', async () => {
    const image = make();
    image.setTargets(fibonacciSphere(image.count), {});
    const first = image.formTargets();
    play(image, 0.2);
    const second = image.formImage();
    await expect(first).resolves.toBe(false);
    image.morph = 0.5;
    await expect(second).resolves.toBe(false);
    expect(image.morph).toBe(0.5);
    expect(Array.from(image.material.uniforms.uHistory.value).every((v) => v === 0.5)).toBe(true);
  });

  it('donne le même état à un instant donné, quelle que soit la cadence (advance et update)', () => {
    const a = make();
    const b = make();
    for (const image of [a, b]) {
      image.setTargets(fibonacciSphere(image.count), {});
      void image.formTargets();
    }
    a.advance(0.75);
    for (let i = 0; i < 108; i++) b.update(1 / 144, 0);
    expect(Math.abs(a.morph - b.morph)).toBeLessThan(1e-2);
    const ha = a.material.uniforms.uHistory.value;
    const hb = b.material.uniforms.uHistory.value;
    for (let j = 0; j < HISTORY_LENGTH; j += 8) expect(Math.abs(ha[j] - hb[j])).toBeLessThan(2e-2);
  });

  it('montre la page nette seulement quand l’image est posée', () => {
    const image = make();
    image.texture = /** @type {any} */ ({ dispose() {} });
    image.showCrisp(true);
    play(image, 1.5);
    expect(image.crispness).toBeGreaterThan(0.95);
    expect(image.crisp.visible).toBe(true);
    // Les particules s'effacent sous la page nette.
    expect(image.material.uniforms.uParticleAlpha.value).toBeLessThan(0.05);
    image.setTargets(fibonacciSphere(image.count), {});
    void image.formTargets();
    play(image, 0.25);
    expect(image.crispness).toBeLessThan(0.05);
    image.texture = null;
  });

  it('surligne jusqu’à 8 zones de la page', async () => {
    const image = make();
    await Promise.all([image.highlightRect([0.1, 0.2, 0.9, 0.25], { duration: 0 })]);
    expect(image.material.uniforms.uRectCount.value).toBe(1);
    expect(image.highlight).toBe(1);
    const rects = Array.from({ length: 12 }, (_, i) => [0.1, i * 0.05, 0.9, i * 0.05 + 0.03]);
    void image.highlightRect(/** @type {any} */ (rects), { duration: 0.2 });
    expect(image.material.uniforms.uRectCount.value).toBe(8);
    // Rectangle inversé ou invalide : remis dans l'ordre, ignoré.
    void image.highlightRect(
      /** @type {any} */ ([
        [0.9, 0.5, 0.1, 0.4],
        [Number.NaN, 0, 1, 1],
      ]),
      { duration: 0 },
    );
    expect(image.material.uniforms.uRectCount.value).toBe(1);
    expect(Array.from(image.material.uniforms.uRects.value.slice(0, 4))).toEqual([
      expect.closeTo(0.1, 5),
      expect.closeTo(0.4, 5),
      expect.closeTo(0.9, 5),
      expect.closeTo(0.5, 5),
    ]);
    void image.highlightRect(null);
    play(image, 0.5);
    expect(image.highlight).toBe(0);
  });

  it('mouvement réduit : fondu court et pose à l’arrivée, sans vol (y compris figé par advance)', async () => {
    const image = make({ reducedMotion: true });
    image.setTargets(fibonacciSphere(image.count), {});
    const done = image.formTargets();
    image.advance(0.1);
    expect(image.morph).toBe(1);
    image.advance(0.15);
    expect(image.opacity * image.material.uniforms.uOpacity.value).toBeCloseTo(1, 5);
    await expect(done).resolves.toBe(true);
    // Pas de turbulence ni de pointeur.
    expect(image.material.uniforms.uTurbulence.value).toBe(0);
    expect(image.material.uniforms.uPointerStrength.value).toBe(0);
  });

  it('pose l’image à l’écran (largeur du monde selon la profondeur) et suit la caméra si demandé', () => {
    const image = make();
    const v = defaultViewport();
    image.placeOnScreen({ left: 0, top: 0, width: v.width, height: v.height }, 5);
    const matrix = image.material.uniforms.uImageMatrix.value;
    // Image plus haute que large (1,4) : elle tient en hauteur.
    const visible = 2 * 5 * Math.tan((40 * Math.PI) / 360);
    const scaleX = Math.hypot(matrix.elements[0], matrix.elements[1], matrix.elements[2]);
    expect(scaleX * image.aspect).toBeCloseTo(visible, 4);
    expect(image.crisp.matrix.equals(matrix)).toBe(true);
    // Cellule : largeur / colonnes.
    expect(image.material.uniforms.uCellWorld.value).toBeCloseTo(scaleX / 20, 6);
  });

  it('rougit et cache la page nette en cas d’erreur (alert)', () => {
    const image = make();
    image.texture = /** @type {any} */ ({ dispose() {} });
    image.showCrisp(true);
    image.alert = 2;
    expect(image.alert).toBe(1);
    play(image, 1.5);
    expect(image.crispness).toBe(0);
    image.alert = 0;
    play(image, 1.5);
    expect(image.crispness).toBeGreaterThan(0.9);
    image.texture = null;
  });

  it('libère géométries, matériaux et texture à dispose()', () => {
    const image = make();
    const parent = new Object3D();
    parent.add(image.object3d);
    const geometry = vi.spyOn(image.points.geometry, 'dispose');
    const plane = vi.spyOn(image.crisp.geometry, 'dispose');
    const material = vi.spyOn(image.material, 'dispose');
    const crisp = vi.spyOn(image.crispMaterial, 'dispose');
    const texture = { dispose: vi.fn() };
    image.texture = /** @type {any} */ (texture);
    image.dispose();
    expect(geometry).toHaveBeenCalled();
    expect(plane).toHaveBeenCalled();
    expect(material).toHaveBeenCalled();
    expect(crisp).toHaveBeenCalled();
    expect(texture.dispose).toHaveBeenCalled();
    expect(parent.children).toHaveLength(0);
  });

  it('papier posé : page par défaut, lettres en lumière ; mélange prémultiplié (lumière ou papier opaque)', () => {
    const image = make();
    const u = image.material.uniforms;
    // Une page (setSource sans skipBlank) se pose en papier ; un texte court (skipBlank) reste lumière.
    const canvas = document.createElement('canvas');
    canvas.width = 40;
    canvas.height = 56;
    image.setSource(canvas, { columns: 20 });
    expect(u.uRest.value).toBe(1);
    image.setSource(canvas, { columns: 20, skipBlank: true });
    expect(u.uRest.value).toBe(0);
    image.setSource(canvas, { columns: 20, rest: 'light' });
    expect(u.uRest.value).toBe(0);
    image.setGrid(buildGrid(page(20, 28), 20, 28), { rest: 'paper' });
    expect(u.uRest.value).toBe(1);
    // Particules et page nette : la couleur s'ajoute, l'alpha masque (ONE, ONE_MINUS_SRC_ALPHA).
    for (const material of [image.material, image.crispMaterial]) {
      expect(material.blending).toBe(CustomBlending);
      expect(material.blendSrc).toBe(OneFactor);
      expect(material.blendDst).toBe(OneMinusSrcAlphaFactor);
      expect(material.depthWrite).toBe(false);
    }
    // Dessinée après tous les objets du monde, étiquettes comprises (ordre 10).
    expect(image.points.renderOrder).toBeGreaterThan(10);
    expect(image.crisp.renderOrder).toBeGreaterThan(image.points.renderOrder);
    // Le plan de la page nette déborde de la page (ombre et halo).
    image.crisp.geometry.computeBoundingBox();
    const box = image.crisp.geometry.boundingBox;
    expect(box.max.x - box.min.x).toBeGreaterThan(1);
    expect(box.max.y - box.min.y).toBeGreaterThan(image.aspect);
  });

  it('papier : opaque dès 85 % d’opacité (une respiration ne le rend pas transparent)', () => {
    expect(occlusionRatio(1)).toBe(1);
    expect(occlusionRatio(0.86) * 0.86).toBeCloseTo(1, 9);
    expect(occlusionRatio(0.5) * 0.5).toBeCloseTo(0.5 / 0.85, 9);
    expect(occlusionRatio(0)).toBe(1);
    const image = make();
    image.opacity = 0.9;
    image.update(1 / 60, 0);
    expect(image.material.uniforms.uOcclusion.value * 0.9).toBeCloseTo(1, 9);
  });

  it('papier : les particules restent sous la page nette jusqu’à ce qu’elle soit pleine, puis disparaissent', () => {
    const image = make();
    image.setGrid(buildGrid(page(20, 28), 20, 28), { rest: 'paper' });
    image.texture = /** @type {any} */ ({ dispose() {} });
    image.showCrisp(true);
    const u = image.material.uniforms;
    // Page nette en fondu : particules entières dessous (un fondu croisé laisserait voir l'orbe).
    play(image, 0.15);
    expect(image.crispness).toBeGreaterThan(0.05);
    expect(image.crispness).toBeLessThan(0.98);
    expect(u.uParticleAlpha.value).toBe(1);
    play(image, 2);
    expect(image.crispness).toBeGreaterThan(0.985);
    expect(u.uParticleAlpha.value).toBe(0);
    expect(image.points.visible).toBe(false);
    // Départ : la page redevient lumière (uDepart), les particules reviennent aussitôt.
    image.setTargets(fibonacciSphere(image.count), {});
    expect(u.uDepart.value).toBe(0);
    void image.formTargets();
    play(image, 1 / 60);
    expect(u.uDepart.value).toBe(1);
    expect(u.uParticleAlpha.value).toBe(1);
    image.texture = null;
  });

  it('papier : la page nette attend que la page se soit révélée (vague, puis révélation)', () => {
    const image = make();
    image.setGrid(buildGrid(page(20, 28), 20, 28), { rest: 'paper' });
    image.texture = /** @type {any} */ ({ dispose() {} });
    image.showCrisp(true);
    image.setTargets(fibonacciSphere(image.count), {});
    image.morph = 1;
    void image.formImage();
    // Le ressort se pose : à cet instant, la vague de révélation n'est pas finie, pas de page nette.
    let guard = 0;
    while (!image.settled && guard++ < 600) image.update(1 / 60, 0);
    expect(image.settled).toBe(true);
    expect(image.crispness).toBe(0);
    play(image, 1.5);
    expect(image.crispness).toBeGreaterThan(0.9);
    image.texture = null;
  });

  it('reset() retire la source sans rien laisser de dessiné', () => {
    const image = make();
    image.reset();
    expect(image.active).toBe(false);
    expect(image.count).toBe(0);
    expect(image.object3d.visible).toBe(false);
    // update() sans source : rien à faire, aucune erreur.
    image.update(1 / 60, 0);
  });
});
