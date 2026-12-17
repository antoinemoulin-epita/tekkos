/**
 * Interface du palier 4 : voix du prisme (M8), bandeau de bascule (M9), carte (M10), statut IA.
 * Logique pure et DOM (jsdom) ; la synthèse vocale est une doublure.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { emit, on } from '../../front/src/bridge/events.js';
import {
  createSpeaker,
  LISTEN_LABEL,
  mountVoice,
  pickVoice,
  speechText,
  splitForSpeech,
  STOP_LABEL,
  UTTERANCE_MAX,
} from '../../front/src/ui/voice.js';
import {
  FAILOVER_TEXT,
  IDLE,
  incidentText,
  mountIncident,
  nextIncidentState,
  providerName,
} from '../../front/src/ui/incident.js';
import {
  canFilterLocally,
  countText,
  foldText,
  lastNumber,
  matchesFilter,
  mountMap,
  normalizeFilter,
} from '../../front/src/ui/map.js';
import { chaosView, untilText } from '../../front/src/ui/ai-status.js';

afterEach(() => {
  document.body.innerHTML = '';
});

/** Doublure de speechSynthesis : garde les énoncés, cancel() les interrompt. */
function fakeSynth({ voices = [{ lang: 'fr-FR', localService: true, name: 'Thomas' }] } = {}) {
  const synth = {
    queue: [],
    getVoices: () => voices,
    speak(u) {
      synth.queue.push(u);
    },
    cancel() {
      const pending = synth.queue.splice(0);
      for (const u of pending) u.onerror?.({ error: 'interrupted' });
    },
  };
  class Utterance {
    constructor(text) {
      this.text = text;
    }
  }
  return { synth, Utterance };
}

/** @param {string[]} names */
function record(names) {
  const events = [];
  const offs = names.map((name) => on(name, (detail) => events.push({ name, detail })));
  return { events, off: () => offs.forEach((off) => off()) };
}

