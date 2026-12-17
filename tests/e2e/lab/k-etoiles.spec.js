/**
 * M5 sur le vrai site (projet « gpu » : le monde 3D tourne) : les K étoiles allumées sont exactement les
 * sources listées en HTML (THE_PLAN §6 M5, critère d'acceptation).
 *
 * Le régisseur écrit, en local seulement (<html data-env="local">), les chunk_id donnés à la galaxie dans
 * html[data-hits] (dans l'ordre des rangs) et ceux trouvés comme étoiles dans html[data-hits-lit].
 * Tant que list_chunk_refs() de B (R-B-01) manque, la galaxie n'a pas d'étoiles : data-hits-lit est vide
 * et le test le note (annotation) au lieu de conclure sur les étoiles.
 *
 * Embeddings : faux serveur local de infra/dev ; LLM : faux fournisseur ou repli. Pas d'étiquette @ia.
 */
import { test, expect } from '@playwright/test';
import path from 'node:path';

const FIXTURES = path.join(import.meta.dirname, '..', 'fixtures');
const ALICE = {
  email: process.env.TEKKOS_ALICE_EMAIL ?? 'alice@tekkos.test',
  password: process.env.TEKKOS_ALICE_PASSWORD ?? process.env.TEKKOS_TEST_PASSWORD ?? '',
};
const PREFIX = `e2e-etoiles-${Date.now()}`;
/** 4xx voulus ; 501 de source.php tant que get_chunk() de B manque. */
const TOLERATED = [/Failed to load resource: the server responded with a status of (4\d\d|501)/];
const QUESTION = 'Quel est le plafond de remboursement du repas ?';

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
    window.__flux = [];
    for (const name of ['retrieval', 'answer-done', 'notfound']) {
      window.addEventListener(`tekkos:${name}`, (event) =>
        window.__flux.push({ name, detail: event.detail }),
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

/** @param {import('@playwright/test').Page} page @param {string} file @param {string} title */
async function upload(page, file, title) {
  await page.goto('/documents.php');
  await page.getByLabel('Fichier (TXT, PDF ou DOCX)').setInputFiles(path.join(FIXTURES, file));
  await page.getByLabel('Titre (facultatif)').fill(title);
  await page.getByRole('button', { name: 'Déposer le document' }).click();
  await expect(page.locator('[data-flash]')).toContainText('ajouté');
}

test('les étoiles allumées sont exactement les sources listées en HTML', async ({ page }, testInfo) => {
  test.setTimeout(90_000);
  await upload(page, 'procedure-remboursement.txt', `${PREFIX}-procedure`);
  await upload(page, 'reglement-interieur.docx', `${PREFIX}-reglement`);

  await page.goto('/chat.php?quality=haute');
  await page.waitForFunction(() => document.documentElement.dataset.world === 'ready', null, {
    timeout: 20_000,
  });
  await expect(page.locator('html')).toHaveAttribute('data-env', 'local');
  const galaxy = await page.evaluate(() => fetch('/galaxy_data.php').then((r) => r.json()));

  await page.getByLabel('Votre question').fill(QUESTION);
  await page.getByRole('button', { name: 'Poser la question' }).click();
  await page.waitForFunction(
    () => window.__flux.some((e) => e.name === 'answer-done' || e.name === 'notfound'),
    null,
    { timeout: 30_000 },
  );
  const notfound = await page.evaluate(() => window.__flux.some((e) => e.name === 'notfound'));
  test.skip(notfound, 'question hors du corpus selon le faux serveur d’embeddings : aucune source listée');

  // Sources listées en HTML (ordre des rangs) et rangs donnés à la galaxie par le régisseur.
  const listed = page.locator('[data-chat-result] [data-source]');
  await expect(listed.first()).toBeVisible();
  const html = await listed.evaluateAll((items) =>
    items.map((li) => Number(li.getAttribute('data-chunk-id'))),
  );
  await expect(page.locator('html')).toHaveAttribute('data-hits', html.join(','), { timeout: 10_000 });

  const lit = ((await page.locator('html').getAttribute('data-hits-lit')) ?? '')
    .split(',')
    .filter(Boolean)
    .map(Number);
  if (galaxy.stars_available) {
    expect(lit).toEqual(html);
  } else {
    expect(lit).toEqual([]);
    testInfo.annotations.push({
      type: 'à revoir',
      description:
        'list_chunk_refs() de B absente (R-B-01) : la galaxie n’a pas d’étoiles, seuls les rangs donnés au monde sont comparés.',
    });
  }

  // Question multi-documents : le top couvre-t-il les deux constellations ?
  const [retrieval] = await page.evaluate(() =>
    window.__flux.filter((e) => e.name === 'retrieval').map((e) => e.detail),
  );
  const documents = new Set(retrieval.top.map((t) => t.document_id));
  testInfo.annotations.push({ type: 'documents du top', description: String(documents.size) });
});

test('dépôt avec le monde (M4) : la feuille suit l’envoi, le compteur décoratif ne contredit jamais chunk_count', async ({
  page,
}) => {
  test.setTimeout(60_000);
  await page.goto('/documents.php?quality=haute');
  await page.waitForFunction(() => document.documentElement.dataset.world === 'ready', null, {
    timeout: 20_000,
  });
  const responsePromise = page.waitForResponse(
    (r) => r.url().endsWith('/upload.php') && r.request().method() === 'POST',
  );
  await page
    .getByLabel('Fichier (TXT, PDF ou DOCX)')
    .setInputFiles(path.join(FIXTURES, 'procedure-remboursement.txt'));
  await page.getByLabel('Titre (facultatif)').fill(`${PREFIX}-depot`);
  await page.getByRole('button', { name: 'Déposer le document' }).click();
  const body = await (await responsePromise).json();
  await expect(page.locator('[data-flash]')).toContainText('ajouté');
  const counter = page.locator('[data-upload-counter] p').first();
  if (Number.isInteger(body.chunk_count) && body.chunks?.length) {
    // Le compteur finit sur N = chunk_count (jamais plus pendant le défilement).
    await expect(counter).toHaveText(new RegExp(`^${body.chunk_count} passages? ajoutés?$`), {
      timeout: 10_000,
    });
  } else {
    // Sans list_chunk_refs (R-B-01) : pas de particules, pas de compteur ; le message HTML suffit.
    await expect(counter).toBeHidden();
  }
  await expect(page.locator('html')).toHaveAttribute('data-world', 'ready');
});
