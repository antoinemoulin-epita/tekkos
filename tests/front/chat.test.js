import { afterEach, describe, expect, it, vi } from 'vitest';
import { emit } from '../../front/src/bridge/events.js';
import { mountChat, notFoundMessage, revealDuration, takeSentences } from '../../front/src/ui/chat.js';
import { mountSourcePanel } from '../../front/src/ui/source-panel.js';

const TOP = [
  {
    n: 1,
    chunk_id: 812,
    document_id: 34,
    title: 'Procédure',
    type: 'txt',
    position: 7,
    excerpt: 'Repas : 25 euros.',
    distance: 0.4312,
  },
  {
    n: 2,
    chunk_id: 815,
    document_id: 34,
    title: 'Procédure',
    type: 'txt',
    position: 8,
    excerpt: 'Hôtel : 90 euros.',
    distance: 0.479,
  },
];
const RETRIEVAL = { k: 2, threshold: 0.5, best_distance: 0.4312, top: TOP };

function setup({ ai = '1' } = {}) {
  document.body.innerHTML = `
    <div id="page">
      <p data-credits>Crédits restants : <span class="tabular">10</span></p>
      <form data-chat-form>
        <textarea name="question"></textarea>
        <button type="submit">Poser la question</button>
        <button type="button" data-chat-stop hidden>Arrêter</button>
      </form>
      <div class="sr-only" aria-live="polite" data-chat-live></div>
      <div aria-live="polite" data-chat-result data-ai-available="${ai}"></div>
      <dialog data-source-panel><button data-source-close>Fermer</button><div data-source-body></div></dialog>
    </div>`;
  return document.getElementById('page');
}

function ask(root, question) {
  root.querySelector('textarea').value = question;
  root.querySelector('form').dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
}

let unmount = () => {};
afterEach(() => {
  unmount();
  unmount = () => {};
});

describe('outils du chat', () => {
  it('message de M7 avec les vraies valeurs', () => {
    expect(notFoundMessage(0.5812, 0.5)).toBe(
      'Je ne trouve pas cette information dans vos documents. Passage le plus proche : distance 0,58 (seuil 0,50).',
    );
  });

  it('découpe les phrases terminées pour la zone aria-live', () => {
    expect(takeSentences('Le taux est 3.5 pour cent. Le repas')).toEqual({
      sentences: 'Le taux est 3.5 pour cent.',
      rest: 'Le repas',
    });
    expect(takeSentences('Sans fin')).toEqual({ sentences: '', rest: 'Sans fin' });
  });

  it("l'affichage progressif dure 1,5 s au plus", () => {
    expect(revealDuration(10_000)).toBe(1500);
    expect(revealDuration(10)).toBe(300);
  });
});

