import { describe, expect, it, vi } from 'vitest';
import {
  appendSegments,
  bindCitations,
  createCitationParser,
  segmentsToText,
} from '../../front/src/ui/citations.js';

function run(chunks, options) {
  const parser = createCitationParser(options);
  const segments = chunks.flatMap((c) => parser.push(c)).concat(parser.flush());
  // Fusion des textes voisins issus de morceaux différents, pour comparer simplement.
  const merged = [];
  for (const s of segments) {
    const prev = merged[merged.length - 1];
    if (s.type === 'text' && prev?.type === 'text') prev.text += s.text;
    else merged.push({ ...s });
  }
  return merged;
}

const TEXT = 'Le plafond est de 25 euros [1], sauf accord [12]. Voir aussi [3] et [abc] ou [123].';
const EXPECTED = [
  { type: 'text', text: 'Le plafond est de 25 euros ' },
  { type: 'cite', n: 1, raw: '[1]' },
  { type: 'text', text: ', sauf accord ' },
  { type: 'cite', n: 12, raw: '[12]' },
  { type: 'text', text: '. Voir aussi ' },
  { type: 'cite', n: 3, raw: '[3]' },
  { type: 'text', text: ' et [abc] ou [123].' },
];

describe('parseur des citations', () => {
  it('reconnaît les marqueurs [n] d’un ou deux chiffres', () => {
    expect(run([TEXT])).toEqual(EXPECTED);
  });

  it('reconnaît un marqueur coupé entre deux morceaux, à toutes les positions', () => {
    for (let i = 0; i <= TEXT.length; i += 1)
      expect(run([TEXT.slice(0, i), TEXT.slice(i)])).toEqual(EXPECTED);
    expect(run(TEXT.split(''))).toEqual(EXPECTED);
  });

  it('laisse en texte un numéro inconnu', () => {
    const known = new Set([1]);
    expect(run(['a [1] b [2]'], { isKnown: (n) => known.has(n) })).toEqual([
      { type: 'text', text: 'a ' },
      { type: 'cite', n: 1, raw: '[1]' },
      { type: 'text', text: ' b [2]' },
    ]);
  });

  it('rend un « [ » final non refermé à la fin de la réponse', () => {
    const parser = createCitationParser();
    expect(parser.push('fin [')).toEqual([{ type: 'text', text: 'fin ' }]);
    expect(parser.flush()).toEqual([{ type: 'text', text: '[' }]);
  });

  it('donne un texte lisible pour la zone aria-live', () => {
    expect(segmentsToText(EXPECTED.slice(0, 3))).toBe('Le plafond est de 25 euros  (source 1), sauf accord ');
  });
});

describe('boutons de citation', () => {
  it('construit des boutons en DOM, sans interpréter le HTML du texte', () => {
    const container = document.createElement('p');
    const sources = new Map([[1, { chunk_id: 812, title: 'Procédure' }]]);
    appendSegments(
      container,
      [
        { type: 'text', text: '<img src=x onerror=alert(1)> ' },
        { type: 'cite', n: 1, raw: '[1]' },
      ],
      (n) => sources.get(n),
    );
    expect(container.querySelector('img')).toBeNull();
    const button = container.querySelector('button');
    expect(button?.textContent).toBe('[1]');
    expect(button?.dataset.chunkId).toBe('812');
    expect(button?.getAttribute('aria-label')).toBe('Source 1 : Procédure. Afficher le passage');
  });

  it('clic : tekkos:source-open ; survol et focus : tekkos:citation', () => {
    const container = document.createElement('div');
    document.body.append(container);
    appendSegments(container, [{ type: 'cite', n: 2, raw: '[2]' }], () => ({ chunk_id: 9 }));
    const unbind = bindCitations(container);
    const open = vi.fn();
    const hover = vi.fn();
    window.addEventListener('tekkos:source-open', (e) => open(e.detail));
    window.addEventListener('tekkos:citation', (e) => hover(e.detail));
    const button = container.querySelector('button');
    button.dispatchEvent(new MouseEvent('mouseover', { bubbles: true }));
    button.dispatchEvent(new FocusEvent('focusin', { bubbles: true }));
    button.click();
    expect(hover).toHaveBeenCalledWith({ n: 2, chunk_id: 9 });
    expect(hover).toHaveBeenCalledTimes(2);
    expect(open).toHaveBeenCalledWith({ chunk_id: 9 });
    unbind();
    button.click();
    expect(open).toHaveBeenCalledTimes(1);
    container.remove();
  });
});
