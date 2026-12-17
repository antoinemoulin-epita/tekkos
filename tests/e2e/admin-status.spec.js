/**
 * Statut IA de l'administration (M9, palier 4) : /admin/status.php.
 *
 * - un utilisateur reçoit 403 en GET, en POST (même avec son jeton CSRF valable) et en JSON ;
 * - un visiteur est renvoyé vers la connexion ;
 * - l'admin voit la page : statut des fournisseurs (ou « bientôt disponible » tant que ai_status() de C manque),
 *   interrupteur de panne (désactivé avec une explication tant que chaos_set() manque), mention des 10 minutes ;
 * - un POST sans jeton CSRF reçoit 419 (page ou JSON) ;
 * - réponse JSON {providers, chaos: {on, until}} si Accept: application/json ;
 * - accessibilité (axe) et aucun défilement horizontal.
 *
 * Aucun test ne lance réellement la panne : elle toucherait tous les utilisateurs du site local pendant 10 minutes.
 */
import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { ADMIN, BRUNO, horizontalOverflow, login, postForm, watchConsole } from './helpers/comptes.js';

const URL = '/admin/status.php';
const TECHNICAL = /Exception|SQLSTATE|Stack trace|\.php:\d+|Warning:|Fatal error/;

test.beforeEach(() => {
  test.skip(ADMIN.password === '' || BRUNO.password === '', 'mots de passe de test absents');
});

test('un utilisateur reçoit 403 en GET, en POST et en JSON', async ({ page }) => {
  const errors = watchConsole(page);
  await login(page, BRUNO);
  for (const target of [URL, `${URL}?confirm=on`]) {
    const response = await page.request.get(target);
    expect(response.status(), target).toBe(403);
    expect(await response.text()).not.toMatch(TECHNICAL);
  }
  for (const state of ['on', 'off']) {
    const response = await postForm(page.request, '/dashboard.php', URL, { state });
    expect(response.status(), `POST state=${state}`).toBe(403);
  }
  const json = await page.request.get(URL, { headers: { Accept: 'application/json' } });
  expect(json.status()).toBe(403);
  expect(await json.json()).toMatchObject({ error: 'acces_refuse' });

  await page.goto(URL);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Accès refusé');
  await expect(page.getByText('Simuler une panne')).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('un visiteur est renvoyé vers la connexion', async ({ page }) => {
  await page.goto(URL);
  await expect(page).toHaveURL(/\/login\.php$/);
});

test("l'admin voit le statut IA et l'interrupteur de panne @responsive", async ({ page }) => {
  const errors = watchConsole(page);
  await login(page, ADMIN);
  await page.goto('/admin/');
  await page
    .getByRole('navigation', { name: 'Administration' })
    .getByRole('link', { name: 'Statut IA' })
    .click();
  await expect(page).toHaveURL(/\/admin\/status\.php$/);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Statut IA');
  await expect(
    page.getByRole('navigation', { name: 'Administration' }).getByRole('link', { name: 'Statut IA' }),
  ).toHaveAttribute('aria-current', 'page');

  const status = page.locator('[data-ai-status]');
  const hasProviders = (await status.locator('table').count()) > 0;
  if (!hasProviders) {
    // ai_status() de C pas encore livrée (ou en erreur) : état annoncé, jamais de message technique.
    await expect(status.locator('[data-soon], [role="alert"], [role="status"]')).toHaveCount(1);
  }

  const chaos = page.locator('[data-chaos]');
  await expect(
    chaos.getByRole('heading', { name: 'Simuler une panne du fournisseur principal' }),
  ).toBeVisible();
  await expect(chaos).toContainText('se coupe seule après 10 minutes');
  if ((await chaos.locator('[data-soon]').count()) > 0) {
    await expect(chaos.getByRole('button', { name: 'Simuler une panne' })).toBeDisabled();
  } else {
    // chaos_set() livrée : la panne demande une confirmation (sans JS), sans rien lancer ici.
    const start = chaos.getByRole('link', { name: 'Simuler une panne' });
    if ((await start.count()) > 0) {
      await start.click();
      await expect(page.getByRole('heading', { level: 1 })).toHaveText('Simuler une panne ?');
      await page.getByRole('link', { name: 'Annuler' }).click();
      await expect(page).toHaveURL(/\/admin\/status\.php$/);
    }
  }
  await expect(page.locator('main')).not.toContainText(TECHNICAL);

  const axe = await new AxeBuilder({ page }).analyze();
  expect(axe.violations.filter((v) => ['serious', 'critical'].includes(v.impact ?? ''))).toEqual([]);
  expect(await horizontalOverflow(page)).toBeLessThanOrEqual(0);
  expect(errors).toEqual([]);
});

test('un POST sans jeton CSRF reçoit 419, en page comme en JSON', async ({ page }) => {
  await login(page, ADMIN);
  const html = await page.request.post(URL, { form: { state: 'on' }, maxRedirects: 0 });
  expect(html.status()).toBe(419);
  expect(await html.text()).toContain('Session expirée');
  const json = await page.request.post(URL, {
    form: { state: 'on', _csrf: 'f'.repeat(64) },
    headers: { Accept: 'application/json' },
    maxRedirects: 0,
  });
  expect(json.status()).toBe(419);
  expect(await json.json()).toMatchObject({ error: 'csrf' });
});

test('un état inconnu est refusé, même avec un jeton valable', async ({ page }) => {
  await login(page, ADMIN);
  const response = await postForm(page.request, URL, URL, { state: 'maybe' });
  expect(response.status()).toBe(404);
});

test("l'admin lit le statut en JSON", async ({ page }) => {
  await login(page, ADMIN);
  const response = await page.request.get(URL, { headers: { Accept: 'application/json' } });
  expect(response.status()).toBe(200);
  expect(response.headers()['content-type']).toContain('application/json');
  expect(response.headers()['vary'] ?? '').toContain('Accept');
  const body = await response.json();
  expect(body).toHaveProperty('providers');
  expect(body.providers === null || Array.isArray(body.providers)).toBe(true);
  expect(body.chaos).toHaveProperty('on');
  expect(body.chaos).toHaveProperty('until');
  expect(typeof body.chaos.available).toBe('boolean');
});
