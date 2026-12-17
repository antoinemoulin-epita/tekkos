/**
 * Crédits, achats et factures (P0-13).
 *
 * Tant que les fonctions de C manquent (get_credit_status, list_offers, purchase_offer, list_purchases,
 * get_invoice_file), les pages affichent « bientôt disponible » et invoice.php répond 404.
 * Les tests d'achat simulé et de téléchargement des factures sont écrits en entier mais ignorés
 * (test.skip) tant que la page des crédits ne propose aucune offre.
 */
import { test, expect } from '@playwright/test';
import { ALICE, BRUNO, horizontalOverflow, login, watchConsole } from './helpers/comptes.js';

const TECHNICAL = /Exception|SQLSTATE|Stack trace|\.php:\d+|Warning:|Fatal error/;

let consoleErrors = [];

test.beforeEach(async ({ page }) => {
  test.skip(ALICE.password === '' || BRUNO.password === '', 'mots de passe de test absents');
  consoleErrors = watchConsole(page);
});

test.afterEach(() => {
  expect(consoleErrors, 'erreurs dans la console').toEqual([]);
});

/** Vrai si C propose des offres achetables (fonctions de C présentes). */
async function offersAvailable(page) {
  await page.goto('/credits.php');
  return (await page.locator('[data-offer] a', { hasText: 'Choisir' }).count()) > 0;
}

test("la page des crédits et l'historique des achats s'affichent sans erreur @responsive", async ({
  page,
}) => {
  await login(page, ALICE);
  for (const url of ['/credits.php', '/purchases.php']) {
    const response = await page.goto(url);
    expect(response?.status(), url).toBe(200);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(
      url === '/credits.php' ? 'Crédits' : 'Mes achats',
    );
    expect(await page.content()).not.toMatch(TECHNICAL);
    // Sans les fonctions de C : état « bientôt disponible » ; avec elles : contenu réel. Jamais de page vide.
    const soon = await page.locator('[data-soon]').count();
    const real = await page.locator('[data-offer], [data-credits], [data-purchase-id], .empty').count();
    expect(soon + real, url).toBeGreaterThan(0);
    const overflow = await horizontalOverflow(page);
    expect(overflow, `${url} défile horizontalement`).toBeLessThanOrEqual(0);
  }
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto('/credits.php');
  const overflow = await horizontalOverflow(page);
  expect(overflow, 'crédits à 360 px').toBeLessThanOrEqual(0);
});

test("invoice.php répond 404 à Bruno pour un achat qui n'est pas le sien, et pour toute entrée invalide", async ({
  page,
}) => {
  await login(page, BRUNO);
  for (const url of [
    '/invoice.php?purchase=1&format=pdf',
    '/invoice.php?purchase=1&format=xml',
    '/invoice.php?purchase=1&format=exe',
    '/invoice.php?purchase=abc&format=pdf',
    '/invoice.php?purchase=-1&format=pdf',
    '/invoice.php',
  ]) {
    const response = await page.request.get(url);
    expect(response.status(), url).toBe(404);
    expect(await response.text()).not.toMatch(TECHNICAL);
  }
  await page.goto('/credits.php?offer=offre-inexistante');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Page introuvable');
});

test('un visiteur est renvoyé vers la connexion', async ({ page }) => {
  for (const url of ['/credits.php', '/purchases.php', '/invoice.php?purchase=1&format=pdf']) {
    await page.goto(url);
    await expect(page, url).toHaveURL(/\/login\.php$/);
  }
});

test("achat simulé d'Alice, factures PDF et XML téléchargées, refusées à Bruno", async ({
  page,
  browser,
}) => {
  await login(page, ALICE);
  test.skip(!(await offersAvailable(page)), 'fonctions de C absentes (list_offers, purchase_offer)');
  const before = await page.locator('[data-credits]').textContent();

  const offer = page.locator('[data-offer]').first();
  await offer.getByRole('link', { name: /Choisir/ }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText("Confirmer l'achat");

  // Adresse incomplète : refus côté serveur, valeurs gardées, message lié au champ.
  await page.getByLabel('Nom ou raison sociale').fill('Alice Martin');
  await page.getByLabel('Adresse', { exact: true }).fill('');
  await page.getByLabel('Code postal').fill('75001');
  await page.getByLabel('Ville').fill('Paris');
  await page.getByLabel('Pays').fill('France');
  await page.getByLabel('Adresse', { exact: true }).evaluate((input) => input.removeAttribute('required'));
  await page.getByRole('button', { name: "Confirmer l'achat simulé" }).click();
  await expect(page.getByLabel('Adresse', { exact: true })).toHaveAttribute('aria-invalid', 'true');
  await expect(page.getByLabel('Nom ou raison sociale')).toHaveValue('Alice Martin');

  await page.getByLabel('Adresse', { exact: true }).fill('1 rue de la Paix');
  await page.getByRole('button', { name: "Confirmer l'achat simulé" }).click();
  await expect(page).toHaveURL(/\/purchases\.php$/);
  await expect(page.getByText('Achat simulé confirmé')).toBeVisible();

  const row = page.locator('[data-purchase-id]').first();
  const purchaseId = (await row.getAttribute('data-purchase-id')) ?? '';
  expect(purchaseId).toMatch(/^\d+$/);

  const pdf = await page.request.get(`/invoice.php?purchase=${purchaseId}&format=pdf`);
  expect(pdf.status()).toBe(200);
  expect(pdf.headers()['content-type']).toContain('application/pdf');
  expect(pdf.headers()['x-content-type-options']).toBe('nosniff');
  expect(pdf.headers()['content-disposition']).toContain("filename*=UTF-8''");
  expect(pdf.headers()['cache-control']).toContain('private');
  expect((await pdf.body()).subarray(0, 5).toString()).toBe('%PDF-');

  const xml = await page.request.get(`/invoice.php?purchase=${purchaseId}&format=xml`);
  expect(xml.status()).toBe(200);
  expect(xml.headers()['content-type']).toMatch(/xml/);
  expect(await xml.text()).toMatch(/^\s*<\?xml|^\s*</);

  await page.goto('/credits.php');
  expect(await page.locator('[data-credits]').textContent()).not.toBe(before);

  const brunoContext = await browser.newContext();
  try {
    const bruno = await brunoContext.newPage();
    await login(bruno, BRUNO);
    for (const format of ['pdf', 'xml']) {
      const response = await bruno.request.get(`/invoice.php?purchase=${purchaseId}&format=${format}`);
      expect(response.status(), `facture ${format} d'Alice pour Bruno`).toBe(404);
    }
  } finally {
    await brunoContext.close();
  }
});
