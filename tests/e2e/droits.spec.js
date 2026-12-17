/**
 * Droits sur les comptes et l'administration (P0-12, jalon H9, cahier §19).
 *
 * - /admin/ : visiteur renvoyé à la connexion, utilisateur simple 403, administrateur 200 ;
 * - compte désactivé : déconnecté à la requête suivante, puis connexion refusée ;
 * - pages de compte : réservées à une session, et toute action sans jeton CSRF reçoit 419 ;
 * - jetons API : Bruno ne peut pas révoquer un jeton d'Alice (404), dès que revoke_api_token() existe (R-B-06) ;
 * - réinitialisation : les autres sessions du compte sont fermées, dès que password_changed_at existe (R-B-12).
 * Les droits sur les documents sont dans droits-documents.spec.js.
 *
 * Le compte désactivé est un compte jetable (jamais Alice ni Bruno, utilisés par les autres suites en parallèle).
 */
import { test, expect } from '@playwright/test';
import {
  ADMIN,
  ALICE,
  BRUNO,
  clearRateLimits,
  createAccount,
  deleteAccounts,
  login,
  postForm,
  randomPassword,
  setActive,
  submitLogin,
  uniqueEmail,
  watchConsole,
} from './helpers/comptes.js';
import { linkFrom, waitForMail } from './helpers/mailpit.js';

const created = [];
let consoleErrors = [];

// Compteurs du limiteur vidés une fois : les suites précédentes (même IP) ne doivent pas bloquer celle-ci.
test.beforeAll(() => {
  clearRateLimits();
});

test.beforeEach(async ({ page }) => {
  consoleErrors = watchConsole(page);
});

test.afterEach(() => {
  expect(consoleErrors, 'erreurs dans la console').toEqual([]);
});

test.afterAll(() => {
  deleteAccounts(created);
});

function freshAccount(prefix) {
  const account = { email: uniqueEmail(prefix), password: randomPassword() };
  createAccount(account);
  created.push(account.email);
  return account;
}

const TECHNICAL = /Exception|Stack trace|\.php:\d+|SQLSTATE|PDO/;

test.describe('administration', () => {
  test('un visiteur est renvoyé vers la connexion', async ({ page }) => {
    await page.goto('/admin/');
    await expect(page).toHaveURL(/\/login\.php$/);
  });

  test('un utilisateur simple reçoit 403 sur /admin/ @responsive', async ({ page }) => {
    await login(page, BRUNO);
    const response = await page.goto('/admin/');
    expect(response?.status()).toBe(403);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Accès refusé');
    expect(await page.content()).not.toMatch(TECHNICAL);
    await expect(page.getByRole('link', { name: 'Administration' })).toHaveCount(0);
  });

  test('un administrateur accède à /admin/', async ({ page }) => {
    await login(page, ADMIN);
    const response = await page.goto('/admin/');
    expect(response?.status()).toBe(200);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Administration');
  });
});

test.describe('compte désactivé', () => {
  test('déconnecté à la requête suivante, puis connexion refusée', async ({ page }) => {
    const account = freshAccount('desactive');
    try {
      await login(page, account);
      setActive(account.email, false);

      await page.goto('/profile.php');
      await expect(page).toHaveURL(/\/login\.php$/);
      await expect(page.locator('[data-flash]')).toContainText('Votre session a été fermée');

      await submitLogin(page, account);
      await expect(page.getByRole('alert')).toContainText('Ce compte est désactivé');
    } finally {
      setActive(account.email, true);
    }
  });
});

