/**
 * Documents (P0-06) : dépôt TXT, PDF et DOCX, format refusé, modification, suppression avec confirmation.
 *
 * Les dépôts appellent le service d'embeddings. En local, c'est le faux serveur de infra/dev (gratuit) :
 * ces tests ne portent donc pas l'étiquette @ia. Avec EMBED_PROVIDER=cohere, chaque dépôt consomme du quota.
 *
 * Chaque test crée ses documents avec un titre unique « e2e-… » et les supprime à la fin,
 * même en cas d'échec. Les documents déjà présents chez Alice sont tolérés.
 * Mot de passe : TEKKOS_ALICE_PASSWORD ou TEKKOS_TEST_PASSWORD (jamais écrit dans le dépôt).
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
const PREFIX = `e2e-doc-${Date.now()}`;

/** Les réponses 4xx voulues (format refusé : 422) sont signalées par Chromium : tolérées. */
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
  if (ALICE.password !== '') await deleteDocumentsByPrefix(page, PREFIX);
  expect(consoleErrors, 'erreurs dans la console').toEqual([]);
});

/**
 * Nettoyage : supprime par POST (avec le jeton CSRF de la page) les documents dont le titre commence par $prefix.
 * @param {import('@playwright/test').Page} page
 * @param {string} prefix
 */
async function deleteDocumentsByPrefix(page, prefix) {
  await page.goto('/documents.php');
  const csrf = await page.locator('meta[name="csrf-token"]').getAttribute('content');
  const items = page.locator('[data-document-id]');
  const ids = [];
  for (const item of await items.all()) {
    const title = (await item.locator('h3').textContent())?.trim() ?? '';
    if (title.startsWith(prefix)) ids.push(await item.getAttribute('data-document-id'));
  }
  for (const id of ids) {
    await page.request.post('/documents.php', {
      form: { _csrf: csrf ?? '', action: 'delete', id: id ?? '' },
    });
  }
}

/**
 * Dépose un fichier de tests/e2e/fixtures/ avec un titre.
 * @param {import('@playwright/test').Page} page
 */
async function upload(page, fixture, title) {
  await page.goto('/documents.php');
  await page.getByLabel('Fichier (TXT, PDF ou DOCX)').setInputFiles(path.join(FIXTURES, fixture));
  await page.getByLabel('Titre (facultatif)').fill(title);
  await page.getByRole('button', { name: 'Déposer le document' }).click();
}

/** Ligne de la liste d'un document, retrouvée par son titre exact. */
function documentRow(page, title) {
  return page
    .locator('[data-document-id]')
    .filter({ has: page.getByRole('heading', { name: title, exact: true }) });
}

test.describe('dépôt', () => {
  test('Alice dépose un TXT et le voit dans sa liste avec son type et sa date @responsive', async ({
    page,
  }) => {
    const title = `${PREFIX}-txt`;
    await upload(page, 'procedure-remboursement.txt', title);

    await expect(page).toHaveURL(/\/documents\.php$/);
    await expect(page.locator('[data-flash]')).toContainText(`Document « ${title} » ajouté.`);
    const row = documentRow(page, title);
    await expect(row).toHaveCount(1);
    await expect(row.locator('.badge')).toHaveText('TXT');
    await expect(row.locator('time')).toHaveText(/^\d{1,2} [a-zéû]+\.? \d{4}$/);
  });

  test('un PDF et un DOCX passent avec la bonne étiquette de type', async ({ page }) => {
    for (const [fixture, label] of [
      ['contrat-maintenance.pdf', 'PDF'],
      ['reglement-interieur.docx', 'DOCX'],
    ]) {
      const title = `${PREFIX}-${label.toLowerCase()}`;
      await upload(page, fixture, title);
      await expect(page.locator('[data-flash]')).toContainText(`Document « ${title} » ajouté.`);
      await expect(documentRow(page, title).locator('.badge')).toHaveText(label);
    }
  });

  test('sans titre, le nom du fichier sans extension sert de titre', async ({ page }) => {
    await page.goto('/documents.php');
    await page.getByLabel('Fichier (TXT, PDF ou DOCX)').setInputFiles({
      name: `${PREFIX}-sans-titre.txt`,
      mimeType: 'text/plain',
      buffer: Buffer.from('Note interne : la réunion mensuelle a lieu le premier lundi du mois.'),
    });
    await page.getByRole('button', { name: 'Déposer le document' }).click();
    await expect(documentRow(page, `${PREFIX}-sans-titre`)).toHaveCount(1);
  });

  test('une image est refusée avec un message humain, sans rien créer', async ({ page }) => {
    await page.goto('/documents.php');
    const before = await page.locator('[data-document-id]').count();
    await page
      .getByLabel('Fichier (TXT, PDF ou DOCX)')
      .setInputFiles(path.join(FIXTURES, 'image-refusee.png'));
    await page.getByLabel('Titre (facultatif)').fill(`${PREFIX}-image`);
    await page.getByRole('button', { name: 'Déposer le document' }).click();

    await expect(page.getByRole('alert')).toContainText(
      'Format non pris en charge. Formats acceptés : TXT, PDF (texte) et DOCX.',
    );
    await expect(page.getByLabel('Titre (facultatif)')).toHaveValue(`${PREFIX}-image`);
    await expect(page.locator('[data-document-id]')).toHaveCount(before);
  });

  test('un exécutable renommé en .pdf est refusé', async ({ page }) => {
    await page.goto('/documents.php');
    await page.getByLabel('Fichier (TXT, PDF ou DOCX)').setInputFiles({
      // En-tête d'un exécutable Windows (MZ, puis des octets nuls comme dans un vrai .exe).
      name: `${PREFIX}-facture.pdf`,
      mimeType: 'application/pdf',
      buffer: Buffer.concat([
        Buffer.from([0x4d, 0x5a, 0x90, 0x00, 0x03, 0x00, 0x00, 0x00, 0x04, 0x00, 0x00, 0x00, 0xff, 0xff]),
        Buffer.alloc(50, 0x00),
        Buffer.from('This program cannot be run in DOS mode'),
        Buffer.alloc(64, 0x00),
      ]),
    });
    await page.getByRole('button', { name: 'Déposer le document' }).click();
    const alert = page.getByRole('alert');
    await expect(alert).toContainText('Format non pris en charge');
    await expect(alert).not.toContainText(/Exception|\.php|SQLSTATE/);
  });
});

