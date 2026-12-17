import { afterEach, describe, expect, it, vi } from 'vitest';
import { SseParser, toBusEvent, streamChat, cancelChat, isStreaming } from '../../front/src/bridge/sse.js';
import { emit } from '../../front/src/bridge/events.js';

/** Découpe un texte en morceaux aux positions données. */
function cut(text, positions) {
  const parts = [];
  let last = 0;
  for (const p of positions) {
    parts.push(text.slice(last, p));
    last = p;
  }
  parts.push(text.slice(last));
  return parts;
}

function parseAll(chunks) {
  const parser = new SseParser();
  return chunks.flatMap((chunk) => parser.push(chunk));
}

const STREAM =
  ': ping\n\n' +
  'event: retrieval\ndata: {"k":2,"threshold":0.5,"best_distance":0.43,"top":[]}\n\n' +
  'event: token\ndata: {"t":"Le plafond est de 25 euros [1]."}\n\n' +
  'event: done\ndata: {"status":"answered","answer":"Le plafond est de 25 euros [1]."}\n\n';

const EXPECTED = [
  { event: 'retrieval', data: '{"k":2,"threshold":0.5,"best_distance":0.43,"top":[]}' },
  { event: 'token', data: '{"t":"Le plafond est de 25 euros [1]."}' },
  { event: 'done', data: '{"status":"answered","answer":"Le plafond est de 25 euros [1]."}' },
];

describe('SseParser', () => {
  it('lit plusieurs événements dans un seul morceau et ignore les commentaires', () => {
    expect(parseAll([STREAM])).toEqual(EXPECTED);
  });

  it('donne le même résultat quel que soit le découpage (un caractère à la fois)', () => {
    expect(parseAll(STREAM.split(''))).toEqual(EXPECTED);
  });

  it('donne le même résultat pour chaque coupure en deux morceaux', () => {
    for (let i = 0; i <= STREAM.length; i += 1) {
      expect(parseAll(cut(STREAM, [i]))).toEqual(EXPECTED);
    }
  });

  it('accepte CRLF, y compris coupé entre \\r et \\n, et CR seul', () => {
    const crlf = STREAM.replaceAll('\n', '\r\n');
    expect(parseAll([crlf])).toEqual(EXPECTED);
    for (let i = 0; i <= crlf.length; i += 7) expect(parseAll(cut(crlf, [i, i + 1]))).toEqual(EXPECTED);
    // \r en toute fin de morceau, \n au début du suivant : une seule fin de ligne.
    expect(parseAll(['event: token\r', '\ndata: {"t":"a"}\r', '\n\r', '\n'])).toEqual([
      { event: 'token', data: '{"t":"a"}' },
    ]);
    expect(parseAll([STREAM.replaceAll('\n', '\r')])).toEqual(EXPECTED);
  });

  it("joint les lignes data multiples, retire un seul espace et n'émet pas un événement sans data", () => {
    expect(parseAll(['event: x\n\n', 'data:a\ndata:  b\n\n'])).toEqual([{ event: 'message', data: 'a\n b' }]);
  });

  it("retire l'indicateur d'ordre des octets du début du flux", () => {
    expect(parseAll(['﻿event: token\ndata: {"t":"a"}\n\n'])).toEqual([{ event: 'token', data: '{"t":"a"}' }]);
  });

  it('abandonne un événement non terminé à la fin du flux', () => {
    const parser = new SseParser();
    expect(parser.push('event: token\ndata: {"t":"a"}\n')).toEqual([]);
    expect(parser.end()).toEqual([]);
  });
});

describe('toBusEvent', () => {
  it('traduit les noms et ajoute la source aux erreurs', () => {
    expect(toBusEvent({ event: 'done', data: '{"status":"answered"}' })).toEqual({
      name: 'answer-done',
      detail: { status: 'answered' },
      final: true,
    });
    expect(toBusEvent({ event: 'error', data: '{"code":"delai_depasse"}' })?.detail).toEqual({
      code: 'delai_depasse',
      message: 'La réponse a pris trop de temps. Réessayez.',
      source: 'chat',
    });
  });

  it('ignore le JSON invalide, les événements inconnus et les tokens sans texte', () => {
    expect(toBusEvent({ event: 'token', data: '{pas du json' })).toBeNull();
    expect(toBusEvent({ event: 'autre', data: '{}' })).toBeNull();
    expect(toBusEvent({ event: 'token', data: '{"t":3}' })).toBeNull();
  });
});

/** Réponse SSE dont le corps est fait des morceaux (chaînes ou octets) donnés ; ouverte si `open`. */
function sseResponse(chunks, { open = false } = {}) {
  const encoder = new TextEncoder();
  const body = new ReadableStream({
    start(controller) {
      for (const chunk of chunks)
        controller.enqueue(typeof chunk === 'string' ? encoder.encode(chunk) : chunk);
      if (!open) controller.close();
    },
  });
  return new Response(body, { status: 200, headers: { 'Content-Type': 'text/event-stream; charset=utf-8' } });
}

function record(names) {
  const seen = [];
  const handlers = names.map((name) => {
    const handler = (event) => seen.push([name, event.detail]);
    window.addEventListener(`tekkos:${name}`, handler);
    return () => window.removeEventListener(`tekkos:${name}`, handler);
  });
  return { seen, stop: () => handlers.forEach((off) => off()) };
}

