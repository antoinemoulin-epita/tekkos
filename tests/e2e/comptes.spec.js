/**
 * Comptes (P0-08 à P0-11) : inscription avec lecture du lien dans Mailpit, validation à usage unique,
 * messages neutres, mot de passe oublié de bout en bout, profil et changement de mot de passe,
 * jeton API créé, affiché une fois puis utilisé avec curl sur /api.php/documents.
 * Sécurité : validation du lien avec le mot de passe (S1), limitation qui résiste au changement de cookie (S2),
 * sessions fermées après un changement de mot de passe (S3), mot de passe exigé pour un jeton (S4),
 * limites d'envoi d'e-mails par adresse (S5). Les compteurs du limiteur sont vidés avant chaque test.
 *
 * Comptes jetables (adresse unique en @tekkos.test, mot de passe aléatoire), supprimés à la fin.
 * Mailpit doit tourner (docker compose -f infra/dev/compose.yaml up -d).
 */
import { test, expect } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import AxeBuilder from '@axe-core/playwright';
import { waitForMail, countMails, linkFrom } from './helpers/mailpit.js';
import {
  ALICE,
  clearRateLimits,
  createAccount,
  deleteAccounts,
  expireResetLink,
  hasUserColumn,
  login,
  logoutFromMenu,
  postForm,
  randomPassword,
  submitLogin,
  uniqueEmail,
  watchConsole,
} from './helpers/comptes.js';

/** Adresses créées pendant les tests, supprimées à la fin. */
const created = [];
let consoleErrors = [];

test.beforeEach(async ({ page }) => {
  clearRateLimits();
  consoleErrors = watchConsole(page);
});

test.afterEach(() => {
  expect(consoleErrors, 'erreurs dans la console').toEqual([]);
});

test.afterAll(() => {
  deleteAccounts(created);
});

/** Instant de référence pour ne lire que les e-mails arrivés après (marge pour l'horloge du conteneur). */
function now() {
  return new Date(Date.now() - 2_000);
}

/** Compte validé et actif, créé en ligne de commande. */
function freshAccount(prefix) {
  const account = { email: uniqueEmail(prefix), password: randomPassword() };
  createAccount(account);
  created.push(account.email);
  return account;
}

async function fillRegister(page, { first, last, email, password, confirm = password }) {
  await page.getByLabel('Prénom').fill(first);
  await page.getByLabel('Nom', { exact: true }).fill(last);
  await page.getByLabel('Adresse e-mail').fill(email);
  await page.getByLabel('Mot de passe', { exact: true }).fill(password);
  await page.getByLabel('Confirmez le mot de passe').fill(confirm);
  await page.getByRole('button', { name: 'Créer mon compte' }).click();
}