describe('M8 : voix du prisme', () => {
  it('lit la réponse sans les marqueurs de citation', () => {
    expect(speechText('Le délai est de 4 h [1]. Une imprimante est prêtée [2, 3].')).toBe(
      'Le délai est de 4 h. Une imprimante est prêtée.',
    );
    expect(speechText('Voir [1-2] et [12]  ici')).toBe('Voir et ici');
    expect(speechText(null)).toBe('');
  });

  it('découpe les longues réponses en énoncés courts, aux fins de phrase', () => {
    const sentence = 'Une phrase assez longue pour remplir un énoncé de belle taille. ';
    const text = sentence.repeat(8).trim();
    const parts = splitForSpeech(text);
    expect(parts.length).toBeGreaterThan(1);
    for (const part of parts) {
      expect(part.text.length).toBeLessThanOrEqual(UTTERANCE_MAX);
      expect(text.slice(part.offset, part.offset + 10)).toBe(part.text.slice(0, 10));
    }
    const long = 'mot '.repeat(120).trim();
    expect(splitForSpeech(long).every((p) => p.text.length <= UTTERANCE_MAX)).toBe(true);
  });

  it('choisit une voix française du système, jamais une voix en ligne', () => {
    const voices = [
      { lang: 'en-US', localService: true },
      { lang: 'fr-CA', localService: true },
      { lang: 'fr_FR', localService: false },
    ];
    expect(pickVoice(voices)?.lang).toBe('fr-CA');
    expect(pickVoice([...voices, { lang: 'fr-FR', localService: true }])?.lang).toBe('fr-FR');
    expect(pickVoice([{ lang: 'fr-BE' }])).toBeNull();
    expect(pickVoice([{ lang: 'fr-FR', localService: false }])).toBeNull();
    expect(pickVoice([{ lang: 'de-DE', localService: true }])).toBeNull();
  });

  it('émet speak, speak-word (position dans le texte entier) et speak-end ; Arrêter interrompt', () => {
    const { synth, Utterance } = fakeSynth();
    const { events, off } = record(['speak', 'speak-word', 'speak-end']);
    const speaker = createSpeaker({
      synth: /** @type {any} */ (synth),
      Utterance: /** @type {any} */ (Utterance),
    });
    const text = 'Première phrase. '.repeat(20).trim();
    expect(speaker.speak(text)).toBe(true);
    expect(speaker.speaking).toBe(true);
    expect(synth.queue.length).toBeGreaterThan(1);
    expect(synth.queue[0].lang).toBe('fr-FR');
    synth.queue[1].onboundary({ name: 'word', charIndex: 2 });
    expect(events.find((e) => e.name === 'speak-word')?.detail.charIndex).toBeGreaterThan(2);
    speaker.stop();
    expect(speaker.speaking).toBe(false);
    expect(events.map((e) => e.name)).toEqual(['speak', 'speak-word', 'speak-end']);
    expect(events.at(-1)?.detail.reason).toBe('stopped');
    off();
  });

  it('bouton sous la réponse, jamais de lecture automatique ; nouvelle question et navigation arrêtent', () => {
    const { synth, Utterance } = fakeSynth();
    const win = Object.assign(new EventTarget(), {
      speechSynthesis: synth,
      SpeechSynthesisUtterance: Utterance,
    });
    const root = document.createElement('div');
    const card = document.createElement('section');
    card.dataset.status = 'answered';
    root.append(card);
    document.body.append(root);
    const voice = mountVoice(root, { win });
    voice.attach({ card, text: 'Réponse rédigée [1].' });
    const button = /** @type {HTMLButtonElement} */ (card.querySelector('[data-voice-toggle]'));
    expect(button.textContent).toBe(LISTEN_LABEL);
    expect(synth.queue).toHaveLength(0);
    button.click();
    expect(synth.queue[0].text).toBe('Réponse rédigée.');
    expect(button.textContent).toBe(STOP_LABEL);
    emit('ask', { question: 'Autre question' });
    expect(button.textContent).toBe(LISTEN_LABEL);
    button.click();
    voice.unmount();
    expect(card.querySelector('[data-voice]')).toBeNull();
    expect(synth.queue).toHaveLength(0);
  });

  it('pas de bouton sans synthèse vocale', () => {
    const root = document.createElement('div');
    const card = document.createElement('section');
    root.append(card);
    const voice = mountVoice(root, { win: {} });
    voice.attach({ card, text: 'Réponse.' });
    expect(card.querySelector('[data-voice]')).toBeNull();
  });
});

describe('M9 : bandeau de bascule', () => {
  it('états : bascule, secours au premier token, effacé à la question suivante', () => {
    let state = nextIncidentState(IDLE, { type: 'incident', detail: { from: 'cohere', to: 'mistral' } });
    expect(incidentText(state)).toBe(FAILOVER_TEXT);
    state = nextIncidentState(state, { type: 'token' });
    expect(incidentText(state)).toBe('Secours : Mistral');
    expect(nextIncidentState(state, { type: 'token' })).toBe(state);
    expect(nextIncidentState(state, { type: 'ask' })).toBe(IDLE);
    expect(nextIncidentState(IDLE, { type: 'token' })).toBe(IDLE);
    const failing = nextIncidentState(IDLE, { type: 'incident', detail: {} });
    expect(nextIncidentState(failing, { type: 'error' })).toBe(IDLE);
    expect(providerName('')).toBe('fournisseur de secours');
    expect(providerName('mon-llm')).toBe('mon-llm');
  });

  it('DOM : bandeau role="status" puis pastille dans l’en-tête de la réponse', () => {
    const zone = document.createElement('section');
    document.body.append(zone);
    const unmount = mountIncident(zone);
    emit('incident', { from: 'cohere', to: 'mistral', reason: 'fournisseur_indisponible' });
    const banner = zone.querySelector('[data-incident="failover"]');
    expect(banner?.getAttribute('role')).toBe('status');
    expect(banner?.textContent).toBe(FAILOVER_TEXT);
    const card = document.createElement('section');
    card.dataset.status = 'answered';
    card.append(document.createElement('header'));
    zone.prepend(card);
    emit('token', { t: 'Bonjour' });
    expect(zone.querySelector('[data-incident="failover"]')).toBeNull();
    const pill = card.querySelector('header [data-incident="backup"]');
    expect(pill?.textContent).toBe('Secours : Mistral');
    emit('ask', { question: 'Suite' });
    expect(zone.querySelector('[data-incident]')).toBeNull();
    unmount();
  });
});

