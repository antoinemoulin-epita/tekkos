// Cadrage de la scène d'après la mise en page (world/stage.js) : contrat data-stage de #page.
import { afterEach, describe, expect, it } from 'vitest';
import { readStage, stageMode } from '../../front/src/world/stage.js';

const VIEWPORT = { left: 0, top: 0, width: 1440, height: 900 };

/**
 * Pose une page et fixe le rectangle d'un élément (jsdom ne calcule pas la mise en page).
 * @param {string} html
 * @param {Record<string, {left: number, top: number, width: number, height: number}>} rects sélecteur vers rectangle
 */
function page(html, rects = {}) {
  document.body.innerHTML = html;
  for (const [selector, r] of Object.entries(rects)) {
    for (const element of document.querySelectorAll(selector)) {
      element.getBoundingClientRect = () =>
        /** @type {DOMRect} */ ({
          ...r,
          right: r.left + r.width,
          bottom: r.top + r.height,
          x: r.left,
          y: r.top,
          toJSON() {},
        });
    }
  }
}

afterEach(() => {
  document.body.innerHTML = '';
});

describe('cadrage de la scène (data-stage)', () => {
  it('side : centre de [data-stage-area], voile sous la colonne jusqu’au bord de la zone', () => {
    // 1440 px : zone fixe de 872 à 1440 px, pleine hauteur (app.css).
    page(
      '<div id="page" data-stage="side"><main></main><div data-stage-area aria-hidden="true"></div></div>',
      {
        '[data-stage-area]': { left: 872, top: 0, width: 568, height: 900 },
      },
    );
    const stage = readStage(VIEWPORT);
    expect(stage.mode).toBe('side');
    expect(stage.area).toBe(true);
    expect(stage.x).toBeCloseTo((2 * 1156) / 1440 - 1, 9);
    expect(stage.y).toBeCloseTo(0, 9);
    expect(stage.veil).toBe(1);
    expect(stage.edge).toBeCloseTo((2 * 872) / 1440 - 1, 9);
    expect(stage.aspect).toBeCloseTo(568 / 900, 9);
  });

  it('side sous 1100 px (zone masquée) : centre de l’écran, sans voile', () => {
    page('<div id="page" data-stage="side"><div data-stage-area class="hidden"></div></div>', {
      '[data-stage-area]': { left: 0, top: 0, width: 0, height: 0 },
    });
    expect(readStage({ left: 0, top: 0, width: 820, height: 1180 })).toEqual({
      mode: 'side',
      area: false,
      x: 0,
      y: 0,
      veil: 0,
      edge: -1,
      aspect: 820 / 1180,
    });
  });

  it('side : seule la partie visible de la zone compte en hauteur', () => {
    page('<div id="page" data-stage="side"><div data-stage-area></div></div>', {
      '[data-stage-area]': { left: 900, top: 100, width: 540, height: 2000 },
    });
    // Visible de 100 à 900 px : centre à 500 px.
    expect(readStage(VIEWPORT).y).toBeCloseTo(1 - (2 * 500) / 900, 9);
  });

  it('center, attribut absent ou inconnu : centre de l’écran, sans voile', () => {
    for (const html of [
      '<div id="page" data-stage="center"><div data-stage-area></div></div>',
      '<div id="page"></div>',
      '<div id="page" data-stage="gauche"></div>',
      '',
    ]) {
      page(html, { '[data-stage-area]': { left: 872, top: 0, width: 568, height: 900 } });
      const stage = readStage(VIEWPORT);
      expect(stage.mode).toBe('center');
      expect([stage.x, stage.y, stage.veil]).toEqual([0, 0, 0]);
    }
  });

  it('none : l’accueil prend la place libre à droite du texte (grand écran) ou suit la colonne ; erreur centrée', () => {
    const html =
      '<div id="page" data-stage="none"><section><div data-chapter-stage></div></section><section><div data-chapter-stage></div></section></div>';
    // 1440 px, deux colonnes : emplacement de 752 à 1208 px ; zone de 752 px au bord droit (1440 px).
    page(html, { '[data-chapter-stage]': { left: 752, top: 1800, width: 456, height: 400 } });
    const home = readStage(VIEWPORT);
    expect(home.mode).toBe('none');
    expect(home.x).toBeCloseTo((2 * 1096) / 1440 - 1, 9);
    expect(home.aspect).toBeCloseTo(688 / 900, 9);
    expect([home.y, home.veil]).toEqual([0, 0]);

    // Une colonne (820 px) : l'emplacement est centré sous le texte ; la scène suit son centre.
    page(html, { '[data-chapter-stage]': { left: 186, top: 1800, width: 448, height: 400 } });
    const narrow = readStage({ left: 0, top: 0, width: 820, height: 1180 });
    expect(narrow.x).toBeCloseTo((2 * 410) / 820 - 1, 9);
    expect(narrow.aspect).toBeCloseTo(820 / 1180, 9);

    page('<div id="page" data-stage="none"><h1>Page introuvable</h1></div>');
    expect(readStage(VIEWPORT)).toMatchObject({ mode: 'none', x: 0, y: 0, veil: 0 });
  });

  it('stageMode lit data-stage de #page', () => {
    page('<div id="page" data-stage="none"></div>');
    expect(stageMode(document.getElementById('page'))).toBe('none');
    expect(stageMode(null)).toBe('center');
  });
});