test.describe('inscription', () => {
  test('inscription, e-mail dans Mailpit, validation à usage unique, connexion @responsive', async ({
    page,
  }) => {
    const account = { email: uniqueEmail('inscription'), password: randomPassword() };
    created.push(account.email);
    const since = now();

    await page.goto('/register.php');
    const axe = await new AxeBuilder({ page }).analyze();
    expect(axe.violations.filter((v) => ['serious', 'critical'].includes(v.impact ?? ''))).toEqual([]);

    // Adresse en majuscules : enregistrée en minuscules.
    await fillRegister(page, {
      first: 'Carla',
      last: 'Test',
      email: account.email.toUpperCase(),
      password: account.password,
    });
    await expect(page).toHaveURL(/\/verify\.php\?sent=1$/);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Vérifiez vos e-mails');

    // Tant que l'adresse n'est pas validée, la connexion est refusée avec un lien de renvoi.
    await submitLogin(page, account);
    await expect(page.getByRole('alert')).toContainText("n'est pas encore validée");
    await expect(page.getByRole('link', { name: 'Renvoyer le lien de validation' })).toBeVisible();

    const mail = await waitForMail(account.email, 'Validez votre adresse', { since });
    const link = linkFrom(mail, '/verify.php');
    expect(mail.HTML).toContain('Valider mon adresse');
    // Le prénom saisi à l'inscription n'est pas repris dans un e-mail envoyé à une adresse non validée.
    expect(mail.Text).not.toContain('Carla');
    expect(mail.Text).toContain('Bonjour,');

    await page.goto(link);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Valider votre adresse e-mail');
    await page.getByLabel("Mot de passe choisi à l'inscription").fill(account.password);
    await page.getByRole('button', { name: 'Valider mon adresse' }).click();
    await expect(page).toHaveURL(/\/login\.php$/);
    await expect(page.locator('[data-flash]')).toContainText('Votre adresse e-mail est validée');

    // Le lien ne marche qu'une fois.
    const again = await page.goto(link);
    expect(again?.status()).toBe(410);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Lien invalide ou expiré');

    await login(page, account);
    await expect(page.getByRole('heading', { level: 1 })).toContainText('Bonjour, Carla');
  });

  test('le lien de validation exige le mot de passe choisi à l’inscription (S1)', async ({ page }) => {
    // Scénario : quelqu'un inscrit l'adresse d'une autre personne avec son propre mot de passe.
    // La titulaire reçoit le lien mais ne connaît pas ce mot de passe : elle ne peut pas valider ce compte.
    const victim = { email: uniqueEmail('victime'), password: randomPassword() };
    created.push(victim.email);
    const since = now();
    await page.goto('/register.php');
    await fillRegister(page, {
      first: 'Intrus',
      last: 'Test',
      email: victim.email,
      password: victim.password,
    });
    await expect(page).toHaveURL(/\/verify\.php\?sent=1$/);

    const link = linkFrom(await waitForMail(victim.email, 'Validez votre adresse', { since }), '/verify.php');
    await page.goto(link);
    const field = page.getByLabel("Mot de passe choisi à l'inscription");
    await field.fill('pas-le-mot-de-passe-choisi');
    await page.getByRole('button', { name: 'Valider mon adresse' }).click();
    await expect(page.locator('#password-error')).toHaveText('Mot de passe incorrect.');
    await expect(field).toHaveAttribute('aria-invalid', 'true');
    await expect(field).toHaveAttribute('aria-describedby', 'password-error');
    await expect(field).toHaveValue('');

    // Le compte reste non validé.
    await submitLogin(page, victim);
    await expect(page.getByRole('alert')).toContainText("n'est pas encore validée");

    // Sans le mot de passe, un POST direct est refusé lui aussi.
    const token = new URL(link).searchParams.get('token') ?? '';
    const direct = await postForm(page.request, link, '/verify.php', { action: 'confirm', token });
    expect(direct.status()).toBe(422);

    // Le lien reste valable pour la personne qui connaît le mot de passe.
    await page.goto(link);
    await page.getByLabel("Mot de passe choisi à l'inscription").fill(victim.password);
    await page.getByRole('button', { name: 'Valider mon adresse' }).click();
    await expect(page).toHaveURL(/\/login\.php$/);
    await expect(page.locator('[data-flash]')).toContainText('Votre adresse e-mail est validée');
  });

  test('adresse déjà prise : même message, et le titulaire est prévenu par e-mail', async ({ page }) => {
    const since = now();
    await page.goto('/register.php');
    await fillRegister(page, {
      first: 'Intrus',
      last: 'Test',
      email: ALICE.email,
      password: randomPassword(),
    });
    await expect(page).toHaveURL(/\/verify\.php\?sent=1$/);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Vérifiez vos e-mails');

    const mail = await waitForMail(ALICE.email, 'Tentative de création de compte', { since });
    expect(mail.Text).toContain("Quelqu'un a essayé de créer un compte");
    expect(mail.Text).not.toMatch(/token=/);
    expect(mail.Text).not.toContain('Intrus');
  });

  test('les erreurs sont signalées champ par champ, sans réafficher le mot de passe', async ({ page }) => {
    await page.goto('/register.php');
    await fillRegister(page, {
      first: 'Carla',
      last: '',
      email: 'pas-une-adresse',
      password: 'court',
      confirm: 'autre',
    });
    await expect(page).toHaveURL(/\/register\.php$/);
    await expect(page.getByRole('alert')).toContainText('Le formulaire contient des erreurs');

    const password = page.getByLabel('Mot de passe', { exact: true });
    await expect(password).toHaveAttribute('aria-invalid', 'true');
    await expect(password).toHaveValue('');
    await expect(page.locator('#password-error')).toContainText('au moins 12 caractères');
    await expect(page.locator('#password_confirm-error')).toContainText('différents');
    await expect(page.locator('#email-error')).toContainText('adresse e-mail valide');
    await expect(page.locator('#last_name-error')).toContainText('obligatoire');
    await expect(page.getByLabel('Prénom')).toHaveValue('Carla');
    await expect(page.getByLabel('Adresse e-mail')).toHaveValue('pas-une-adresse');
  });
});

