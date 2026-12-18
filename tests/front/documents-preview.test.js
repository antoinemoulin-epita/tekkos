/**
 * Aperçu des documents au survol (ui/documents-preview.js) : conditions, lecture du fichier sur notre
 * domaine, annulation d'un survol rapide, sortie.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// ScrollTrigger (enregistré par sequences/gsap.js) lit window.matchMedia, absent de jsdom.
vi.hoisted(() => {
  if (typeof window !== 'undefined' && !window.matchMedia) {
    window.matchMedia = (query) => ({
      matches: false,
      media: query,
      addListener() {},
      removeListener() {},
      addEventListener() {},
      removeEventListener() {},
      dispatchEvent: () => false,
    });
  }
});
import { on } from '../../front/src/bridge/events.js';
import { chunksOf, previewRect } from '../../front/src/sequences/documents-preview.js';
import {
  HOVER_INTENT_MS,
  itemType,
  mountDocumentsPreview,
  previewAllowed,
} from '../../front/src/ui/documents-preview.js';

const LIST = `
<div id="page">
  <ul data-documents>
    <li data-document-id="4"><span class="badge">PDF</span><h3>Contrat</h3><a href="#">Modifier</a></li>
    <li data-document-id="9"><span class="badge">TXT</span><h3>Notes</h3><a href="#">Modifier</a></li>
  </ul>
  <p data-outside>Ailleurs</p>
</div>`;

const wide = () => ({ matches: true });
const media = (q) => ({ matches: !q.includes('reduce') && wide().matches });

/** @param {Element} el @param {string} type @param {Element | null} [related] */
function pointer(el, type, related = null) {
  const event = new Event(type, { bubbles: true });
  Object.assign(event, { pointerType: 'mouse', relatedTarget: related });
  el.dispatchEvent(event);
}

describe('aperçu des documents au survol', () => {
  /** @type {any[]} */
  let seen;
  /** @type {() => void} */
  let off;
  beforeEach(() => {
    vi.useFakeTimers();
    document.body.innerHTML = LIST;
    document.documentElement.dataset.world = 'ready';
    seen = [];
    off = on('document-preview', (detail) => seen.push(detail));
  });
  afterEach(() => {
    off();
    vi.useRealTimers();
    delete document.documentElement.dataset.world;
  });

  it('conditions : monde prêt, grand écran, sans mouvement réduit', () => {
    expect(previewAllowed({ world: 'ready', wide: true, reduced: false })).toBe(true);
    expect(previewAllowed({ world: 'ready', wide: false, reduced: false })).toBe(false);
    expect(previewAllowed({ world: 'ready', wide: true, reduced: true })).toBe(false);
    expect(previewAllowed({ world: undefined, wide: true, reduced: false })).toBe(false);
    expect(itemType(document.querySelector('li'))).toBe('pdf');
  });

  it('lit le fichier sur notre domaine après l’intention de survol, puis émet ; sortie : null', async () => {
    const fetchImpl = vi.fn(async () => new Response(new Blob(['%PDF']), { status: 200 }));
    const root = document.getElementById('page');
    const unmount = mountDocumentsPreview(root, { fetchImpl, matchMedia: media });
    const item = root.querySelector('li');
    pointer(item.querySelector('h3'), 'pointerover');
    expect(fetchImpl).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(HOVER_INTENT_MS + 10);
    expect(fetchImpl).toHaveBeenCalledWith(
      '/file.php?doc=4',
      expect.objectContaining({ credentials: 'same-origin' }),
    );
    expect(seen.at(-1)).toMatchObject({ document_id: 4, type: 'pdf', title: 'Contrat' });
    expect(seen.at(-1).file).toBeInstanceOf(Blob);
    pointer(item, 'pointerout', root.querySelector('[data-outside]'));
    expect(seen.at(-1)).toEqual({ document_id: null });
    unmount();
  });

  it('survol rapide : la lecture précédente est annulée, un seul aperçu émis', async () => {
    const signals = [];
    const fetchImpl = vi.fn(async (_url, { signal }) => {
      signals.push(signal);
      return new Response(new Blob(['x']), { status: 200 });
    });
    const root = document.getElementById('page');
    const unmount = mountDocumentsPreview(root, { fetchImpl, matchMedia: media });
    const [a, b] = root.querySelectorAll('li');
    pointer(a, 'pointerover');
    await vi.advanceTimersByTimeAsync(40);
    pointer(b, 'pointerover');
    await vi.advanceTimersByTimeAsync(HOVER_INTENT_MS + 10);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    expect(seen.map((d) => d.document_id)).toEqual([9]);
    unmount();
  });

  it('rien sous 1100 px ni en mouvement réduit', async () => {
    const fetchImpl = vi.fn();
    const root = document.getElementById('page');
    const unmount = mountDocumentsPreview(root, { fetchImpl, matchMedia: () => ({ matches: false }) });
    pointer(root.querySelector('li'), 'pointerover');
    await vi.advanceTimersByTimeAsync(HOVER_INTENT_MS + 10);
    expect(fetchImpl).not.toHaveBeenCalled();
    expect(seen).toEqual([]);
    unmount();
  });
});

describe('aperçu côté monde : placement et passages', () => {
  it('la page tient dans la zone de la scène, centrée, proportions A4', () => {
    const area = { left: 850, top: 70, width: 590, height: 830 };
    const r = previewRect(area);
    expect(r.left).toBeGreaterThanOrEqual(area.left);
    expect(r.left + r.width).toBeLessThanOrEqual(area.left + area.width);
    expect(r.top + r.height / 2).toBeCloseTo(area.top + area.height / 2, 5);
    expect(r.height / r.width).toBeCloseTo(Math.SQRT2, 5);
  });

  it('passages d’un document, dans l’ordre de la galaxie', () => {
    const map = new Map([
      [11, 2],
      [12, 3],
      [13, 2],
    ]);
    expect(chunksOf(map, 2)).toEqual([11, 13]);
    expect(chunksOf(map, 9)).toEqual([]);
  });
});