/** Page carte minimale (même structure que templates/pages/galaxy.php). */
function mapPage({ checked = ['pdf', 'docx', 'txt'], query = '', count = '4 documents.' } = {}) {
  const root = document.createElement('div');
  root.id = 'page';
  root.dataset.page = 'map';
  const docs = [
    { id: 1, type: 'pdf', title: 'Contrat de maintenance' },
    { id: 2, type: 'docx', title: 'Règlement intérieur' },
    { id: 3, type: 'txt', title: 'Procédure de remboursement' },
    { id: 4, type: 'pdf', title: 'Règles de sécurité' },
  ];
  root.innerHTML = `
    <div data-map-controls><button type="button" data-finale hidden>Finale</button></div>
    <section data-map-panel>
      <form data-map-filters>
        ${['pdf', 'docx', 'txt']
          .map(
            (t) =>
              `<input type="checkbox" name="type[]" value="${t}" data-map-type ${checked.includes(t) ? 'checked' : ''}>`,
          )
          .join('')}
        <input type="search" name="q" data-map-search value="${query}">
        <button type="submit">Filtrer</button>
      </form>
      <p role="status" data-map-count>${count}</p>
      <ul data-map-list>
        ${docs
          .map(
            (d) =>
              `<li data-map-item data-document-id="${d.id}" data-type="${d.type}" data-title="${d.title}">
                 <h3>${d.title}</h3><button type="button" data-focus-document="${d.id}">Centrer</button></li>`,
          )
          .join('')}
      </ul>
    </section>`;
  document.body.append(root);
  return root;
}

