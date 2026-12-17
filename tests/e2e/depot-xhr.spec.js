/**
 * Dépôt avec JS (palier 2, M4 côté interface) : XHR vers /upload.php, progression, message, liste mise à jour
 * sans rechargement ; format refusé ; dépôt au clavier ; glisser-déposer sur la fenêtre.
 *
 * Embeddings : faux serveur local de infra/dev (gratuit), donc pas d'étiquette @ia.
 * Chaque test crée ses documents (titre « e2e-xhr-… ») et les supprime à la fin.
 */
import { test, expect } from '@playwright/test';
import path from 'node:path';
import { readFileSync } from 'node:fs';

import { clearRateLimits } from './helpers/comptes.js';

// Les limites de débit (questions, dépôts) cumulent sur toute la suite : on les remet à zéro avant chaque test.
test.beforeEach(() => {
  clearRateLimits();
});

const FIXTURES = path.join(import.meta.dirname, 'fixtures');
const ALICE = {
  email: process.env.TEKKOS_ALICE_EMAIL ?? 'alice@tekkos.test',
  password: process.env.TEKKOS_ALICE_PASSWORD ?? process.env.TEKKOS_TEST_PASSWORD ?? '',
};
const PREFIX = `e2e-xhr-${Date.now()}`;
const TOLERATED = [/Failed to load resource: the server responded with a status of 4\d\d/];
const FILE_LABEL = 'Fichier (TXT, PDF ou DOCX)';

/** @type {string[]} */
let consoleErrors = [];

test.beforeEach(async ({ page }) => {
  test.skip(ALICE.password === '', 'TEKKOS_ALICE_PASSWORD ou TEKKOS_TEST_PASSWORD absent');
  consoleErrors = [];
  page.on('console', (message) => {
    if (message.type() !== 'error') return;
    if (!TOLERATED.some((pattern) => pattern.test(message.text()))) consoleErrors.push(message.text());
  });
  page.on('pageerror', (error) => consoleErrors.push(error.message));
  await page.addInitScript(() => {
    window.__depot = [];
    for (const name of ['upload-start', 'upload-progress', 'ingested', 'upload-error']) {
      window.addEventListener(`tekkos:${name}`, (event) =>
        window.__depot.push({ name, detail: event.detail }),
      );
    }
  });

  await page.goto('/login.php');
  await page.getByLabel('Adresse e-mail').fill(ALICE.email);
  await page.getByLabel('Mot de passe').fill(ALICE.password);
  await page.getByRole('button', { name: 'Se connecter' }).click();
  await expect(page).toHaveURL(/\/dashboard\.php$/);
});

test.afterEach(async ({ page }) => {
  if (ALICE.password !== '') {
    await page.goto('/documents.php');
    const csrf = (await page.locator('meta[name="csrf-token"]').getAttribute('content')) ?? '';
    for (const item of await page.locator('[data-document-id]').all()) {
      const title = (await item.locator('h3').textContent())?.trim() ?? '';
      if (!title.startsWith(PREFIX)) continue;
      const id = (await item.getAttribute('data-document-id')) ?? '';
      await page.request.post('/documents.php', { form: { _csrf: csrf, action: 'delete', id } });
    }
  }
  expect(consoleErrors, 'erreurs dans la console').toEqual([]);
});

/** Ouvre la page des documents et pose un repère qui disparaîtrait au moindre rechargement. */
async function openDocuments(page) {
  await page.goto('/documents.php');
  await page.evaluate(() => {
    window.__noReload = true;
  });
}

async function depot(page, name) {
  return page.evaluate((n) => window.__depot.filter((e) => e.name === n).map((e) => e.detail), name);
}

function documentRow(page, title) {
  return page
    .locator('[data-document-id]')
    .filter({ has: page.getByRole('heading', { name: title, exact: true }) });
}

