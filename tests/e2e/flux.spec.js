/**
 * Points d'entrée du palier 2 (CONTRACTS §4 et §5) : dépôt XHR, flux SSE de l'assistant, passage, fichier.
 *
 * Requêtes faites avec le contexte request de Playwright, qui partage les cookies de la page connectée.
 * En local, les embeddings passent par le faux serveur de infra/dev/fake-embed (pas de fournisseur payant).
 * Tant que C n'a pas livré chat_answer(), le flux vient du repli de A : retrieval puis done (sans texte) ou notfound.
 */
import { test, expect } from '@playwright/test';
import path from 'node:path';
import { clearRateLimits, ALICE, BRUNO, login, watchConsole } from './helpers/comptes.js';

// Les limites de débit (questions, dépôts) cumulent sur toute la suite : on les remet à zéro avant chaque test.
test.beforeEach(() => {
  clearRateLimits();
});

const FIXTURES = path.join(import.meta.dirname, 'fixtures');
const TECHNICAL = /Exception|SQLSTATE|\.php:\d+|Stack trace/;

/** Jeton CSRF de la session, lu dans la meta de /chat.php. */
async function csrfOf(page) {
  await page.goto('/chat.php');
  return (await page.locator('meta[name="csrf-token"]').getAttribute('content')) ?? '';
}

/** Découpe un flux SSE en événements {event, data} ; les commentaires (« : ping ») sont ignorés. */
function parseSse(body) {
  const events = [];
  for (const block of body.split('\n\n')) {
    let event = 'message';
    const data = [];
    for (const line of block.split('\n')) {
      if (line.startsWith('event: ')) event = line.slice(7);
      else if (line.startsWith('data: ')) data.push(line.slice(6));
    }
    if (data.length > 0) events.push({ event, data: JSON.parse(data.join('\n')) });
  }
  return events;
}

/** Pose une question au flux et renvoie la réponse et ses événements. */
async function ask(page, csrf, question) {
  const response = await page.request.post('/chat_stream.php', {
    headers: { 'X-CSRF-Token': csrf },
    form: { question },
  });
  return { response, events: parseSse(await response.text()) };
}

/** Dépose un fichier de fixtures par upload.php. */
async function upload(page, csrf, file, mimeType, title) {
  const fs = await import('node:fs/promises');
  return page.request.post('/upload.php', {
    headers: { 'X-CSRF-Token': csrf },
    multipart: {
      file: { name: file, mimeType, buffer: await fs.readFile(path.join(FIXTURES, file)) },
      title,
    },
  });
}

