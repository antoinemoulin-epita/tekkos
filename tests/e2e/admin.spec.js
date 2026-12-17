/**
 * Administration (P0-14) : droits (403 pour un utilisateur), désactivation et réactivation de Bruno,
 * recherche par e-mail, protection contre l'auto-suppression, suppression d'un compte jetable et de ses fichiers,
 * suppression d'un document par l'administrateur, lisibilité sans défilement horizontal.
 *
 * Comptes : Alice, Bruno et l'admin (global-setup) ; comptes jetables @tekkos.test supprimés à la fin.
 */
import { test, expect } from '@playwright/test';
import path from 'node:path';
import {
  clearRateLimits,
  ADMIN,
  ALICE,
  BRUNO,
  accountExists,
  createAccount,
  deleteAccounts,
  login,
  postForm,
  randomPassword,
  setActive,
  storageHas,
  storedFilesOf,
  submitLogin,
  uniqueEmail,
  userIdOf,
  watchConsole,
  horizontalOverflow,
} from './helpers/comptes.js';

// Les limites de débit (questions, dépôts) cumulent sur toute la suite : on les remet à zéro avant chaque test.
test.beforeEach(() => {
  clearRateLimits();
});

const FIXTURES = path.join(import.meta.dirname, 'fixtures');
const ADMIN_PAGES = [
  '/admin/',
  '/admin/users.php',
  '/admin/documents.php',
  '/admin/costs.php',
  '/admin/logs.php',
  '/admin/status.php',
];
const TECHNICAL = /Exception|SQLSTATE|Stack trace|\.php:\d+|Warning:|Fatal error/;

const created = [];
let consoleErrors = [];

test.beforeEach(async ({ page }) => {
  test.skip(ADMIN.password === '' || BRUNO.password === '', 'mots de passe de test absents');
  consoleErrors = watchConsole(page);
});

test.afterEach(() => {
  expect(consoleErrors, 'erreurs dans la console').toEqual([]);
});

test.afterAll(() => {
  deleteAccounts(created);
  setActive(BRUNO.email, true);
});

/** Dépose une fixture avec un titre donné, depuis une page déjà connectée. */
async function upload(page, fixture, title) {
  await page.goto('/documents.php');
  await page.getByLabel('Fichier (TXT, PDF ou DOCX)').setInputFiles(path.join(FIXTURES, fixture));
  await page.getByLabel('Titre (facultatif)').fill(title);
  await page.getByRole('button', { name: 'Déposer le document' }).click();
  await expect(page.getByRole('heading', { name: title, exact: true })).toBeVisible();
}

/** Ligne (ou carte sous 640 px) d'un compte dans la liste de l'administration. */
function userRow(page, email) {
  return page.locator(`[data-user-email="${email}"]`);
}

test("un utilisateur reçoit 403 sur chaque page et chaque action de l'administration", async ({ page }) => {
  await login(page, BRUNO);
  for (const url of [
    ...ADMIN_PAGES,
    '/admin/users.php?confirm=delete&id=1',
    '/admin/documents.php?delete=1',
  ]) {
    const response = await page.request.get(url);
    expect(response.status(), url).toBe(403);
    expect(await response.text()).not.toMatch(TECHNICAL);
  }
  // POST forgé avec le jeton CSRF valable de Bruno : toujours 403, rien n'est modifié.
  for (const [postPath, fields] of [
    ['/admin/users.php', { action: 'disable', id: '1' }],
    ['/admin/users.php', { action: 'delete', id: '1' }],
    ['/admin/documents.php', { action: 'delete', id: '1' }],
  ]) {
    const response = await postForm(page.request, '/dashboard.php', postPath, fields);
    expect(response.status(), `${postPath} ${fields.action}`).toBe(403);
  }
  await page.goto('/admin/');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Accès refusé');
  await expect(page.getByRole('link', { name: 'Administration' })).toHaveCount(0);
});

test('un visiteur est renvoyé vers la connexion', async ({ page }) => {
  for (const url of ADMIN_PAGES) {
    await page.goto(url);
    await expect(page, url).toHaveURL(/\/login\.php$/);
  }
});

