/**
 * Parcours complet d'un nouvel utilisateur (P0-19), dans l'ordre de la démonstration :
 * inscription, lien de validation lu dans Mailpit, validation, connexion, dépôt d'un document,
 * question avec sa source, question hors sujet (« introuvable »), jeton API utilisé avec curl,
 * déconnexion, puis suppression du compte par l'administration (fichier compris).
 *
 * En local, les embeddings passent par le faux serveur (aucun quota). Avec la vraie clé Cohere,
 * ce test consommerait des appels : il n'est alors lancé que sur demande.
 */
import { test, expect } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { waitForMail, linkFrom } from './helpers/mailpit.js';
import {
  ADMIN,
  accountExists,
  clearRateLimits,
  deleteAccounts,
  login,
  logoutFromMenu,
  randomPassword,
  storageHas,
  storedFilesOf,
  uniqueEmail,
  watchConsole,
} from './helpers/comptes.js';

const FIXTURES = path.resolve('tests/e2e/fixtures');

test('parcours complet : de l’inscription à la suppression du compte', async ({ page, browser, baseURL }) => {
  test.skip(ADMIN.password === '', 'mot de passe de test absent');
  test.setTimeout(90_000);
  clearRateLimits();
  const errors = watchConsole(page);
  const account = { email: uniqueEmail('parcours'), password: randomPassword() };
  const since = new Date();

  try {
    // 1. Inscription
    await page.goto('/');
    await page.getByRole('link', { name: 'Créer un compte' }).first().click();
    await page.getByLabel('Prénom').fill('Dana');
    await page.getByLabel('Nom', { exact: true }).fill('Parcours');
    await page.getByLabel('Adresse e-mail').fill(account.email);
    await page.getByLabel('Mot de passe', { exact: true }).fill(account.password);
    await page.getByLabel('Confirmez le mot de passe').fill(account.password);
    await page.getByRole('button', { name: 'Créer mon compte' }).click();
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Vérifiez vos e-mails');

    // 2. Validation par le lien reçu (mot de passe exigé)
    const mail = await waitForMail(account.email, 'Validez votre adresse', { since });
    await page.goto(linkFrom(mail, '/verify.php'));
    await page.getByLabel("Mot de passe choisi à l'inscription").fill(account.password);
    await page.getByRole('button', { name: 'Valider mon adresse' }).click();
    await expect(page.locator('[data-flash]')).toContainText('Votre adresse e-mail est validée');

    // 3. Connexion
    await login(page, account);
    await expect(page.getByRole('heading', { level: 1 })).toContainText('Dana');

    // 4. Dépôt d'un document
    await page.goto('/documents.php');
    await page
      .getByLabel('Fichier (TXT, PDF ou DOCX)')
      .setInputFiles(path.join(FIXTURES, 'procedure-remboursement.txt'));
    await page.getByLabel('Titre (facultatif)').fill('Procédure de remboursement');
    await page.getByRole('button', { name: 'Déposer le document' }).click();
    await expect(
      page.getByRole('heading', { name: 'Procédure de remboursement', exact: true }),
    ).toBeVisible();
    expect(storedFilesOf(account.email)).toHaveLength(1);

    // 5. Question dont la réponse est dans le document : une source, sa distance au format français
    await page.goto('/chat.php');
    await page.getByLabel('Votre question').fill('Quel est le plafond de remboursement du repas ?');
    await page.getByRole('button', { name: 'Poser la question' }).click();
    await expect(page.getByText('Procédure de remboursement').first()).toBeVisible();
    await expect(page.getByText(/0,\d\d/).first()).toBeVisible();
    await expect(page.getByText('25 euros').first()).toBeVisible();

    // 6. Question hors sujet : l'outil dit qu'il ne trouve pas
    await page.getByLabel('Votre question').fill('Quelle est la recette de la tarte aux framboises ?');
    await page.getByRole('button', { name: 'Poser la question' }).click();
    await expect(page.getByText('Je ne trouve pas cette information dans vos documents.')).toBeVisible();

    // 7. Jeton API, utilisé une fois avec curl
    await page.goto('/tokens.php');
    await page.getByLabel('Mot de passe actuel').fill(account.password);
    await page.getByRole('button', { name: 'Créer un jeton' }).click();
    const token = ((await page.locator('#new-token').textContent()) ?? '').trim();
    expect(token).toMatch(/^[a-f0-9]{64}$/);
    const listed = execFileSync(
      'curl',
      ['-s', '-H', `Authorization: Bearer ${token}`, `${baseURL}/api.php/documents`],
      {
        encoding: 'utf8',
      },
    );
    expect(JSON.stringify(JSON.parse(listed))).toContain('Procédure de remboursement');

    // 8. Déconnexion
    await logoutFromMenu(page);

    // 9. L'administration supprime le compte et son fichier
    const files = storedFilesOf(account.email);
    const adminContext = await browser.newContext();
    const admin = await adminContext.newPage();
    await login(admin, ADMIN);
    await admin.goto(`/admin/users.php?q=${encodeURIComponent(account.email)}`);
    await admin
      .locator(`[data-user-email="${account.email}"]`)
      .getByRole('link', { name: /Supprimer/ })
      .click();
    await admin.getByRole('button', { name: 'Supprimer définitivement' }).click();
    await expect(admin.getByText(`Le compte ${account.email} a été supprimé`)).toBeVisible();
    await adminContext.close();

    expect(accountExists(account.email)).toBe(false);
    expect(storageHas(files[0])).toBe(false);
    expect(errors).toEqual([]);
  } finally {
    deleteAccounts([account.email]);
  }
});