test('dépôt XHR, flux SSE, passage et fichier : formats du contrat et droits', async ({ page, browser }) => {
  test.skip(ALICE.password === '' || BRUNO.password === '', 'mots de passe de test absents');
  const errors = watchConsole(page);
  const title = `e2e-flux-${Date.now()}`;

  await login(page, ALICE);
  const csrf = await csrfOf(page);

  // upload.php : 201 avec le TXT, au format de CONTRACTS §4.
  const created = await upload(page, csrf, 'procedure-remboursement.txt', 'text/plain', title);
  expect(created.status()).toBe(201);
  expect(created.headers()['content-type']).toContain('application/json');
  const body = await created.json();
  expect(body.document).toMatchObject({ title, type: 'txt' });
  expect(body.document.id).toBeGreaterThan(0);
  expect(body.document.created_at).toMatch(/^\d{4}-\d\d-\d\dT/);
  expect(Array.isArray(body.chunks)).toBe(true);
  // Sans list_chunk_refs() de B : null et liste vide (aucun nombre inventé) ; avec : le nombre réel.
  if (body.chunk_count === null) expect(body.chunks).toEqual([]);
  else expect(body.chunk_count).toBe(body.chunks.length);
  const docId = body.document.id;

  try {
    // upload.php : 422 avec le PNG, message humain.
    const refused = await upload(page, csrf, 'image-refusee.png', 'image/png', '');
    expect(refused.status()).toBe(422);
    const refusedBody = await refused.json();
    expect(refusedBody.error).toBe('format_non_supporte');
    expect(refusedBody.message).toContain('Formats acceptés');

    // Sans jeton CSRF : 419 en JSON.
    const noCsrf = await page.request.post('/chat_stream.php', { form: { question: 'x' } });
    expect(noCsrf.status()).toBe(419);
    expect((await noCsrf.json()).error).toBe('csrf');

    // chat_stream.php : text/event-stream, retrieval d'abord, puis done ou notfound en dernier.
    const { response, events } = await ask(page, csrf, 'Quel est le plafond de remboursement du repas ?');
    expect(response.status()).toBe(200);
    expect(response.headers()['content-type']).toBe('text/event-stream; charset=utf-8');
    expect(response.headers()['cache-control']).toContain('no-cache');
    const names = events.map((e) => e.event);
    expect(names[0]).toBe('retrieval');
    expect(['done', 'notfound']).toContain(names.at(-1));
    expect(names.filter((n) => n === 'retrieval')).toHaveLength(1);
    const retrieval = events[0].data;
    expect(retrieval.top.length).toBeGreaterThan(0);
    expect(retrieval.top.length).toBeLessThanOrEqual(retrieval.k);
    expect(retrieval.top[0]).toEqual(
      expect.objectContaining({
        n: 1,
        chunk_id: expect.any(Number),
        document_id: expect.any(Number),
        position: expect.any(Number),
        excerpt: expect.any(String),
        distance: expect.any(Number),
      }),
    );
    expect(['pdf', 'docx', 'txt']).toContain(retrieval.top[0].type);
    expect(retrieval.best_distance).toBe(retrieval.top[0].distance);
    // Alice peut avoir d'autres copies du même texte : le passage testé est le sien s'il est dans le top.
    const ours = retrieval.top.find((item) => item.document_id === docId) ?? retrieval.top[0];
    if (Array.isArray(retrieval.field)) {
      expect(retrieval.field[0]).toEqual([retrieval.top[0].chunk_id, retrieval.top[0].distance]);
    }
    const last = events.at(-1).data;
    if (names.at(-1) === 'done') {
      expect(last.status).toBe('answered');
      // Le repli de A n'invente aucun texte de réponse.
      if (last.ai_available === false) expect(last.answer).toBe('');
    } else {
      expect(last.best_distance).toBeGreaterThan(last.threshold);
    }

    // Question hors corpus : retrieval puis notfound, avec les distances réelles.
    const far = await ask(page, csrf, 'Quelle est la recette de la tarte aux pommes ?');
    const farNames = far.events.map((e) => e.event);
    expect(farNames[0]).toBe('retrieval');
    if (farNames.at(-1) === 'notfound') {
      const nf = far.events.at(-1).data;
      expect(nf.best_distance).toBe(far.events[0].data.best_distance);
      expect(nf.top).toEqual(far.events[0].data.top);
    }

    // source.php : 501 tant que get_chunk() de B manque, sinon le passage.
    const source = await page.request.get(`/source.php?chunk=${ours.chunk_id}`);
    const sourceStatus = source.status();
    expect([200, 501]).toContain(sourceStatus);
    if (sourceStatus === 501) expect((await source.json()).error).toBe('bientot_disponible');
    else
      expect(await source.json()).toMatchObject({ chunk_id: ours.chunk_id, document_id: ours.document_id });

    // file.php : le fichier d'Alice, avec les en-têtes de sécurité.
    const file = await page.request.get(`/file.php?doc=${docId}`);
    expect(file.status()).toBe(200);
    expect(file.headers()['content-type']).toBe('text/plain; charset=utf-8');
    expect(file.headers()['x-content-type-options']).toBe('nosniff');
    expect(file.headers()['cache-control']).toContain('private');
    expect(file.headers()['content-disposition']).toContain(
      `filename*=UTF-8''${encodeURIComponent(title)}.txt`,
    );
    expect(file.headers()['content-security-policy']).toContain('sandbox');
    expect(await file.text()).toContain('remboursement');

    // Bruno : 404 sur le fichier d'Alice ; même réponse que pour Alice sur source.php tant que get_chunk() manque.
    const brunoContext = await browser.newContext();
    const bruno = await brunoContext.newPage();
    const brunoErrors = watchConsole(bruno);
    try {
      await login(bruno, BRUNO);
      const brunoFile = await bruno.request.get(`/file.php?doc=${docId}`);
      expect(brunoFile.status()).toBe(404);
      expect(await brunoFile.text()).not.toMatch(TECHNICAL);
      const brunoSource = await bruno.request.get(`/source.php?chunk=${ours.chunk_id}`);
      expect(brunoSource.status()).toBe(sourceStatus === 501 ? 501 : 404);
      expect(await brunoSource.text()).not.toContain('remboursement');
      expect(brunoErrors, 'erreurs dans la console de Bruno').toEqual([]);
    } finally {
      await brunoContext.close();
    }

    // Sans session : 401 en JSON (le JavaScript n'est jamais redirigé vers la page de connexion).
    const anonymous = await browser.newContext();
    try {
      for (const url of ['/upload.php', '/chat_stream.php']) {
        const response = await anonymous.request.post(url, { form: { question: 'x' } });
        expect(response.status(), url).toBe(401);
        expect((await response.json()).error).toBe('non_connecte');
      }
      expect((await anonymous.request.get('/source.php?chunk=1')).status()).toBe(401);
    } finally {
      await anonymous.close();
    }
  } finally {
    await page.request.post('/documents.php', { form: { _csrf: csrf, action: 'delete', id: String(docId) } });
  }

  expect(errors, 'erreurs dans la console').toEqual([]);
});