const NAMES = ['retrieval', 'token', 'answer-done', 'notfound', 'error', 'incident'];

describe('streamChat', () => {
  afterEach(() => cancelChat());

  it('envoie un POST avec le jeton CSRF et émet les événements dans l’ordre', async () => {
    document.head.innerHTML = '<meta name="csrf-token" content="jeton">';
    const fetchImpl = vi.fn(async () => sseResponse(cut(STREAM, [5, 40, 41, 120])));
    const { seen, stop } = record(NAMES);
    const outcome = await streamChat('Plafond du repas ?', { fetchImpl });
    stop();
    expect(outcome).toBe('done');
    expect(seen.map(([name]) => name)).toEqual(['retrieval', 'token', 'answer-done']);
    const [url, init] = fetchImpl.mock.calls[0];
    expect(url).toBe('/chat_stream.php');
    expect(init.method).toBe('POST');
    expect(init.headers['X-CSRF-Token']).toBe('jeton');
    expect(init.body.get('question')).toBe('Plafond du repas ?');
  });

  it('décode un caractère UTF-8 coupé entre deux morceaux', async () => {
    const bytes = new TextEncoder().encode('event: token\ndata: {"t":"déjà"}\n\nevent: done\ndata: {}\n\n');
    const split = bytes.indexOf(0xc3) + 1; // au milieu de « é »
    const fetchImpl = async () => sseResponse([bytes.slice(0, split), bytes.slice(split)]);
    const { seen, stop } = record(['token']);
    await streamChat('q', { fetchImpl });
    stop();
    expect(seen[0][1]).toEqual({ t: 'déjà' });
  });

  it('une nouvelle question annule la précédente, qui n’émet plus rien', async () => {
    const first = vi.fn(async () =>
      sseResponse(['event: retrieval\ndata: {"top":[],"threshold":0.5,"best_distance":0.4}\n\n'], {
        open: true,
      }),
    );
    const { seen, stop } = record(NAMES);
    const pending = streamChat('première', { fetchImpl: first });
    await vi.waitFor(() => expect(seen.length).toBe(1));
    expect(isStreaming()).toBe(true);
    const second = streamChat('seconde', {
      fetchImpl: async () => sseResponse(['event: done\ndata: {"answer":"ok"}\n\n']),
    });
    expect(await pending).toBe('aborted');
    expect(await second).toBe('done');
    stop();
    expect(seen.map(([name]) => name)).toEqual(['retrieval', 'answer-done']);
    expect(first.mock.calls[0][1].signal.aborted).toBe(true);
    expect(isStreaming()).toBe(false);
  });

  it('une navigation annule la question en cours', async () => {
    let signal;
    const fetchImpl = async (_url, init) => {
      signal = init.signal;
      return sseResponse([], { open: true });
    };
    const pending = streamChat('q', { fetchImpl });
    await vi.waitFor(() => expect(signal).toBeDefined());
    emit('navigate', { page: 'documents', from: 'chat' });
    expect(await pending).toBe('aborted');
    expect(signal.aborted).toBe(true);
  });

  it('traduit 401, 429 et une coupure réseau en tekkos:error avec un message humain', async () => {
    const { seen, stop } = record(['error']);
    await streamChat('q', {
      fetchImpl: async () =>
        new Response('{"error":"non_connecte"}', {
          status: 401,
          headers: { 'Content-Type': 'application/json' },
        }),
    });
    await streamChat('q', {
      fetchImpl: async () =>
        new Response('{"error":"trop_de_questions","message":"Patientez."}', {
          status: 429,
          headers: { 'Content-Type': 'application/json' },
        }),
    });
    await streamChat('q', {
      fetchImpl: async () => {
        throw new TypeError('Failed to fetch');
      },
    });
    await streamChat('q', {
      fetchImpl: async () =>
        new Response('<html>connexion</html>', { status: 200, headers: { 'Content-Type': 'text/html' } }),
    });
    stop();
    expect(seen.map(([, d]) => d)).toEqual([
      { code: 'non_connecte', message: 'Votre session a expiré. Reconnectez-vous.', source: 'chat' },
      { code: 'trop_de_questions', message: 'Patientez.', source: 'chat' },
      {
        code: 'hors_ligne',
        message: 'Connexion impossible. Vérifiez votre réseau, puis réessayez.',
        source: 'chat',
      },
      { code: 'non_connecte', message: 'Votre session a expiré. Reconnectez-vous.', source: 'chat' },
    ]);
  });

  it('un flux fermé sans fin de réponse donne une erreur, un flux muet expire', async () => {
    const { seen, stop } = record(['error']);
    expect(
      await streamChat('q', { fetchImpl: async () => sseResponse(['event: token\ndata: {"t":"a"}\n\n']) }),
    ).toBe('error');
    expect(
      await streamChat('q', { fetchImpl: async () => sseResponse([], { open: true }), idleTimeout: 20 }),
    ).toBe('error');
    stop();
    expect(seen.map(([, d]) => d.code)).toEqual(['flux_interrompu', 'delai_depasse']);
  });
});
