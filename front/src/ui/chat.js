/**
 * Contrôleur de la page « chat » (M5 et M7, côté interface ; la 3D écoute les mêmes événements).
 *
 * Sans JS, le formulaire fait un POST classique sur /chat.php (repli complet). Avec JS :
 * - la question part dans le flux /chat_stream.php (bridge/sse.js) et tekkos:ask est émis ;
 * - sources (liste HTML) dès tekkos:retrieval, réponse écrite par morceaux (textContent et nœuds construits) ;
 * - marqueurs [n] changés en boutons (ui/citations.js) ;
 * - zone aria-live mise à jour par phrase terminée, jamais à chaque morceau ;
 * - réponse reçue d'un bloc (pas de streaming) : affichage progressif en 1,5 s au plus (immédiat en
 *   mouvement réduit) ; la règle des 800 ms est tenue : le premier mot apparaît tout de suite ;
 * - introuvable (M7) : message avec les vraies valeurs, actions « Reformuler » et « Voir le passage le plus proche » ;
 * - erreurs : message humain ; bouton d'envoi désactivé pendant la réponse ; « Arrêter » annule.
 * Ctrl+Entrée (ou Cmd+Entrée) envoie la question, même pendant une réponse (qui est alors annulée).
 *
 * Ce fichier enregistre aussi le cadran (ui/dial.js), le panneau de source (ui/source-panel.js), le bouton
 * « Écouter la réponse » (ui/voice.js, M8) et le bandeau de bascule de fournisseur (ui/incident.js, M9).
 */
import { emit, on } from '../bridge/events.js';
import { registerPage } from '../bridge/pages.js';
import { cancelChat, streamChat } from '../bridge/sse.js';
import { appendSegments, bindCitations, createCitationParser, segmentsToText } from './citations.js';
import { mountDial } from './dial.js';
import { mountIncident } from './incident.js';
import { createTypeBadge, el, prefersReducedMotion } from './dom.js';
import { formatCost, formatDistance, formatInteger, sourceType } from './format.js';
import { NO_CREDIT_CODES } from './messages.js';
import { mountSourcePanel } from './source-panel.js';
import { mountVoice } from './voice.js';

/** Durée maximale de l'affichage progressif d'une réponse reçue d'un bloc. */
export const REVEAL_MAX_MS = 1500;
const REVEAL_MIN_MS = 300;
const REVEAL_MS_PER_CHAR = 12;
const REVEAL_STEP_MS = 30;

export const PASSAGES_HEADING = 'Passages trouvés (réponse IA bientôt disponible)';
export const NOT_FOUND_HEADING = 'Information introuvable';

/**
 * Message de M7 avec les valeurs du serveur.
 * @param {number} best meilleure distance
 * @param {number} threshold seuil
 */
export function notFoundMessage(best, threshold) {
  const base = 'Je ne trouve pas cette information dans vos documents.';
  if (!Number.isFinite(best) || !Number.isFinite(threshold)) return base;
  return `${base} Passage le plus proche : distance ${formatDistance(best)} (seuil ${formatDistance(threshold)}).`;
}

/**
 * Annonce de M7 pour la zone aria-live (mêmes valeurs, autre formulation que le message visible).
 * @param {number} best
 * @param {number} threshold
 */
export function notFoundAnnouncement(best, threshold) {
  const base = "Information introuvable : aucun passage de vos documents n'est assez proche de la question.";
  if (!Number.isFinite(best) || !Number.isFinite(threshold)) return base;
  return `${base} Distance la plus proche ${formatDistance(best)}, seuil ${formatDistance(threshold)}.`;
}

/**
 * Sépare les phrases terminées du reste (pour la zone aria-live).
 * Une phrase se termine par . ! ? ou … suivi d'un espace (« 3.5 » ne coupe pas).
 * @param {string} buffer
 * @returns {{sentences: string, rest: string}}
 */
