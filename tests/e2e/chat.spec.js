/**
 * Assistant, version de base (P0-07) : une question donne une réponse (chat_answer de C) ou, en repli,
 * les passages trouvés ; une question hors sujet donne « introuvable » avec la distance et le seuil.
 *
 * Embeddings : faux serveur local de infra/dev (gratuit), LLM : LLM_PROVIDER=fake par défaut.
 * Pas d'étiquette @ia tant que ces réglages locaux sont ceux par défaut.
 * Le test crée son document (titre unique « e2e-chat-… ») et le supprime à la fin.
 */
import { test, expect } from '@playwright/test';
import path from 'node:path';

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
const PREFIX = `e2e-chat-${Date.now()}`;
const TOLERATED = [/Failed to load resource: the server responded with a status of 4\d\d/];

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

/** Dépose la procédure de remboursement (le plafond du repas, 25 euros, y figure). */
async function uploadProcedure(page) {
  await page.goto('/documents.php');
  await page
    .getByLabel('Fichier (TXT, PDF ou DOCX)')
    .setInputFiles(path.join(FIXTURES, 'procedure-remboursement.txt'));
  await page.getByLabel('Titre (facultatif)').fill(`${PREFIX}-procedure`);
  await page.getByRole('button', { name: 'Déposer le document' }).click();
  await expect(page.locator('[data-flash]')).toContainText('ajouté');
}

async function ask(page, question) {
  await page.goto('/chat.php');
  await page.getByLabel('Votre question').fill(question);
  await page.getByRole('button', { name: 'Poser la question' }).click();
}

test('une question donne la réponse ou les passages, avec la source et sa distance @responsive', async ({
  page,
}) => {
  await uploadProcedure(page);
  await ask(page, 'Quel est le plafond de remboursement du repas ?');

  const result = page.locator('[data-chat-result]');
  // Avec chat_answer() de C : « Réponse » ; sinon le repli annoncé.
  await expect(result.getByRole('heading', { level: 2 })).toHaveText(
    /^(Réponse|Passages trouvés \(réponse IA bientôt disponible\))$/,
  );
  const source = result
    .locator('[data-source]')
    .filter({ hasText: `${PREFIX}-procedure` })
    .first();
  await expect(source).toBeVisible();
  await expect(source).toContainText('25 euros');
  await expect(source).toContainText(/distance \d,\d\d/);
  await expect(source.locator('.badge')).toHaveText('TXT');
  // La question reste dans le champ pour être reformulée.
  await expect(page.getByLabel('Votre question')).toHaveValue(
    'Quel est le plafond de remboursement du repas ?',
  );
});

test('une question hors sujet donne « introuvable » avec la distance et le seuil', async ({ page }) => {
  await uploadProcedure(page);
  await ask(page, 'Combien coûte un abonnement à la salle de sport du quartier ?');

  const result = page.locator('[data-chat-result]');
  await expect(result.getByRole('heading', { level: 2 })).toHaveText('Information introuvable');
  await expect(result).toContainText('Je ne trouve pas cette information dans vos documents.');
  await expect(result).toContainText(/Passage le plus proche : distance \d,\d\d \(seuil \d,\d\d\)\./);
  await expect(result.locator('[data-source]')).toHaveCount(0);
});

test('une question vide est refusée par le serveur avec un message lié au champ', async ({ page }) => {
  await uploadProcedure(page);
  await page.goto('/chat.php');
  const field = page.getByLabel('Votre question');
  await field.fill('   ');
  await field.evaluate((input) => input.removeAttribute('required'));
  await page.getByRole('button', { name: 'Poser la question' }).click();

  await expect(field).toHaveAttribute('aria-invalid', 'true');
  await expect(page.locator('#question-error')).toHaveText('Écrivez votre question.');
});

test('un POST sans jeton CSRF sur /chat.php reçoit 419', async ({ page }) => {
  const response = await page.request.post('/chat.php', { form: { question: 'Bonjour ?' }, maxRedirects: 0 });
  expect(response.status()).toBe(419);
});