describe('M10 : carte, filtrage côté client', () => {
  it('règles du serveur : types (aucun coché = tous), titre sans majuscules ni accents', () => {
    expect(foldText('Règlement Intérieur')).toBe('reglement interieur');
    const f = normalizeFilter({ types: ['docx'], query: ' REGLE ' });
    expect(f).toMatchObject({ types: ['docx'], query: 'REGLE', needle: 'regle' });
    expect(matchesFilter({ type: 'docx', title: 'Règlement intérieur' }, f)).toBe(true);
    expect(matchesFilter({ type: 'pdf', title: 'Règles' }, f)).toBe(false);
    expect(normalizeFilter({ types: [] }).types).toEqual([]);
    expect(normalizeFilter({ types: ['pdf', 'docx', 'txt'] }).types).toEqual([]);
  });

  it('filtre local seulement si tous les documents voulus sont dans la page', () => {
    const all = normalizeFilter();
    const pdf = normalizeFilter({ types: ['pdf'] });
    const reg = normalizeFilter({ query: 'reg' });
    expect(canFilterLocally(all, pdf)).toBe(true);
    expect(canFilterLocally(pdf, all)).toBe(false);
    expect(canFilterLocally(pdf, normalizeFilter({ types: ['pdf'], query: 'x' }))).toBe(true);
    expect(canFilterLocally(reg, normalizeFilter({ query: 'regle' }))).toBe(true);
    expect(canFilterLocally(reg, normalizeFilter({ query: 're' }))).toBe(false);
  });

  it('textes du compteur', () => {
    expect(countText(4, 4, false)).toBe('4 documents.');
    expect(countText(1, 1204, true)).toMatch(/^1 document sur 1\s204\.$/);
    expect(lastNumber('3 documents sur 1 204.')).toBe(1204);
    expect(lastNumber('rien')).toBeNull();
  });

  it('liste, compteur et monde synchronisés ; Finale et Centrer seulement avec le monde', () => {
    const root = mapPage();
    const { events, off } = record(['map-filter', 'map-focus', 'finale']);
    const unmount = mountMap(root);
    const finale = /** @type {HTMLButtonElement} */ (root.querySelector('[data-finale]'));
    expect(finale.hidden).toBe(true);
    expect(root.querySelector('[data-map-panel]')?.hasAttribute('data-map-ui')).toBe(true);
    const center = /** @type {HTMLButtonElement} */ (root.querySelector('[data-focus-document="2"]'));
    expect(center.hidden).toBe(true);

    emit('map-ready', { ready: true });
    expect(finale.hidden).toBe(false);
    expect(center.hidden).toBe(false);
    expect(events.at(-1)).toMatchObject({ name: 'map-filter', detail: { types: null, ids: [1, 2, 3, 4] } });

    const pdf = /** @type {HTMLInputElement} */ (root.querySelector('input[value="pdf"]'));
    pdf.checked = false;
    pdf.dispatchEvent(new Event('change', { bubbles: true }));
    const visible = [...root.querySelectorAll('[data-map-item]')].filter(
      (li) => !(/** @type {HTMLElement} */ (li).hidden),
    );
    expect(visible.map((li) => /** @type {HTMLElement} */ (li).dataset.documentId)).toEqual(['2', '3']);
    expect(root.querySelector('[data-map-count]')?.textContent).toBe('2 documents sur 4.');
    expect(events.at(-1)?.detail).toMatchObject({ types: ['docx', 'txt'], ids: [2, 3] });

    // Recherche sans résultat : état vide construit en DOM ; envoi du formulaire intercepté.
    const search = /** @type {HTMLInputElement} */ (root.querySelector('[data-map-search]'));
    search.value = 'introuvable';
    const form = /** @type {HTMLFormElement} */ (root.querySelector('form'));
    const submitted = new Event('submit', { bubbles: true, cancelable: true });
    form.dispatchEvent(submitted);
    expect(submitted.defaultPrevented).toBe(true);
    expect(root.querySelector('[data-map-no-match]')).not.toBeNull();
    expect(/** @type {HTMLElement} */ (root.querySelector('[data-map-list]')).hidden).toBe(true);

    center.click();
    expect(events.at(-1)).toMatchObject({ name: 'map-focus', detail: { document_id: 2 } });
    finale.click();
    expect(events.at(-1)?.name).toBe('finale');

    emit('map-star', { chunk_id: 9, document_id: 3 });
    expect(root.querySelector('[data-document-id="3"]')?.hasAttribute('data-map-current')).toBe(true);
    expect(root.querySelector('[data-map-announce]')?.textContent).toContain('Procédure de remboursement');

    emit('map-ready', { ready: false });
    expect(finale.hidden).toBe(true);
    off();
    unmount();
  });

  it('filtre plus large que la page chargée : le formulaire part au serveur', () => {
    const root = mapPage({ checked: ['pdf'], count: '2 documents sur 4.' });
    for (const li of root.querySelectorAll('[data-map-item]')) {
      if (/** @type {HTMLElement} */ (li).dataset.type !== 'pdf') li.remove();
    }
    const unmount = mountMap(root);
    const form = /** @type {HTMLFormElement} */ (root.querySelector('form'));
    const requestSubmit = vi.fn();
    form.requestSubmit = requestSubmit;
    const docx = /** @type {HTMLInputElement} */ (root.querySelector('input[value="docx"]'));
    docx.checked = true;
    docx.dispatchEvent(new Event('change', { bubbles: true }));
    expect(requestSubmit).toHaveBeenCalledTimes(1);
    unmount();
  });
});

describe('statut IA : interrupteur de panne', () => {
  it('textes d’état', () => {
    expect(chaosView({ on: false }).state).toBe('off');
    expect(chaosView({ on: null }).state).toBe('unknown');
    const on = chaosView({ on: true, until: '2026-12-17 14:32:00' });
    expect(on.state).toBe('on');
    expect(on.text).toContain('14:32');
    expect(untilText('pas une date')).toBeNull();
  });
});