test("l'admin désactive Bruno, qui est déconnecté à sa requête suivante, puis le réactive @responsive", async ({
  page,
  browser,
}) => {
  const brunoContext = await browser.newContext();
  const bruno = await brunoContext.newPage();
  const brunoErrors = watchConsole(bruno);
  try {
    await login(bruno, BRUNO);
    await login(page, ADMIN);

    await page.goto('/admin/users.php?q=bruno%40tekkos.test');
    const row = userRow(page, BRUNO.email);
    await expect(row.locator('[data-user-state]')).toHaveText('Actif');
    await row.getByRole('link', { name: /Désactiver/ }).click();
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Désactiver ce compte ?');
    await page.getByRole('button', { name: 'Désactiver le compte' }).click();
    await expect(page).toHaveURL(/\/admin\/users\.php\?q=bruno/);
    await expect(page.getByText(`Le compte ${BRUNO.email} est désactivé`)).toBeVisible();
    await expect(userRow(page, BRUNO.email).locator('[data-user-state]')).toHaveText('Désactivé');

    // Bruno : sa session est fermée à la requête suivante, et il ne peut plus se reconnecter.
    await bruno.goto('/documents.php');
    await expect(bruno).toHaveURL(/\/login\.php$/);
    await submitLogin(bruno, BRUNO);
    await expect(bruno.getByText('Ce compte est désactivé')).toBeVisible();

    // Réactivation directe (action non destructive : un seul clic, POST avec CSRF).
    await userRow(page, BRUNO.email)
      .getByRole('button', { name: /Réactiver/ })
      .click();
    await expect(page.getByText(`Le compte ${BRUNO.email} est réactivé.`)).toBeVisible();
    await expect(userRow(page, BRUNO.email).locator('[data-user-state]')).toHaveText('Actif');
    // Retour sur la page demandée avant la déconnexion forcée (documents), preuve que l'accès est rendu.
    await submitLogin(bruno, BRUNO);
    await expect(bruno).toHaveURL(/\/documents\.php$/);
    expect(brunoErrors, 'console de Bruno').toEqual([]);
  } finally {
    setActive(BRUNO.email, true);
    await brunoContext.close();
  }
});

test('recherche par e-mail, avec % et _ pris au pied de la lettre', async ({ page }) => {
  await login(page, ADMIN);
  await page.goto('/admin/users.php');
  await page.getByLabel('Rechercher par adresse e-mail').fill('bruno@');
  await page.getByRole('button', { name: 'Rechercher' }).click();
  await expect(page.locator('[data-user-email]')).toHaveCount(1);
  await expect(userRow(page, BRUNO.email)).toBeVisible();
  await expect(page.locator('[data-user-total]')).toContainText('1 compte');

  // « % » et « _ » ne sont pas des jokers : aucune adresse ne les contient.
  for (const joker of ['%', '_']) {
    await page.goto(`/admin/users.php?q=${encodeURIComponent(joker)}`);
    await expect(page.getByRole('heading', { name: 'Aucun compte trouvé' })).toBeVisible();
  }
});

test('un administrateur ne peut ni se supprimer ni se désactiver lui-même', async ({ page }) => {
  await login(page, ADMIN);
  await page.goto('/admin/users.php?q=admin%40tekkos.test');
  const row = userRow(page, ADMIN.email);
  await expect(row.getByText('Votre compte')).toBeVisible();
  await expect(row.getByRole('link', { name: /Supprimer/ })).toHaveCount(0);

  const id = userIdOf(ADMIN.email);
  const messages = {
    delete: 'Vous ne pouvez pas supprimer votre propre compte.',
    disable: 'Vous ne pouvez pas désactiver votre propre compte.',
  };
  for (const [action, message] of Object.entries(messages)) {
    const response = await postForm(page.request, '/admin/users.php', '/admin/users.php', { action, id });
    expect(response.status(), action).toBe(303);
    // Le message flash s'affiche sur la page suivante (lue ici, avant le prochain formulaire).
    expect(await (await page.request.get('/admin/users.php')).text(), action).toContain(message);
  }
  expect(accountExists(ADMIN.email)).toBe(true);
  await page.goto('/admin/users.php?q=admin%40tekkos.test');
  await expect(userRow(page, ADMIN.email).locator('[data-user-state]')).toHaveText('Actif');

  await page.goto(`/admin/users.php?confirm=delete&id=${id}`);
  await expect(page).toHaveURL(/\/admin\/users\.php$/);
  await expect(page.getByText('Vous ne pouvez pas supprimer votre propre compte.')).toBeVisible();
});