test.describe('mot de passe oublié', () => {
  test('demande, lien de Mailpit, nouveau mot de passe, lien à usage unique @responsive', async ({
    page,
  }) => {
    const account = freshAccount('oubli');
    const since = now();

    await page.goto('/login.php');
    await page.getByRole('link', { name: 'Mot de passe oublié ?' }).click();
    await expect(page).toHaveURL(/\/forgot\.php$/);
    await page.getByLabel('Adresse e-mail').fill(account.email);
    await page.getByRole('button', { name: 'Recevoir le lien' }).click();
    await expect(page.locator('[data-flash]')).toContainText(
      "Si un compte existe pour cette adresse, un e-mail vient d'être envoyé.",
    );

    const mail = await waitForMail(account.email, 'Réinitialisez votre mot de passe', { since });
    const link = linkFrom(mail, '/reset.php');
    expect(mail.Text).toContain('expire dans 60 minutes');

    const newPassword = randomPassword();
    await page.goto(link);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Nouveau mot de passe');
    // Confirmation différente : refus, le lien reste valable.
    await page.getByLabel('Nouveau mot de passe', { exact: true }).fill(newPassword);
    await page.getByLabel('Confirmez le mot de passe').fill(`${newPassword}x`);
    await page.getByRole('button', { name: 'Enregistrer le mot de passe' }).click();
    await expect(page.locator('#password_confirm-error')).toContainText('différents');

    await page.getByLabel('Nouveau mot de passe', { exact: true }).fill(newPassword);
    await page.getByLabel('Confirmez le mot de passe').fill(newPassword);
    await page.getByRole('button', { name: 'Enregistrer le mot de passe' }).click();
    await expect(page).toHaveURL(/\/login\.php$/);
    await expect(page.locator('[data-flash]')).toContainText('Votre mot de passe a été modifié');

    // Ancien mot de passe refusé, nouveau accepté.
    await submitLogin(page, account);
    await expect(page.getByRole('alert')).toContainText('E-mail ou mot de passe incorrect.');
    await login(page, { email: account.email, password: newPassword });

    // Le lien ne marche qu'une fois.
    const again = await page.goto(link);
    expect(again?.status()).toBe(410);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Lien invalide ou expiré');
  });

  test('un lien de réinitialisation expiré est refusé', async ({ page }) => {
    const account = freshAccount('expire');
    const since = now();
    await page.goto('/forgot.php');
    await page.getByLabel('Adresse e-mail').fill(account.email);
    await page.getByRole('button', { name: 'Recevoir le lien' }).click();
    const link = linkFrom(
      await waitForMail(account.email, 'Réinitialisez votre mot de passe', { since }),
      '/reset.php',
    );

    expireResetLink(account.email);
    const response = await page.goto(link);
    expect(response?.status()).toBe(410);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Lien invalide ou expiré');
    await expect(page.getByRole('link', { name: 'Demander un nouveau lien' })).toBeVisible();
  });

  test('adresse inconnue : même message neutre, aucun e-mail envoyé', async ({ request }) => {
    const unknown = uniqueEmail('inconnu');
    const since = now();
    const response = await postForm(request, '/forgot.php', '/forgot.php', { email: unknown });
    expect(response.status()).toBe(303);
    const page = await (await request.get('/forgot.php')).text();
    expect(page).toContain('Si un compte existe pour cette adresse, un e-mail vient d&apos;être envoyé.');
    expect(await countMails(unknown, { since })).toBe(0);
  });

  test('un seul e-mail par minute vers une adresse, même avec un autre cookie (S5)', async ({
    playwright,
  }) => {
    const account = freshAccount('limite-mail');
    const since = now();
    for (let i = 0; i < 3; i++) {
      const context = await playwright.request.newContext();
      try {
        const response = await postForm(context, '/forgot.php', '/forgot.php', { email: account.email });
        expect(response.status(), `demande ${i + 1}`).toBe(303);
      } finally {
        await context.dispose();
      }
    }
    await waitForMail(account.email, 'Réinitialisez votre mot de passe', { since });
    await new Promise((resolve) => setTimeout(resolve, 1_500));
    expect(await countMails(account.email, { since })).toBe(1);
  });

  test('un faux jeton de réinitialisation est refusé sans message technique', async ({ request }) => {
    for (const token of ['abc', 'f'.repeat(64), '<script>']) {
      const response = await request.get(`/reset.php?token=${encodeURIComponent(token)}`);
      expect(response.status()).toBe(410);
      const body = await response.text();
      expect(body).toContain('Lien invalide ou expiré');
      expect(body).not.toMatch(/Exception|Stack trace|\.php:\d+|SQLSTATE|<script>/);
    }
  });
});