export function takeSentences(buffer) {
  let end = 0;
  for (const match of buffer.matchAll(/[.!?…]+[»")\]]*\s+/g)) end = match.index + match[0].length;
  return { sentences: buffer.slice(0, end).trim(), rest: buffer.slice(end) };
}

/**
 * Durée de l'affichage progressif d'une réponse de `length` caractères.
 * @param {number} length
 */
export function revealDuration(length) {
  return Math.min(REVEAL_MAX_MS, Math.max(REVEAL_MIN_MS, length * REVEAL_MS_PER_CHAR));
}

/**
 * Liste HTML des sources (même structure que templates/pages/chat.php).
 * @param {Array<any>} sources
 * @param {{visibleHeading: boolean}} options
 * @returns {HTMLElement}
 */
export function buildSources(sources, { visibleHeading }) {
  const section = el('section', {
    className: 'grid grid-cols-1 gap-3',
    attrs: { 'aria-label': 'Sources', 'data-sources': '' },
  });
  section.append(
    el('h3', { className: visibleHeading ? 'text-lg font-medium' : 'sr-only', text: 'Sources' }),
  );
  const list = el('ol', { className: 'grid grid-cols-1 gap-3' });
  for (const source of sources) {
    const item = el('li', {
      className: 'rounded-lg border border-line bg-surface p-4 target:border-focus',
      attrs: { id: `source-${source.n}`, 'data-source': '', 'data-chunk-id': String(source.chunk_id) },
    });
    const article = el('article', { className: 'grid gap-2' });
    const header = el('header', { className: 'flex flex-wrap items-center gap-2' });
    header.append(
      el('span', { className: 'font-mono text-sm text-dim', text: `[${source.n}]` }),
      createTypeBadge(sourceType(source)),
      el('h4', { className: 'min-w-0 font-medium wrap-anywhere', text: String(source.title ?? '') }),
    );
    const meta = el('p', { className: 'text-xs text-dim' });
    meta.append(
      'Passage ',
      el('span', { className: 'tabular', text: String(source.position ?? '') }),
      ' · distance ',
      el('span', {
        className: 'tabular',
        text: formatDistance(Number(source.distance)),
        attrs: { 'data-distance': '' },
      }),
    );
    const open = el('button', {
      className: 'btn min-h-11 justify-self-start',
      text: 'Voir le passage',
      attrs: {
        type: 'button',
        'data-variant': 'outline',
        'data-size': 'sm',
        'data-source-open': String(source.chunk_id),
        'aria-label': `Voir le passage ${source.n} : ${source.title ?? ''}`,
      },
    });
    article.append(
      header,
      el('p', { className: 'min-w-0 text-sm wrap-anywhere', text: String(source.excerpt ?? '') }),
      meta,
      open,
    );
    item.append(article);
    list.append(item);
  }
  section.append(list);
  return section;
}

/**
 * Normalise une liste de passages (top ou sources) : numéro n garanti, distance numérique.
 * @param {unknown} list
 * @returns {Array<any>}
 */
export function normalizeSources(list) {
  if (!Array.isArray(list)) return [];
  return list
    .filter((s) => s && s.chunk_id !== undefined)
    .map((s, i) => ({ ...s, n: Number.isInteger(s.n) ? s.n : i + 1, distance: Number(s.distance) }));
}

/**
 * Monte l'interface du chat dans #page.
 * @param {HTMLElement} root
 * @param {{stream?: typeof streamChat, cancel?: typeof cancelChat, reducedMotion?: () => boolean,
 *   onAnswered?: (input: {card: HTMLElement | null, text: string}) => void}} [deps] onAnswered : réponse
 *   rédigée affichée en entier (bouton « Écouter la réponse », ui/voice.js)
 * @returns {() => void}
 */
export function mountChat(
  root,
  { stream = streamChat, cancel = cancelChat, reducedMotion = prefersReducedMotion, onAnswered } = {},
) {
  const form = root.querySelector('[data-chat-form]');
  const result = root.querySelector('[data-chat-result]');
  const live = root.querySelector('[data-chat-live]');
  if (!(form instanceof HTMLFormElement) || !(result instanceof HTMLElement)) return () => {};
  const field = /** @type {HTMLTextAreaElement | null} */ (form.querySelector('textarea[name="question"]'));
  const submit = /** @type {HTMLButtonElement | null} */ (form.querySelector('[type="submit"]'));
  const stop = /** @type {HTMLButtonElement | null} */ (form.querySelector('[data-chat-stop]'));
  const aiAvailable = result.dataset.aiAvailable !== '0';
  if (!field) return () => {};

  // Avec JS, la réponse s'annonce phrase par phrase dans [data-chat-live] : la zone visible ne parle plus.
  if (live) result.setAttribute('aria-live', 'off');

  /**
   * @typedef {{id: number, question: string, sources: Map<number, any>, parser: ReturnType<typeof createCitationParser>,
   *   answer: HTMLElement | null, liveBuffer: string, gotTokens: boolean, finished: boolean, revealTimer: any,
   *   rawAnswer: string}} Run
   */
  /** @type {Run | null} */
  let run = null;
  let runCount = 0;

  /** @param {string} text */
  function announce(text) {
    if (!live || text.trim() === '') return;
    live.append(el('p', { text: text.replace(/\s+/g, ' ').trim() }));
  }

  /** @param {boolean} busy */
  function setBusy(busy) {
    const hadFocus = document.activeElement === submit || document.activeElement === stop;
    if (submit) submit.disabled = busy;
    if (stop) stop.hidden = !busy;
    if (busy) result.setAttribute('aria-busy', 'true');
    else result.removeAttribute('aria-busy');
    if (hadFocus) (busy ? stop : submit)?.focus();
  }

  function stopReveal() {
    if (run?.revealTimer) clearTimeout(run.revealTimer);
    if (run) run.revealTimer = null;
  }

  /** Bloc « Réponse » (créé à la demande). */
  function ensureAnswer() {
    if (!run) return null;
    if (run.answer?.isConnected) return run.answer;
    result.querySelector('[data-chat-pending]')?.remove();
    result.querySelector('[data-status="passages"]')?.remove();
    const card = el('section', {
      className: 'card',
      attrs: { 'data-status': 'answered', 'aria-labelledby': 'result-heading' },
    });
    const header = el('header');
    header.append(el('h2', { className: 'text-2xl', text: 'Réponse', attrs: { id: 'result-heading' } }));
    const body = el('section');
    const answer = el('p', {
      className: 'leading-relaxed whitespace-pre-line text-answer',
      attrs: { 'data-answer': '' },
    });
    body.append(answer);
    card.append(header, body);
    result.prepend(card);
    run.answer = answer;
    return answer;
  }

  /** @param {string} text morceau de réponse */
  function writeAnswer(text) {
    const answer = ensureAnswer();
    if (!answer || !run) return;
    const segments = run.parser.push(text);
    const lookup = (n) => run?.sources.get(n);
    appendSegments(answer, segments, lookup);
    feedLive(segmentsToText(segments));
  }

  /** @param {string} text */
  function feedLive(text) {
    if (!run) return;
    run.liveBuffer += text;
    const { sentences, rest } = takeSentences(run.liveBuffer);
    run.liveBuffer = rest;
    announce(sentences);
  }

  function finishAnswer() {
    if (!run) return;
    const segments = run.parser.flush();
    if (run.answer) appendSegments(run.answer, segments, (n) => run?.sources.get(n));
    feedLive(segmentsToText(segments));
    announce(run.liveBuffer);
    run.liveBuffer = '';
    if (run.rawAnswer.trim() !== '') {
      onAnswered?.({ card: run.answer?.closest('[data-status="answered"]') ?? null, text: run.rawAnswer });
    }
  }

  /** @param {Array<any>} sources */
  function renderSources(sources) {
    result.querySelector('[data-sources]')?.remove();
    if (sources.length === 0) return;
    const section = buildSources(sources, { visibleHeading: Boolean(run?.answer) });
    const meta = result.querySelector('[data-chat-meta]');
    if (meta) meta.before(section);
    else result.append(section);
  }

  function showPassagesHeading() {
    result.querySelector('[data-chat-pending]')?.remove();
    if (result.querySelector('[data-status="passages"]')) return;
    result.prepend(
      el('h2', {
        className: 'text-2xl',
        text: PASSAGES_HEADING,
        attrs: { id: 'result-heading', 'data-status': 'passages' },
      }),
    );
  }

  /** @param {any} detail */
  function onRetrieval(detail) {
    if (!run || run.finished) return;
    const top = normalizeSources(detail?.top);
    run.sources = new Map(top.map((s) => [s.n, s]));
    const best = Number(detail?.best_distance);
    const threshold = Number(detail?.threshold);
    // Au-delà du seuil, notfound va suivre : aucune source n'est présentée comme une réponse.
    if (Number.isFinite(best) && Number.isFinite(threshold) && best > threshold) return;
    if (aiAvailable) {
      const answer = ensureAnswer();
      if (answer && !run.gotTokens && answer.childNodes.length === 0) {
        answer.append(
          el('span', {
            className: 'text-dim',
            text: 'Rédaction de la réponse…',
            attrs: { 'data-answer-wait': '' },
          }),
        );
      }
    } else {
      showPassagesHeading();
    }
    renderSources(top);
    announce(`${top.length} passage${top.length > 1 ? 's' : ''} trouvé${top.length > 1 ? 's' : ''}.`);
  }

  /** @param {any} detail */
  function onToken(detail) {
    if (!run || run.finished || typeof detail?.t !== 'string') return;
    if (!run.gotTokens) {
      run.gotTokens = true;
      run.answer?.querySelector('[data-answer-wait]')?.remove();
    }
    writeAnswer(detail.t);
  }

  /** Réponse reçue d'un bloc : écrite progressivement, sans jamais retarder le premier mot. */
  function reveal(text, done) {
    const current = run;
    if (!current) return;
    current.answer?.querySelector('[data-answer-wait]')?.remove();
    if (reducedMotion() || text.length < 40) {
      writeAnswer(text);
      done();
      return;
    }
    const duration = revealDuration(text.length);
    const start = performance.now();
    let written = 0;
    const step = () => {
      if (run !== current) return;
      const progress = Math.min(1, (performance.now() - start) / duration);
      const target = progress >= 1 ? text.length : Math.max(1, Math.floor(text.length * progress));
      if (target > written) {
        writeAnswer(text.slice(written, target));
        written = target;
      }
      if (written < text.length) current.revealTimer = setTimeout(step, REVEAL_STEP_MS);
      else {
        current.revealTimer = null;
        done();
      }
    };
    step();
  }

  /** Met à jour les citations déjà écrites avec les sources finales (n -> chunk_id). */
  function relinkCitations() {
    if (!run?.answer) return;
    for (const button of run.answer.querySelectorAll('[data-citation]')) {
      const source = run.sources.get(Number(/** @type {HTMLElement} */ (button).dataset.citation));
      if (source) /** @type {HTMLElement} */ (button).dataset.chunkId = String(source.chunk_id);
    }
  }

  /**
   * Coût (seulement si le modèle a répondu) et crédits restants.
   * @param {any} detail
   * @param {{answered: boolean}} options
   */
  function renderMeta(detail, { answered }) {
    result.querySelector('[data-chat-meta]')?.remove();
    const parts = [];
    if (answered && Number.isFinite(detail?.cost))
      parts.push(`Coût de la question : ${formatCost(detail.cost)}`);
    if (Number.isFinite(detail?.credits_left)) {
      parts.push(`Crédits restants : ${formatInteger(detail.credits_left)}`);
      const header = root.querySelector('[data-credits] .tabular');
      if (header) header.textContent = formatInteger(detail.credits_left);
    }
    if (parts.length === 0) return;
    result.append(
      el('p', {
        className: 'text-sm text-dim tabular',
        text: parts.join(' · '),
        attrs: { 'data-chat-meta': '' },
      }),
    );
  }

  /** @param {any} detail */
  function onDone(detail) {
    if (!run || run.finished) return;
    if (detail?.status === 'not_found') return onNotFound(detail);
    run.finished = true;
    const finalSources = normalizeSources(detail?.sources);
    if (finalSources.length > 0) run.sources = new Map(finalSources.map((s) => [s.n, s]));
    const answer = typeof detail?.answer === 'string' ? detail.answer : '';
    const sources = [...run.sources.values()];

    if (detail?.ai_available === false || answer.trim() === '') {
      run.answer?.closest('[data-status="answered"]')?.remove();
      run.answer = null;
      showPassagesHeading();
      renderSources(sources);
      renderMeta(detail, { answered: false });
      return;
    }
    ensureAnswer();
    run.rawAnswer = answer;
    renderSources(sources);
    relinkCitations();
    renderMeta(detail, { answered: true });
    if (run.gotTokens) finishAnswer();
    else reveal(answer, finishAnswer);
  }

  /** @param {any} detail */
  function onNotFound(detail) {
    if (!run) return;
    run.finished = true;
    stopReveal();
    let top = normalizeSources(detail?.top ?? detail?.sources);
    if (top.length === 0) top = [...run.sources.values()].sort((a, b) => a.distance - b.distance);
    const message = notFoundMessage(Number(detail?.best_distance), Number(detail?.threshold));
    const card = el('section', {
      className: 'card',
      attrs: { 'data-status': 'not_found', 'aria-labelledby': 'result-heading' },
    });
    const header = el('header');
    header.append(
      el('h2', { className: 'text-2xl', text: NOT_FOUND_HEADING, attrs: { id: 'result-heading' } }),
    );
    const body = el('section', { className: 'grid gap-4' });
    body.append(
      el('p', { text: message, attrs: { 'data-notfound-message': '' } }),
      el('p', {
        className: 'text-sm text-dim',
        text: 'Reformulez votre question ou déposez le document qui contient la réponse.',
      }),
    );
    const actions = el('div', { className: 'flex flex-col gap-2 sm:flex-row' });
    actions.append(
      el('button', {
        className: 'btn min-h-11',
        text: 'Reformuler',
        attrs: { type: 'button', 'data-reformulate': '' },
      }),
    );
    if (top[0]) {
      actions.append(
        el('button', {
          className: 'btn min-h-11',
          text: 'Voir le passage le plus proche',
          attrs: { type: 'button', 'data-variant': 'outline', 'data-source-open': String(top[0].chunk_id) },
        }),
      );
    }
    body.append(actions);
    card.append(header, body);
    result.replaceChildren(card);
    run.answer = null;
    // Annonce reformulée : le texte visible n'est pas dupliqué mot pour mot dans la zone aria-live.
    announce(notFoundAnnouncement(Number(detail?.best_distance), Number(detail?.threshold)));
  }

  /** @param {any} detail */
  function onError(detail) {
    if (!run || detail?.source !== 'chat') return;
    run.finished = true;
    stopReveal();
    result.querySelector('[data-chat-pending]')?.remove();
    result.querySelector('[data-answer-wait]')?.remove();
    const alert = el('div', { className: 'alert', attrs: { 'data-variant': 'destructive', role: 'alert' } });
    alert.append(el('p', { text: String(detail.message ?? '') }));
    if (NO_CREDIT_CODES.has(detail.code)) {
      const more = el('p', { className: 'mt-3' });
      more.append(
        el('a', {
          className: 'btn min-h-11',
          text: 'Plus de crédits',
          attrs: { href: '/credits.php', 'data-more-credits': '' },
        }),
      );
      alert.append(more);
    }
    result.prepend(alert);
  }

  /** @param {string} question */
  function start(question) {
    stopReveal();
    runCount += 1;
    run = {
      id: runCount,
      question,
      sources: new Map(),
      parser: createCitationParser({ isKnown: (n) => Boolean(run?.sources.has(n)) }),
      answer: null,
      liveBuffer: '',
      gotTokens: false,
      finished: false,
      revealTimer: null,
      rawAnswer: '',
    };
    const current = run;
    live?.replaceChildren();
    result.replaceChildren(
      el('p', {
        className: 'text-dim',
        text: 'Recherche dans vos documents…',
        attrs: { 'data-chat-pending': '' },
      }),
    );
    setBusy(true);
    emit('ask', { question });
    stream(question).then((outcome) => {
      if (run !== current) return;
      setBusy(false);
      if (outcome === 'aborted' && !current.finished) {
        current.finished = true;
        stopReveal();
        result.querySelector('[data-chat-pending]')?.remove();
        result.querySelector('[data-answer-wait]')?.remove();
        result.append(
          el('p', {
            className: 'text-sm text-dim',
            text: 'Question annulée.',
            attrs: { 'data-chat-cancelled': '' },
          }),
        );
        announce('Question annulée.');
      }
    });
  }

  /** @param {SubmitEvent} event */
  const onSubmit = (event) => {
    const question = field.value.trim();
    // Question vide : le POST classique laisse le serveur afficher l'erreur liée au champ.
    if (question === '') return;
    event.preventDefault();
    start(question);
  };
  /** @param {KeyboardEvent} event */
  const onKeydown = (event) => {
    if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) {
      event.preventDefault();
      form.requestSubmit();
    }
  };
  const onStop = () => cancel();
  /** @param {MouseEvent} event */
  const onResultClick = (event) => {
    const target = event.target instanceof Element ? event.target : null;
    if (!target) return;
    const opener = target.closest('[data-source-open]');
    if (opener instanceof HTMLElement && result.contains(opener)) {
      emit('source-open', { chunk_id: Number(opener.dataset.sourceOpen) });
      return;
    }
    if (target.closest('[data-reformulate]')) {
      field.focus();
      const end = field.value.length;
      field.setSelectionRange(end, end);
    }
  };

  form.addEventListener('submit', onSubmit);
  field.addEventListener('keydown', onKeydown);
  stop?.addEventListener('click', onStop);
  result.addEventListener('click', onResultClick);
  const unbindCitations = bindCitations(result);
  const offs = [
    on('retrieval', onRetrieval),
    on('token', onToken),
    on('answer-done', onDone),
    on('notfound', onNotFound),
    on('error', onError),
  ];

  return () => {
    offs.forEach((off) => off());
    unbindCitations();
    form.removeEventListener('submit', onSubmit);
    field.removeEventListener('keydown', onKeydown);
    stop?.removeEventListener('click', onStop);
    result.removeEventListener('click', onResultClick);
    stopReveal();
    if (run && !run.finished) cancel();
    run = null;
  };
}

registerPage('chat', (root) => {
  const voice = mountVoice(root);
  const result = root.querySelector('[data-chat-result]');
  const unmounts = [
    mountChat(root, { onAnswered: voice.attach }),
    mountDial(root),
    mountSourcePanel(root),
    voice.unmount,
  ];
  if (result instanceof HTMLElement) unmounts.push(mountIncident(result));
  return () => unmounts.forEach((unmount) => unmount());
});