test("suppression d'un compte jetable avec son document : le fichier disparaît de storage", async ({
  page,
  browser,
}) => {
  const account = { email: uniqueEmail('e2e-admin-suppr'), password: randomPassword() };
  createAccount(account);
  created.push(account.email);

  const context = await browser.newContext();
  const user = await context.newPage();
  try {
    await login(user, account);
    await upload(user, 'procedure-remboursement.txt', `e2e-suppr-${Date.now()}`);
  } finally {
    await context.close();
  }
  const files = storedFilesOf(account.email);
  expect(files).toHaveLength(1);
  expect(storageHas(files[0])).toBe(true);

  await login(page, ADMIN);
  await page.goto(`/admin/users.php?q=${encodeURIComponent(account.email)}`);
  await userRow(page, account.email)
    .getByRole('link', { name: /Supprimer/ })
    .click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Supprimer ce compte ?');
  await expect(page.getByText(/ses 1 document/)).toBeVisible();
  await page.getByRole('button', { name: 'Supprimer définitivement' }).click();
  await expect(page.getByText(`Le compte ${account.email} a été supprimé`)).toBeVisible();
  await expect(userRow(page, account.email)).toHaveCount(0);

  expect(accountExists(account.email)).toBe(false);
  expect(storageHas(files[0]), 'fichier encore présent dans storage').toBe(false);
});

test("l'administration liste et supprime un document jetable d'Alice", async ({ page, browser }) => {
  test.skip(ALICE.password === '', 'mot de passe de test absent');
  const title = `e2e-admin-doc-${Date.now()}`;
  const context = await browser.newContext();
  const alice = await context.newPage();
  try {
    await login(alice, ALICE);
    await upload(alice, 'procedure-remboursement.txt', title);

    await login(page, ADMIN);
    await page.goto('/admin/documents.php');
    const row = page.locator('[data-document-id]').filter({ hasText: title });
    await expect(row).toHaveCount(1);
    await expect(row).toContainText(ALICE.email);
    const before = storedFilesOf(ALICE.email);

    await row.getByRole('link', { name: /Supprimer/ }).click();
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Supprimer ce document ?');
    await page.getByRole('button', { name: 'Supprimer définitivement' }).click();
    await expect(page.getByText(`Le document « ${title} » de ${ALICE.email} a été supprimé.`)).toBeVisible();
    await expect(page.locator('[data-document-id]').filter({ hasText: title })).toHaveCount(0);

    const after = storedFilesOf(ALICE.email);
    const removed = before.filter((name) => !after.includes(name));
    expect(removed).toHaveLength(1);
    expect(storageHas(removed[0])).toBe(false);

    await alice.goto('/documents.php');
    await expect(alice.getByRole('heading', { name: title, exact: true })).toHaveCount(0);
  } finally {
    await context.close();
  }
});

test("pages de l'administration lisibles sans défilement horizontal @responsive", async ({ page }) => {
  await login(page, ADMIN);
  const width = page.viewportSize()?.width ?? 1440;
  for (const size of width < 640 ? [360, width] : [width]) {
    await page.setViewportSize({ width: size, height: 800 });
    for (const url of ADMIN_PAGES) {
      await page.goto(url);
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
      await expect(page.getByRole('navigation', { name: 'Administration' })).toBeVisible();
      const overflow = await horizontalOverflow(page);
      expect(overflow, `${url} à ${size} px`).toBeLessThanOrEqual(0);
      expect(await page.content()).not.toMatch(TECHNICAL);
    }
  }
});