describe('contrôleur du chat', () => {
  it('écrit la réponse par morceaux, avec citations en boutons et annonces par phrase', () => {
    const root = setup();
    const stream = vi.fn(() => new Promise(() => {}));
    unmount = mountChat(root, { stream, cancel: vi.fn(), reducedMotion: () => false });
    const asked = vi.fn();
    window.addEventListener('tekkos:ask', (e) => asked(e.detail), { once: true });
    ask(root, '  Plafond du repas ?  ');
    expect(asked).toHaveBeenCalledWith({ question: 'Plafond du repas ?' });
    expect(stream).toHaveBeenCalledWith('Plafond du repas ?');
    expect(root.querySelector('[type="submit"]').disabled).toBe(true);
    expect(root.querySelector('[data-chat-stop]').hidden).toBe(false);

    emit('retrieval', RETRIEVAL);
    const distances = [...root.querySelectorAll('[data-source] [data-distance]')].map((d) => d.textContent);
    expect(distances).toEqual(['0,43', '0,48']);
    expect(root.querySelector('[data-source] .badge')?.textContent).toBe('TXT');

    const live = root.querySelector('[data-chat-live]');
    const before = live.children.length;
    emit('token', { t: 'Le plafond est de 25 euros [' });
    expect(live.children.length).toBe(before); // phrase pas finie : rien d'annoncé
    emit('token', { t: '1]. Au-delà' });
    const answer = root.querySelector('[data-answer]');
    expect(answer.querySelector('[data-citation="1"]')?.dataset.chunkId).toBe('812');
    expect(live.lastElementChild.textContent).toBe('Le plafond est de 25 euros (source 1).');
    emit('token', { t: ', accord requis.' });
    emit('answer-done', {
      status: 'answered',
      answer: 'Le plafond est de 25 euros [1]. Au-delà, accord requis.',
      sources: TOP,
      cost: 0.0021,
      credits_left: 9,
    });
    expect(answer.textContent).toBe('Le plafond est de 25 euros [1]. Au-delà, accord requis.');
    expect(live.lastElementChild.textContent).toBe('Au-delà, accord requis.');
    expect(root.querySelector('[data-chat-meta]')?.textContent).toContain('Crédits restants : 9');
    expect(root.querySelector('[data-credits] .tabular').textContent).toBe('9');
    expect(root.querySelector('[data-chat-result] h2').textContent).toBe('Réponse');
  });

  it('sans streaming : la réponse finale apparaît progressivement en 1,5 s au plus', () => {
    vi.useFakeTimers();
    try {
      const root = setup();
      unmount = mountChat(root, {
        stream: () => new Promise(() => {}),
        cancel: vi.fn(),
        reducedMotion: () => false,
      });
      ask(root, 'q');
      emit('retrieval', RETRIEVAL);
      const text = 'Le plafond du repas est fixé à 25 euros par personne [1]. '.repeat(4).trim();
      emit('answer-done', { status: 'answered', answer: text, sources: TOP });
      const answer = root.querySelector('[data-answer]');
      expect(answer.textContent.length).toBeGreaterThan(0); // premier mot immédiat
      expect(answer.textContent.length).toBeLessThan(text.length);
      vi.advanceTimersByTime(1600);
      expect(answer.textContent).toBe(text);
      expect(answer.querySelectorAll('[data-citation]')).toHaveLength(4);
    } finally {
      vi.useRealTimers();
    }
  });

  it('IA indisponible : « Passages trouvés » avec les sources du top', () => {
    const root = setup({ ai: '0' });
    unmount = mountChat(root, { stream: () => new Promise(() => {}), cancel: vi.fn() });
    ask(root, 'q');
    emit('retrieval', RETRIEVAL);
    emit('answer-done', { status: 'answered', answer: '', ai_available: false, sources: TOP });
    const headings = [...root.querySelectorAll('[data-chat-result] h2')].map((h) => h.textContent);
    expect(headings).toEqual(['Passages trouvés (réponse IA bientôt disponible)']);
    expect(root.querySelectorAll('[data-source]')).toHaveLength(2);
    expect(root.querySelector('[data-answer]')).toBeNull();
  });

  it('introuvable : message, Reformuler met le focus, Voir le passage ouvre la source', () => {
    const root = setup();
    unmount = mountChat(root, { stream: () => new Promise(() => {}), cancel: vi.fn() });
    ask(root, 'Salle de sport ?');
    const far = { ...RETRIEVAL, best_distance: 0.58, top: [{ ...TOP[0], distance: 0.58 }] };
    emit('retrieval', far);
    emit('notfound', { question_id: 3, best_distance: 0.58, threshold: 0.5, top: far.top });
    const result = root.querySelector('[data-chat-result]');
    expect(result.querySelector('h2').textContent).toBe('Information introuvable');
    expect(result.querySelector('[data-notfound-message]').textContent).toBe(
      'Je ne trouve pas cette information dans vos documents. Passage le plus proche : distance 0,58 (seuil 0,50).',
    );
    expect(result.querySelectorAll('[data-source]')).toHaveLength(0);
    result.querySelector('[data-reformulate]').click();
    expect(document.activeElement).toBe(root.querySelector('textarea'));
    expect(root.querySelector('textarea').value).toBe('Salle de sport ?');
    const opened = vi.fn();
    window.addEventListener('tekkos:source-open', (e) => opened(e.detail), { once: true });
    result.querySelector('[data-source-open]').click();
    expect(opened).toHaveBeenCalledWith({ chunk_id: 812 });
  });

  it('erreur : message humain et lien vers les crédits', () => {
    const root = setup();
    unmount = mountChat(root, { stream: () => new Promise(() => {}), cancel: vi.fn() });
    ask(root, 'q');
    emit('error', { code: 'credits_insuffisants', message: "Vous n'avez plus de crédits.", source: 'chat' });
    expect(root.querySelector('[role="alert"]').textContent).toContain("Vous n'avez plus de crédits.");
    expect(root.querySelector('[data-more-credits]')?.getAttribute('href')).toBe('/credits.php');
  });

  it("une question vide n'est pas interceptée (le serveur répond)", () => {
    const root = setup();
    const stream = vi.fn();
    unmount = mountChat(root, { stream, cancel: vi.fn() });
    const event = new Event('submit', { bubbles: true, cancelable: true });
    root.querySelector('textarea').value = '   ';
    root.querySelector('form').dispatchEvent(event);
    expect(event.defaultPrevented).toBe(false);
    expect(stream).not.toHaveBeenCalled();
  });

  it('une nouvelle question remet la zone à zéro et le démontage annule le flux', async () => {
    const root = setup();
    const cancel = vi.fn();
    let finish;
    const stream = vi.fn(() => new Promise((resolve) => (finish = resolve)));
    unmount = mountChat(root, { stream, cancel });
    ask(root, 'première');
    emit('retrieval', RETRIEVAL);
    emit('token', { t: 'Ancienne réponse.' });
    const firstFinish = finish;
    ask(root, 'seconde');
    expect(root.querySelector('[data-answer]')).toBeNull();
    firstFinish('aborted');
    await Promise.resolve();
    expect(root.querySelector('[data-chat-cancelled]')).toBeNull(); // l'ancienne question ne touche plus l'affichage
    unmount();
    unmount = () => {};
    expect(cancel).toHaveBeenCalledTimes(1);
  });
});

