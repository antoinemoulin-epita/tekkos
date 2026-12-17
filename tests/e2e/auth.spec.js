/**
 * Connexion et déconnexion (P0-04) : parcours d'Alice, mauvais mot de passe, déconnexion,
 * page protégée sans session, POST sans jeton CSRF.
 *
 * Identifiants lus dans l'environnement, jamais écrits dans le dépôt :
 *   TEKKOS_ALICE_EMAIL (défaut alice@tekkos.test), TEKKOS_ALICE_PASSWORD,
 *   ou TEKKOS_TEST_PASSWORD (mot de passe commun des comptes de test locaux).
 * Sans mot de passe, les tests qui se connectent sont ignorés (les autres tournent).
 */
import { test, expect } from '@playwright/test';

const ALICE = {
  email: process.env.TEKKOS_ALICE_EMAIL ?? 'alice@tekkos.test',
  password: process.env.TEKKOS_ALICE_PASSWORD ?? process.env.TEKKOS_TEST_PASSWORD ?? '',
};

/**
 * Messages de la console tolérés : Chromium signale chaque réponse 4xx d'une requête htmx
 * (« Failed to load resource »), or un mauvais mot de passe répond 422 et un POST sans jeton 419.
 */
const TOLERATED = [/Failed to load resource: the server responded with a status of 4\d\d/];

/** @type {string[]} */
let consoleErrors = [];

test.beforeEach(async ({ page }) => {
  consoleErrors = [];
  page.on('console', (message) => {
    if (message.type() !== 'error') return;
    const text = message.text();
    if (!TOLERATED.some((pattern) => pattern.test(text))) consoleErrors.push(text);
  });
  page.on('pageerror', (error) => consoleErrors.push(error.message));
});

test.afterEach(() => {
  expect(consoleErrors, 'erreurs dans la console').toEqual([]);
});

/** Remplit et envoie le formulaire de connexion. */
async function submitLogin(page, email, password) {
  await page.goto('/login.php');
  await page.getByLabel('Adresse e-mail').fill(email);
  await page.getByLabel('Mot de passe').fill(password);
  await page.getByRole('button', { name: 'Se connecter' }).click();
}

/** Ouvre le menu mobile s'il est replié (sous 768 px, avec JS). */
async function openMenuIfNeeded(page) {
  const toggle = page.locator('[data-nav-toggle]');
  if (await toggle.isVisible()) {
    if ((await toggle.getAttribute('aria-expanded')) !== 'true') await toggle.click();
  }
}

test.describe('connexion', () => {
  test('Alice se connecte et arrive sur son tableau de bord @responsive', async ({ page }) => {
    test.skip(ALICE.password === '', 'TEKKOS_ALICE_PASSWORD ou TEKKOS_TEST_PASSWORD absent');
    await submitLogin(page, ALICE.email, ALICE.password);
    await expect(page).toHaveURL(/\/dashboard\.php$/);
    await expect(page.getByRole('heading', { level: 1 })).toContainText('Bonjour');
    await expect(page.locator('#page')).toHaveAttribute('data-page', 'dashboard');
  });

  test('un mauvais mot de passe donne un message unique, sans dire ce qui est faux', async ({ page }) => {
    await submitLogin(page, ALICE.email, 'mauvais-mot-de-passe-123');
    await expect(page).toHaveURL(/\/login\.php$/);
    await expect(page.getByRole('alert')).toContainText('E-mail ou mot de passe incorrect.');
    await expect(page.getByLabel('Adresse e-mail')).toHaveValue(ALICE.email);
    await expect(page.getByLabel('Mot de passe')).toHaveValue('');

    // Une adresse inconnue donne exactement le même message.
    await submitLogin(page, 'personne@tekkos.test', 'mauvais-mot-de-passe-123');
    await expect(page.getByRole('alert')).toContainText('E-mail ou mot de passe incorrect.');
  });

  test("Alice se déconnecte (POST avec CSRF) et perd l'accès au tableau de bord @responsive", async ({
    page,
  }) => {
    test.skip(ALICE.password === '', 'TEKKOS_ALICE_PASSWORD ou TEKKOS_TEST_PASSWORD absent');
    await submitLogin(page, ALICE.email, ALICE.password);
    await expect(page).toHaveURL(/\/dashboard\.php$/);

    await openMenuIfNeeded(page);
    await page.getByRole('button', { name: 'Déconnexion' }).click();
    await expect(page).toHaveURL(/\/login\.php$/);
    await expect(page.locator('[data-flash]')).toContainText('Vous êtes déconnecté.');

    await page.goto('/dashboard.php');
    await expect(page).toHaveURL(/\/login\.php$/);
  });
});

test.describe('accès et CSRF', () => {
  test('/dashboard.php sans session redirige vers la connexion', async ({ page }) => {
    await page.goto('/dashboard.php');
    await expect(page).toHaveURL(/\/login\.php$/);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Connexion');
  });

  test('un POST sans jeton CSRF reçoit une page 419 humaine', async ({ request }) => {
    for (const path of ['/login.php', '/logout.php']) {
      const response = await request.post(path, {
        form: { email: ALICE.email, password: 'peu-importe-123456' },
        maxRedirects: 0,
      });
      expect(response.status(), path).toBe(419);
      const body = await response.text();
      expect(body).toContain('Session expirée');
      expect(body).not.toMatch(/Exception|Stack trace|\.php:\d+|SQLSTATE/);
    }
  });

  test('un POST avec un faux jeton CSRF reçoit aussi 419', async ({ request }) => {
    await request.get('/login.php');
    const response = await request.post('/login.php', {
      form: { _csrf: 'faux', email: ALICE.email, password: 'peu-importe-123456' },
      maxRedirects: 0,
    });
    expect(response.status()).toBe(419);
  });

  test('les en-têtes de sécurité sont présents', async ({ request }) => {
    const response = await request.get('/login.php');
    const headers = response.headers();
    expect(headers['content-security-policy']).toContain("script-src 'self'");
    expect(headers['content-security-policy']).toContain("frame-ancestors 'none'");
    expect(headers['x-content-type-options']).toBe('nosniff');
    expect(headers['referrer-policy']).toBe('strict-origin-when-cross-origin');
  });
});