test.describe('profil', () => {
  test('identité modifiée, mot de passe changé avec l’ancien exigé @responsive', async ({ page }) => {
    const account = freshAccount('profil');
    await login(page, account);
    await page.goto('/profile.php');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Profil');

    await page.getByLabel('Prénom').fill('Camille');
    await page.getByRole('button', { name: 'Enregistrer' }).click();
    await expect(page.locator('[data-flash]')).toContainText('Votre identité a été enregistrée.');
    await expect(page.getByLabel('Prénom')).toHaveValue('Camille');

    const newPassword = randomPassword();
    await page.getByLabel('Mot de passe actuel').first().fill('pas-le-bon-mot-de-passe');
    await page.getByLabel('Nouveau mot de passe', { exact: true }).fill(newPassword);
    await page.getByLabel('Confirmez le nouveau mot de passe').fill(newPassword);
    await page.getByRole('button', { name: 'Changer le mot de passe' }).click();
    await expect(page.locator('#current_password-error')).toHaveText('Mot de passe actuel incorrect.');

    await page.getByLabel('Mot de passe actuel').first().fill(account.password);
    await page.getByLabel('Nouveau mot de passe', { exact: true }).fill(newPassword);
    await page.getByLabel('Confirmez le nouveau mot de passe').fill(newPassword);
    await page.getByRole('button', { name: 'Changer le mot de passe' }).click();
    await expect(page.locator('[data-flash]')).toContainText('Votre mot de passe a été modifié.');

    // La session reste ouverte après le changement.
    await page.goto('/dashboard.php');
    await expect(page).toHaveURL(/\/dashboard\.php$/);
    await expect(page.getByRole('heading', { level: 1 })).toContainText('Bonjour, Camille');

    await logoutFromMenu(page);
    await submitLogin(page, account);
    await expect(page.getByRole('alert')).toContainText('E-mail ou mot de passe incorrect.');
    await login(page, { email: account.email, password: newPassword });
  });

  test('changement d’adresse e-mail : bientôt disponible sans la colonne pending_email', async ({ page }) => {
    test.skip(hasUserColumn('pending_email'), 'pending_email existe : le changement est actif');
    const account = freshAccount('adresse');
    await login(page, account);
    await page.goto('/profile.php');
    await expect(page.getByText("Le changement d'adresse e-mail sera bientôt disponible.")).toBeVisible();
    await expect(page.getByLabel('Nouvelle adresse e-mail')).toHaveCount(0);
  });

  test('changement d’adresse e-mail : la nouvelle adresse est confirmée avant la bascule', async ({
    page,
  }) => {
    test.skip(!hasUserColumn('pending_email'), 'colonne pending_email absente (R-B-08)');
    const account = freshAccount('ancienne');
    const newEmail = uniqueEmail('nouvelle');
    created.push(newEmail);
    const since = now();

    await login(page, account);
    await page.goto('/profile.php');
    await page.getByLabel('Nouvelle adresse e-mail').fill(newEmail);
    await page.locator('#email_password').fill(account.password);
    await page.getByRole('button', { name: "Changer d'adresse" }).click();
    await expect(page.locator('[data-flash]')).toContainText('un lien de confirmation vient');
    await expect(page.getByText('En attente de confirmation')).toContainText(newEmail);

    // Tant que la nouvelle adresse n'est pas confirmée, l'ancienne reste celle du compte.
    await expect(page.locator('main')).toContainText(account.email);

    const mail = await waitForMail(newEmail, 'Confirmez votre nouvelle adresse', { since });
    await page.goto(linkFrom(mail, '/verify.php'));
    await page.getByLabel('Mot de passe de votre compte').fill(account.password);
    await page.getByRole('button', { name: 'Confirmer ma nouvelle adresse' }).click();
    await expect(page).toHaveURL(/\/profile\.php$/);
    await expect(page.locator('[data-flash]')).toContainText('Votre nouvelle adresse e-mail est confirmée');
    await expect(page.locator('main')).toContainText(newEmail);

    await logoutFromMenu(page);
    await login(page, { email: newEmail, password: account.password });
  });
});