describe('panneau de la source', () => {
  it("affiche l'extrait reçu si source.php répond 501, puis Échap ferme et rend le focus", async () => {
    const root = setup();
    const fetchImpl = vi.fn(async () => ({ status: 501, ok: false, headers: new Headers() }));
    unmount = mountSourcePanel(root, { fetchImpl });
    emit('retrieval', RETRIEVAL);
    const opener = root.querySelector('textarea');
    opener.focus();
    emit('source-open', { chunk_id: 815 });
    const dialog = root.querySelector('[data-source-panel]');
    expect(dialog.hasAttribute('open')).toBe(true);
    await vi.waitFor(() => expect(dialog.textContent).toContain('Hôtel : 90 euros.'));
    expect(fetchImpl.mock.calls[0][0]).toBe('/source.php?chunk=815');
    expect(dialog.querySelector('[data-source-file]')?.getAttribute('href')).toBe('/file.php?doc=34');
    const closed = vi.fn();
    window.addEventListener('tekkos:source-close', closed, { once: true });
    dialog.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
    expect(dialog.hasAttribute('open')).toBe(false);
    expect(closed).toHaveBeenCalledTimes(1);
    expect(document.activeElement).toBe(opener);
  });

  it('affiche le texte complet de source.php, sans interpréter de HTML', async () => {
    const root = setup();
    const fetchImpl = vi.fn(async () => ({
      status: 200,
      ok: true,
      headers: new Headers({ 'content-type': 'application/json' }),
      json: async () => ({
        chunk_id: 812,
        document_id: 34,
        title: 'Procédure',
        type: 'txt',
        position: 7,
        text: '<img src=x> Texte complet.',
        file_url: '/file.php?doc=34',
      }),
    }));
    unmount = mountSourcePanel(root, { fetchImpl });
    emit('source-open', { chunk_id: 812 });
    const dialog = root.querySelector('[data-source-panel]');
    await vi.waitFor(() =>
      expect(dialog.querySelector('[data-source-text]')?.textContent).toBe('<img src=x> Texte complet.'),
    );
    expect(dialog.querySelector('img')).toBeNull();
    expect(dialog.textContent).toContain('Passage 7');
  });
});
