/**
 * Droits sur les documents (P0-06, cahier §19) : Bruno ne voit, ne modifie ni ne supprime aucun document d'Alice.
 *
 * Alice dépose un document ; Bruno, dans un autre contexte de navigateur, forge des requêtes avec l'id d'Alice
 * (GET de modification et de confirmation, POST de modification et de suppression avec son propre jeton CSRF).
 * Attendu : 404 partout, sans message technique, et le document d'Alice intact.
 */
import { test, expect } from '@playwright/test';
import path from 'node:path';

import { clearRateLimits } from './helpers/comptes.js';

// Les limites de débit (questions, dépôts) cumulent sur toute la suite : on les remet à zéro avant chaque test.
test.beforeEach(() => {
  clearRateLimits();
});

const FIXTURES = path.join(import.meta.dirname, 'fixtures');
const PASSWORD = process.env.TEKKOS_TEST_PASSWORD ?? '';
const ALICE = {
  email: process.env.TEKKOS_ALICE_EMAIL ?? 'alice@tekkos.test',
  password: process.env.TEKKOS_ALICE_PASSWORD ?? PASSWORD,
};
const BRUNO = {
  email: process.env.TEKKOS_BRUNO_EMAIL ?? 'bruno@tekkos.test',
  password: process.env.TEKKOS_BRUNO_PASSWORD ?? PASSWORD,
};
const TITLE = `e2e-droits-${Date.now()}`;
const TOLERATED = [/Failed to load resource: the server responded with a status of 4\d\d/];

async function login(page, account) {
  await page.goto('/login.php');
  await page.getByLabel('Adresse e-mail').fill(account.email);
  await page.getByLabel('Mot de passe').fill(account.password);
  await page.getByRole('button', { name: 'Se connecter' }).click();
  await expect(page).toHaveURL(/\/dashboard\.php$/);
}

function watchConsole(page, errors) {
  page.on('console', (message) => {
    if (message.type() === 'error' && !TOLERATED.some((pattern) => pattern.test(message.text()))) {
      errors.push(message.text());
    }
  });
  page.on('pageerror', (error) => errors.push(error.message));
}

test("Bruno reçoit 404 sur les documents d'Alice et ne peut ni les modifier ni les supprimer", async ({
  page,
  browser,
}) => {
  test.skip(ALICE.password === '' || BRUNO.password === '', 'mots de passe de test absents');
  const errors = [];
  watchConsole(page, errors);

  // Alice dépose un document et relève son id.
  await login(page, ALICE);
  await page.goto('/documents.php');
  await page
    .getByLabel('Fichier (TXT, PDF ou DOCX)')
    .setInputFiles(path.join(FIXTURES, 'procedure-remboursement.txt'));
  await page.getByLabel('Titre (facultatif)').fill(TITLE);
  await page.getByRole('button', { name: 'Déposer le document' }).click();
  const row = page
    .locator('[data-document-id]')
    .filter({ has: page.getByRole('heading', { name: TITLE, exact: true }) });
  await expect(row).toHaveCount(1);
  const aliceDocId = (await row.getAttribute('data-document-id')) ?? '';
  expect(aliceDocId).toMatch(/^\d+$/);

  // Un passage d'Alice, relevé dans le flux de l'assistant (événement retrieval), et la réponse de source.php pour elle.
  const aliceCsrf = (await page.locator('meta[name="csrf-token"]').getAttribute('content')) ?? '';
  const stream = await page.request.post('/chat_stream.php', {
    headers: { 'X-CSRF-Token': aliceCsrf },
    form: { question: 'Quel est le plafond de remboursement du repas ?' },
  });
  const retrievalLine = (await stream.text()).split('\n').find((line) => line.startsWith('data: {"k"')) ?? '';
  // Tous les passages du top sont à Alice ; on préfère celui du document déposé par ce test.
  const aliceTop = JSON.parse(retrievalLine.slice(6) || '{"top":[]}').top;
  const aliceChunk = aliceTop.find((item) => String(item.document_id) === aliceDocId) ?? aliceTop[0];
  expect(aliceChunk, "un passage d'Alice").toBeTruthy();
  const aliceSourceStatus = (await page.request.get(`/source.php?chunk=${aliceChunk.chunk_id}`)).status();

  const brunoContext = await browser.newContext();
  const bruno = await brunoContext.newPage();
  watchConsole(bruno, errors);
  try {
    await login(bruno, BRUNO);
    await bruno.goto('/documents.php');
    await expect(bruno.getByText(TITLE)).toHaveCount(0);
    const csrf = (await bruno.locator('meta[name="csrf-token"]').getAttribute('content')) ?? '';

    for (const url of [`/documents.php?edit=${aliceDocId}`, `/documents.php?delete=${aliceDocId}`]) {
      const response = await bruno.request.get(url);
      expect(response.status(), url).toBe(404);
      expect(await response.text()).not.toMatch(/Exception|SQLSTATE|\.php:\d+/);
    }

    const forged = [
      { _csrf: csrf, action: 'update', id: aliceDocId, title: 'Piraté par Bruno', description: 'x' },
      { _csrf: csrf, action: 'delete', id: aliceDocId },
    ];
    for (const form of forged) {
      const response = await bruno.request.post('/documents.php', { form, maxRedirects: 0 });
      expect(response.status(), form.action).toBe(404);
      expect(await response.text()).not.toMatch(/Exception|SQLSTATE|\.php:\d+/);
    }

    // Fichier et passage d'Alice : 404 pour Bruno. Tant que get_chunk() de B manque, source.php répond 501 à tout
    // le monde, pour tout identifiant : la réponse ne révèle pas non plus l'existence du passage.
    const file = await bruno.request.get(`/file.php?doc=${aliceDocId}`);
    expect(file.status(), 'file.php').toBe(404);
    expect(await file.text()).not.toMatch(/Exception|SQLSTATE|\.php:\d+|remboursement/);
    const source = await bruno.request.get(`/source.php?chunk=${aliceChunk.chunk_id}`);
    expect(source.status(), 'source.php').toBe(aliceSourceStatus === 501 ? 501 : 404);
    expect(await source.text()).not.toMatch(/Exception|SQLSTATE|\.php:\d+|remboursement/);

    // Le chat de Bruno ne cite jamais le document d'Alice.
    await bruno.goto('/chat.php');
    if (await bruno.getByLabel('Votre question').isVisible()) {
      await bruno.getByLabel('Votre question').fill('Quel est le plafond de remboursement du repas ?');
      await bruno.getByRole('button', { name: 'Poser la question' }).click();
      await expect(bruno.locator('[data-chat-result]')).not.toContainText(TITLE);
    }
  } finally {
    await brunoContext.close();
  }

  // Le document d'Alice est intact.
  await page.goto('/documents.php');
  await expect(row).toHaveCount(1);
  await expect(row.locator('h3')).toHaveText(TITLE);

  // Nettoyage.
  const csrf = (await page.locator('meta[name="csrf-token"]').getAttribute('content')) ?? '';
  await page.request.post('/documents.php', { form: { _csrf: csrf, action: 'delete', id: aliceDocId } });
  await page.goto('/documents.php');
  await expect(row).toHaveCount(0);

  expect(errors, 'erreurs dans la console').toEqual([]);
});
