import { describe, expect, it } from 'vitest';
import {
  buildDialSvg,
  buildDialTable,
  dialData,
  mountDial,
  pointPosition,
  RINGS,
} from '../../front/src/ui/dial.js';
import { emit } from '../../front/src/bridge/events.js';

const RETRIEVAL = {
  k: 3,
  threshold: 0.5,
  best_distance: 0.4312,
  top: [
    { n: 1, chunk_id: 812, document_id: 34, title: 'Procédure', type: 'pdf', position: 7, distance: 0.4312 },
    { n: 2, chunk_id: 815, document_id: 34, title: 'Procédure', type: 'pdf', position: 8, distance: 0.479 },
    {
      n: 3,
      chunk_id: 901,
      document_id: 40,
      title: '<b>Règlement</b>',
      type: 'docx',
      position: 2,
      distance: 1.7,
    },
  ],
};

describe('cadran des distances', () => {
  it('place les points à un rayon proportionnel à la distance, bornée au bord', () => {
    const center = 120;
    const a = pointPosition(0.4, 0, 4);
    expect(a).toEqual({ x: 120, y: 80 }); // premier point en haut, rayon 40
    const far = pointPosition(5, 0, 1);
    expect(center - far.y).toBeCloseTo(108, 5);
  });

  it('construit anneaux, seuil en pointillé et un point focusable par passage', () => {
    const svg = buildDialSvg(dialData(RETRIEVAL));
    expect(svg.querySelectorAll('.dial-ring')).toHaveLength(RINGS.length);
    const threshold = svg.querySelector('.dial-threshold');
    expect(threshold?.getAttribute('r')).toBe('50');
    expect(threshold?.getAttribute('stroke-dasharray')).toBeTruthy();
    const points = svg.querySelectorAll('.dial-point');
    expect(points).toHaveLength(3);
    expect(points[0].getAttribute('tabindex')).toBe('0');
    expect(points[0].getAttribute('aria-label')).toBe(
      'Passage 1 : Procédure (PDF), distance 0,43, sous le seuil',
    );
    expect(points[0].querySelector('title')?.textContent).toContain('0,43');
    expect(points[2].classList.contains('is-far')).toBe(true);
    expect(points[0].classList.contains('is-near')).toBe(true);
    // CSP : aucun attribut style.
    expect(svg.querySelector('[style]')).toBeNull();
    expect(svg.outerHTML).not.toContain('<b>');
  });

  it('propose un tableau masqué : passage, document, distance', () => {
    const wrapper = buildDialTable(dialData(RETRIEVAL));
    expect(wrapper.className).toBe('sr-only');
    const table = wrapper.querySelector('table');
    const rows = [...table.querySelectorAll('tbody tr')].map((tr) =>
      [...tr.children].map((c) => c.textContent),
    );
    expect(rows).toEqual([
      ['1', 'Procédure', '0,43', 'sous le seuil'],
      ['2', 'Procédure', '0,48', 'sous le seuil'],
      ['3', '<b>Règlement</b>', '1,70', 'au-delà du seuil'],
    ]);
  });

  it('se remplit sur tekkos:retrieval et tekkos:notfound, se vide sur tekkos:ask', () => {
    document.body.innerHTML =
      '<div id="page"><section data-dial hidden><div data-dial-figure></div><p data-dial-summary></p><p data-dial-caption>aide</p></section></div>';
    const root = document.getElementById('page');
    const unmount = mountDial(root);
    const dial = root.querySelector('[data-dial]');
    emit('retrieval', RETRIEVAL);
    expect(dial.hidden).toBe(false);
    expect(root.querySelector('[data-dial-summary]').textContent).toBe(
      '2 passages sous le seuil de 0,50, sur 3.',
    );
    root.querySelector('.dial-point').dispatchEvent(new FocusEvent('focusin', { bubbles: true }));
    expect(root.querySelector('[data-dial-caption]').textContent).toContain('distance 0,43');
    emit('ask', { question: 'q' });
    expect(dial.hidden).toBe(true);
    emit('notfound', {
      question_id: 1,
      best_distance: 0.58,
      threshold: 0.5,
      top: [{ ...RETRIEVAL.top[0], distance: 0.58 }],
    });
    expect(root.querySelectorAll('.dial-point.is-far')).toHaveLength(1);
    unmount();
    emit('ask', { question: 'q' });
    expect(dial.hidden).toBe(false);
  });
});