test.describe('sessions et limitation', () => {
  test('un changement de mot de passe ferme les autres sessions du compte (S3)', async ({
    browser,
    page,
  }) => {
    const account = freshAccount('autres-sessions');
    await login(page, account);
    const other = await browser.newContext();
    try {
      const otherPage = await other.newPage();
      await login(otherPage, account);

      const newPassword = randomPassword();
      await page.goto('/profile.php');
      await page.getByLabel('Mot de passe actuel').first().fill(account.password);
      await page.getByLabel('Nouveau mot de passe', { exact: true }).fill(newPassword);
      await page.getByLabel('Confirmez le nouveau mot de passe').fill(newPassword);
      await page.getByRole('button', { name: 'Changer le mot de passe' }).click();
      await expect(page.locator('[data-flash]')).toContainText('Votre mot de passe a été modifié.');

      await otherPage.goto('/dashboard.php');
      await expect(otherPage).toHaveURL(/\/login\.php$/);
      await expect(otherPage.locator('[data-flash]')).toContainText('Votre session a été fermée');

      await page.goto('/dashboard.php');
      await expect(page).toHaveURL(/\/dashboard\.php$/);
    } finally {
      await other.close();
    }
  });

  test('changer de cookie ne contourne plus la limitation de connexion (S2)', async ({ playwright }) => {
    const email = uniqueEmail('force-brute');
    const statuses = [];
    for (let i = 0; i < 6; i++) {
      const context = await playwright.request.newContext();
      try {
        const response = await postForm(context, '/login.php', '/login.php', {
          email,
          password: 'mauvais-mot-de-passe-123',
        });
        statuses.push(response.status());
        if (response.status() === 429) {
          expect(Number(response.headers()['retry-after'])).toBeGreaterThan(0);
          expect(await response.text()).toContain('Trop de tentatives de connexion');
        }
      } finally {
        await context.dispose();
      }
    }
    expect(statuses.slice(0, 4)).toEqual([422, 422, 422, 422]);
    expect(statuses[5]).toBe(429);
  });
});

test.describe('jetons API', () => {
  test('jeton créé, affiché une seule fois, utilisé avec curl @responsive', async ({ page, baseURL }) => {
    const account = freshAccount('jeton');
    await login(page, account);
    await page.goto('/tokens.php');
    await expect(page.locator('#page')).toHaveAttribute('hx-history', 'false');
    await expect(page.getByText('curl -H "Authorization: Bearer VOTRE_JETON"')).toBeVisible();
    await expect(page.getByText('Un jeton créé ne peut pas encore être révoqué')).toBeVisible();

    // Le mot de passe actuel est exigé (S4).
    await page.getByLabel('Mot de passe actuel').fill('pas-le-bon-mot-de-passe');
    await page.getByRole('button', { name: 'Créer un jeton' }).click();
    await expect(page.locator('#current_password-error')).toHaveText('Mot de passe actuel incorrect.');
    await expect(page.locator('#new-token')).toHaveCount(0);

    await page.getByLabel('Mot de passe actuel').fill(account.password);
    await page.getByRole('button', { name: 'Créer un jeton' }).click();
    const tokenBox = page.locator('#new-token');
    await expect(tokenBox).toBeVisible();
    const token = (await tokenBox.textContent())?.trim() ?? '';
    expect(token).toMatch(/^[a-f0-9]{64}$/);
    await expect(page.getByRole('alert')).toContainText('il ne sera plus jamais affiché');
    await expect(page.getByRole('button', { name: 'Copier le jeton' })).toBeVisible();

    // Rechargement : le jeton n'est plus affiché.
    await page.reload();
    await expect(page.locator('#new-token')).toHaveCount(0);
    await expect(page.getByText(token)).toHaveCount(0);

    const api = `${baseURL}/api.php/documents`;
    const ok = execFileSync(
      'curl',
      ['-s', '-w', '\n%{http_code}', '-H', `Authorization: Bearer ${token}`, api],
      {
        encoding: 'utf8',
      },
    );
    const [body, status] = ok.trimEnd().split('\n');
    expect(status).toBe('200');
    expect(Array.isArray(JSON.parse(body))).toBe(true);

    const refused = execFileSync(
      'curl',
      ['-s', '-o', '/dev/null', '-w', '%{http_code}', '-H', `Authorization: Bearer ${'0'.repeat(64)}`, api],
      { encoding: 'utf8' },
    );
    expect(refused).toBe('401');
  });

  test('le bouton copier met le jeton dans le presse-papiers', async ({ page, context, browserName }) => {
    test.skip(browserName !== 'chromium', 'permissions du presse-papiers propres à Chromium');
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    const account = freshAccount('copie');
    await login(page, account);
    await page.goto('/tokens.php');
    await page.getByLabel('Mot de passe actuel').fill(account.password);
    await page.getByRole('button', { name: 'Créer un jeton' }).click();
    const token = ((await page.locator('#new-token').textContent()) ?? '').trim();
    await page.getByRole('button', { name: 'Copier le jeton' }).click();
    await expect(page.locator('[data-copy-status]')).toHaveText('Jeton copié dans le presse-papiers.');
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(token);
  });
});