test.describe('modification et suppression', () => {
  test('Alice modifie le titre et la description', async ({ page }) => {
    const title = `${PREFIX}-avant`;
    await upload(page, 'procedure-remboursement.txt', title);
    await documentRow(page, title)
      .getByRole('link', { name: /Modifier/ })
      .click();

    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Modifier un document');
    await page.getByLabel('Titre', { exact: true }).fill(`${PREFIX}-apres`);
    await page.getByLabel('Description (facultative)').fill('Frais de repas, hôtel et transport.');
    await page.getByRole('button', { name: 'Enregistrer' }).click();

    await expect(page.locator('[data-flash]')).toContainText(`Document « ${PREFIX}-apres » modifié.`);
    const row = documentRow(page, `${PREFIX}-apres`);
    await expect(row).toContainText('Frais de repas, hôtel et transport.');
    await expect(documentRow(page, title)).toHaveCount(0);

    // Enregistrer sans rien changer n'est pas une erreur.
    await row.getByRole('link', { name: /Modifier/ }).click();
    await page.getByRole('button', { name: 'Enregistrer' }).click();
    await expect(page.locator('[data-flash]')).toContainText('Aucune modification.');
  });

  test('un titre vide est refusé, avec le message lié au champ', async ({ page }) => {
    const title = `${PREFIX}-titre-vide`;
    await upload(page, 'procedure-remboursement.txt', title);
    await documentRow(page, title)
      .getByRole('link', { name: /Modifier/ })
      .click();

    const field = page.getByLabel('Titre', { exact: true });
    await field.fill('   ');
    // Contourne la validation du navigateur : c'est le serveur qui est testé.
    await field.evaluate((input) => input.removeAttribute('required'));
    await page.getByRole('button', { name: 'Enregistrer' }).click();

    await expect(field).toHaveAttribute('aria-invalid', 'true');
    await expect(page.locator('#edit-title-error')).toHaveText('Ce champ est obligatoire.');
  });

  test('Alice supprime un document après confirmation @responsive', async ({ page }) => {
    const title = `${PREFIX}-a-supprimer`;
    await upload(page, 'procedure-remboursement.txt', title);
    await documentRow(page, title)
      .getByRole('link', { name: /Supprimer/ })
      .click();

    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Supprimer ce document ?');
    await expect(page.locator('main')).toContainText(title);
    // Annuler ne supprime rien.
    await page.getByRole('link', { name: 'Annuler' }).click();
    await expect(documentRow(page, title)).toHaveCount(1);

    await documentRow(page, title)
      .getByRole('link', { name: /Supprimer/ })
      .click();
    await page.getByRole('button', { name: 'Supprimer définitivement' }).click();
    await expect(page.locator('[data-flash]')).toContainText(`Document « ${title} » supprimé.`);
    await expect(documentRow(page, title)).toHaveCount(0);
  });

  test('le tableau de bord affiche le nombre de documents', async ({ page }) => {
    await page.goto('/documents.php');
    const count = await page.locator('[data-document-id]').count();
    await page.goto('/dashboard.php');
    const text = count === 0 ? 'Aucun document déposé' : `${count} document`;
    await expect(page.locator('[data-document-count]')).toContainText(text);
  });
});