test('dépôt XHR d’un TXT : progression, message, liste mise à jour sans rechargement @responsive', async ({
  page,
}) => {
  const title = `${PREFIX}-txt`;
  await openDocuments(page);
  await page.getByLabel(FILE_LABEL).setInputFiles(path.join(FIXTURES, 'procedure-remboursement.txt'));
  await page.getByLabel('Titre (facultatif)').fill(title);
  const responsePromise = page.waitForResponse((r) => r.url().endsWith('/upload.php'));
  await page.getByRole('button', { name: 'Déposer le document' }).click();
  const response = await responsePromise;
  expect(response.status()).toBe(201);
  const body = await response.json();

  const expected =
    body.chunk_count === null
      ? `Document « ${title} » ajouté.`
      : `Document « ${title} » ajouté. ${body.chunk_count} passage${body.chunk_count > 1 ? 's' : ''} ajouté`;
  await expect(page.locator('[data-flash]')).toContainText(expected);
  await expect(documentRow(page, title)).toHaveCount(1);
  await expect(documentRow(page, title).locator('.badge')).toHaveText('TXT');
  expect(await page.evaluate(() => window.__noReload)).toBe(true);
  await expect(page).toHaveURL(/\/documents\.php$/);

  // Événements du dépôt : début, progression réelle (octets envoyés), réponse 201 du serveur.
  const [start] = await depot(page, 'upload-start');
  expect(start).toMatchObject({ name: 'procedure-remboursement.txt', type: 'txt' });
  const progress = await depot(page, 'upload-progress');
  expect(progress.length).toBeGreaterThan(0);
  expect(progress.at(-1).loaded).toBe(progress.at(-1).total);
  const [ingested] = await depot(page, 'ingested');
  expect(ingested.document.id).toBe(body.document.id);

  // Formulaire remis à zéro, bouton réactivé, barre masquée.
  await expect(page.getByLabel('Titre (facultatif)')).toHaveValue('');
  await expect(page.getByRole('button', { name: 'Déposer le document' })).toBeEnabled();
  await expect(page.locator('[data-upload-status]')).toBeHidden();
  // La liste importée garde ses liens boostés par htmx.
  await documentRow(page, title)
    .getByRole('link', { name: /Modifier/ })
    .click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Modifier un document');
  expect(await page.evaluate(() => window.__noReload)).toBe(true);
});

test('un format refusé : message humain lié au champ, rien de créé, pas de rechargement', async ({
  page,
}) => {
  await openDocuments(page);
  const before = await page.locator('[data-document-id]').count();
  await page.getByLabel(FILE_LABEL).setInputFiles(path.join(FIXTURES, 'image-refusee.png'));
  await page.getByLabel('Titre (facultatif)').fill(`${PREFIX}-image`);
  await page.getByRole('button', { name: 'Déposer le document' }).click();

  await expect(page.getByRole('alert')).toHaveText(
    'Format non pris en charge. Formats acceptés : TXT, PDF (texte) et DOCX.',
  );
  await expect(page.getByLabel(FILE_LABEL)).toHaveAttribute('aria-invalid', 'true');
  await expect(page.getByLabel(FILE_LABEL)).toHaveAttribute('aria-describedby', /upload-error/);
  await expect(page.getByLabel('Titre (facultatif)')).toHaveValue(`${PREFIX}-image`);
  await expect(page.locator('[data-document-id]')).toHaveCount(before);
  expect(await depot(page, 'upload-error')).toEqual([
    {
      code: 'format_non_supporte',
      message: 'Format non pris en charge. Formats acceptés : TXT, PDF (texte) et DOCX.',
    },
  ]);
  expect(await page.evaluate(() => window.__noReload)).toBe(true);
});

test('dépôt au clavier : champ fichier, titre, puis Entrée sur le bouton', async ({ page }) => {
  const title = `${PREFIX}-clavier`;
  await openDocuments(page);
  const input = page.getByLabel(FILE_LABEL);
  await input.focus();
  await expect(input).toBeFocused();
  // Le sélecteur de fichiers du système n'est pas pilotable : le choix est simulé, le reste se fait au clavier.
  await input.setInputFiles(path.join(FIXTURES, 'procedure-remboursement.txt'));
  await page.keyboard.press('Tab');
  await expect(page.getByLabel('Titre (facultatif)')).toBeFocused();
  await page.keyboard.type(title);
  const submit = page.getByRole('button', { name: 'Déposer le document' });
  for (let i = 0; i < 5 && !(await submit.evaluate((b) => b === document.activeElement)); i += 1) {
    await page.keyboard.press('Tab');
  }
  await expect(submit).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.locator('[data-flash]')).toContainText(`Document « ${title} » ajouté.`);
  await expect(documentRow(page, title)).toHaveCount(1);
  // Le focus revient dans le formulaire (champ fichier) pour un autre dépôt.
  await expect(input).toBeFocused();
});

test('glisser-déposer sur la fenêtre : surcouche, puis dépôt', async ({ page }) => {
  const title = `${PREFIX}-glisse`;
  await openDocuments(page);
  await page.getByLabel('Titre (facultatif)').fill(title);
  const content = readFileSync(path.join(FIXTURES, 'procedure-remboursement.txt'), 'utf8');
  const transfer = await page.evaluateHandle((text) => {
    const dt = new DataTransfer();
    dt.items.add(new File([text], 'procedure.txt', { type: 'text/plain' }));
    return dt;
  }, content);
  await page.dispatchEvent('main', 'dragenter', { dataTransfer: transfer });
  await expect(page.locator('[data-drop-overlay]')).toBeVisible();
  await page.dispatchEvent('main', 'dragover', { dataTransfer: transfer });
  await page.dispatchEvent('main', 'drop', { dataTransfer: transfer });
  await expect(page.locator('[data-drop-overlay]')).toBeHidden();
  await expect(page.locator('[data-flash]')).toContainText(`Document « ${title} » ajouté.`);
  await expect(documentRow(page, title)).toHaveCount(1);
  expect(await page.evaluate(() => window.__noReload)).toBe(true);
});