test.describe('pages de compte', () => {
  test('profil et jetons exigent une session', async ({ page }) => {
    for (const path of ['/profile.php', '/tokens.php']) {
      await page.goto(path);
      await expect(page, path).toHaveURL(/\/login\.php$/);
    }
  });

  test('toute action de compte sans jeton CSRF reçoit 419', async ({ page, request }) => {
    const publicPosts = {
      '/register.php': { email: uniqueEmail('csrf'), password: 'x'.repeat(12) },
      '/verify.php': { action: 'resend', email: 'personne@tekkos.test' },
      '/forgot.php': { email: 'personne@tekkos.test' },
      '/reset.php': { token: 'f'.repeat(64), password: 'x'.repeat(12) },
    };
    for (const [path, form] of Object.entries(publicPosts)) {
      const response = await request.post(path, { form, maxRedirects: 0 });
      expect(response.status(), path).toBe(419);
      expect(await response.text(), path).not.toMatch(TECHNICAL);
    }

    // Pages qui exigent une session : sans session, renvoi vers la connexion ; avec session, 419 sans jeton.
    const sessionPosts = {
      '/profile.php': { action: 'identity', first_name: 'X', last_name: 'Y' },
      '/tokens.php': { action: 'create' },
    };
    const account = freshAccount('csrf');
    await login(page, account);
    for (const [path, form] of Object.entries(sessionPosts)) {
      const response = await page.request.post(path, { form, maxRedirects: 0 });
      expect(response.status(), path).toBe(419);
      expect(await response.text(), path).not.toMatch(TECHNICAL);
    }
    await page.goto('/profile.php');
    await expect(page.getByLabel('Prénom')).toHaveValue('Test');
  });

  test("Bruno ne peut pas révoquer un jeton d'Alice (404)", async ({ browser, page }) => {
    await login(page, ALICE);
    await page.goto('/tokens.php');
    test.skip(
      (await page.getByText('La liste et la révocation des jetons arrivent bientôt').count()) > 0,
      'list_api_tokens() et revoke_api_token() pas encore livrées (R-B-06)',
    );
    await page.getByLabel('Mot de passe actuel').fill(ALICE.password);
    await page.getByRole('button', { name: 'Créer un jeton' }).click();
    const aliceTokenId = await page.locator('input[name="token_id"]').first().getAttribute('value');
    expect(aliceTokenId).toMatch(/^\d+$/);

    const brunoContext = await browser.newContext();
    try {
      const bruno = await brunoContext.newPage();
      await login(bruno, BRUNO);
      const response = await postForm(bruno.request, '/tokens.php', '/tokens.php', {
        action: 'revoke',
        token_id: aliceTokenId ?? '',
      });
      expect(response.status()).toBe(404);
    } finally {
      await brunoContext.close();
    }
    await page.reload();
    await expect(page.locator(`input[name="token_id"][value="${aliceTokenId}"]`)).toHaveCount(1);
  });

  test('une action inconnue sur le profil ou les jetons reçoit 404', async ({ page }) => {
    const account = freshAccount('action');
    await login(page, account);
    for (const path of ['/profile.php', '/tokens.php']) {
      const response = await postForm(page.request, path, path, { action: 'inconnue' });
      expect(response.status(), path).toBe(404);
    }
  });
});

test.describe('sessions après réinitialisation', () => {
  // Fonctionne sans la colonne password_changed_at : la session garde une empreinte du haché du mot de passe.
  test('une réinitialisation ferme les autres sessions du compte', async ({ browser, page }) => {
    const account = freshAccount('sessions');
    await login(page, account);

    const other = await browser.newContext();
    try {
      const since = new Date(Date.now() - 2_000);
      const resetPage = await other.newPage();
      await resetPage.goto('/forgot.php');
      await resetPage.getByLabel('Adresse e-mail').fill(account.email);
      await resetPage.getByRole('button', { name: 'Recevoir le lien' }).click();
      const mail = await waitForMail(account.email, 'Réinitialisez votre mot de passe', { since });
      await resetPage.goto(linkFrom(mail, '/reset.php'));
      const newPassword = randomPassword();
      await resetPage.getByLabel('Nouveau mot de passe', { exact: true }).fill(newPassword);
      await resetPage.getByLabel('Confirmez le mot de passe').fill(newPassword);
      await resetPage.getByRole('button', { name: 'Enregistrer le mot de passe' }).click();
      await expect(resetPage).toHaveURL(/\/login\.php$/);
    } finally {
      await other.close();
    }

    await page.goto('/dashboard.php');
    await expect(page).toHaveURL(/\/login\.php$/);
  });
});
