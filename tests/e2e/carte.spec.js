/**
 * Carte de vos documents (M10, palier 4) : la partie HTML de galaxy.php, utilisable sans la 3D.
 *
 * - Alice voit ses documents (titre, type écrit, date), le lien Carte de la navigation est actif ;
 * - filtres par type et recherche par titre sans JavaScript (formulaire GET filtré côté serveur) ;
 * - aucune fuite : Bruno ne voit aucun document d'Alice, ni dans la page ni dans galaxy_data.php ;
 * - accessibilité (axe, aucune violation serious ou critical) et aucun défilement horizontal de 360 à 1440 px.
 *
 * Alice dépose deux documents (TXT et DOCX, titres uniques) avant les tests et les supprime après.
 */
import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import {
  clearRateLimits,
  ALICE,
  BRUNO,
  horizontalOverflow,
  login,
  openMenuIfNeeded,
  watchConsole,
} from './helpers/comptes.js';

// Les limites de débit (questions, dépôts) cumulent sur toute la suite : on les remet à zéro avant chaque test.
test.beforeEach(() => {
  clearRateLimits();
});

const FIXTURES = path.join(import.meta.dirname, 'fixtures');
const STAMP = `carte-${Date.now()}`;
const DOCS = {
  txt: {
    title: `${STAMP} Procédure`,
    file: 'procedure-remboursement.txt',
    mime: 'text/plain',
  },
  docx: {
    title: `${STAMP} Règlement`,
    file: 'reglement-interieur.docx',
    mime: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  },
};
const TECHNICAL = /Exception|SQLSTATE|Stack trace|\.php:\d+|Warning:|Fatal error/;

/** Jeton CSRF lu dans une page HTML de la session. */
async function csrfOf(request, url) {
  const html = await (await request.get(url)).text();
  const csrf = html.match(/name="_csrf" value="([a-f0-9]{64})"/)?.[1];
  if (!csrf) throw new Error(`jeton CSRF absent de ${url}`);
  return csrf;
}

/** Ligne de la liste de la carte pour un titre. */
function mapItem(page, title) {
  return page
    .locator('[data-map-item]')
    .filter({ has: page.getByRole('heading', { name: title, exact: true }) });
}

let aliceContext;
const createdIds = [];

test.beforeAll(async ({ browser }) => {
  if (ALICE.password === '' || BRUNO.password === '') return;
  aliceContext = await browser.newContext();
  const page = await aliceContext.newPage();
  await login(page, ALICE);
  for (const doc of Object.values(DOCS)) {
    const response = await aliceContext.request.post('/documents.php', {
      multipart: {
        _csrf: await csrfOf(aliceContext.request, '/documents.php'),
        action: 'upload',
        title: doc.title,
        description: '',
        file: { name: doc.file, mimeType: doc.mime, buffer: readFileSync(path.join(FIXTURES, doc.file)) },
      },
      maxRedirects: 0,
    });
    expect(response.status(), `dépôt de ${doc.file}`).toBe(303);
  }
  await page.goto('/galaxy.php');
  for (const doc of Object.values(DOCS)) {
    const id = await mapItem(page, doc.title).getAttribute('data-document-id');
    doc.id = id ?? '';
    createdIds.push(doc.id);
  }
  await page.close();
});

test.afterAll(async () => {
  if (!aliceContext) return;
  for (const id of createdIds) {
    await aliceContext.request.post('/documents.php', {
      form: { _csrf: await csrfOf(aliceContext.request, '/documents.php'), action: 'delete', id },
      maxRedirects: 0,
    });
  }
  await aliceContext.close();
});

test.beforeEach(() => {
  test.skip(ALICE.password === '' || BRUNO.password === '', 'mots de passe de test absents');
});

test('Alice voit ses documents sur la carte, avec leur type écrit @responsive', async ({ page }) => {
  const errors = watchConsole(page);
  await login(page, ALICE);
  await openMenuIfNeeded(page);
  await page
    .getByRole('navigation', { name: 'Navigation principale' })
    .getByRole('link', { name: 'Carte' })
    .click();
  await expect(page).toHaveURL(/\/galaxy\.php$/);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Carte de vos documents');
  await expect(page.locator('#page')).toHaveAttribute('data-page', 'map');
  await expect(page.getByRole('link', { name: 'Carte', exact: true })).toHaveAttribute(
    'aria-current',
    'page',
  );
  await expect(page.locator('main')).toContainText('constellation');
  await expect(page.locator('main')).not.toContainText(/par le sens|selon le sens/i);

  for (const [type, doc] of Object.entries(DOCS)) {
    const item = mapItem(page, doc.title);
    await expect(item).toHaveCount(1);
    await expect(item).toHaveAttribute('data-type', type);
    await expect(item).toContainText(type.toUpperCase());
    await expect(item.locator('time')).toHaveAttribute('datetime', /^\d{4}-\d{2}-\d{2}T/);
    // Le bouton Centrer désigne le bon document ; il n'est affiché qu'avec la carte 3D (ui/map.js,
    // tekkos:map-ready) : sans monde (navigateur sans GPU, niveau repli), la liste seule.
    const center = item.locator(`[data-focus-document="${doc.id}"]`);
    await expect(center).toHaveCount(1);
    if (await page.evaluate(() => document.documentElement.classList.contains('world-map'))) {
      await expect(center).toBeVisible();
    } else {
      await expect(center).toBeHidden();
    }
  }
  await expect(page.locator('[data-map-controls]')).toHaveCount(1);
  await expect(page.locator('[data-finale]')).toHaveCount(1);

  const axe = await new AxeBuilder({ page }).analyze();
  expect(axe.violations.filter((v) => ['serious', 'critical'].includes(v.impact ?? ''))).toEqual([]);
  expect(await horizontalOverflow(page)).toBeLessThanOrEqual(0);
  expect(errors).toEqual([]);
});

test('sans JavaScript, les filtres par type et la recherche par titre filtrent côté serveur', async ({
  browser,
}) => {
  const context = await browser.newContext({ javaScriptEnabled: false });
  const page = await context.newPage();
  try {
    await login(page, ALICE);
    await page.goto('/galaxy.php');
    await expect(page.locator('[data-finale]')).toBeHidden();
    await expect(page.locator('[data-focus-document]').first()).toBeHidden();

    // Seulement les DOCX.
    await page.locator('#map-type-txt').uncheck();
    await page.locator('#map-type-pdf').uncheck();
    await page.getByRole('button', { name: 'Filtrer' }).click();
    await expect(page).toHaveURL(/type%5B%5D=docx/);
    await expect(page.locator('#map-type-docx')).toBeChecked();
    await expect(page.locator('#map-type-txt')).not.toBeChecked();
    await expect(mapItem(page, DOCS.docx.title)).toHaveCount(1);
    await expect(mapItem(page, DOCS.txt.title)).toHaveCount(0);
    for (const type of await page
      .locator('[data-map-item]')
      .evaluateAll((items) => items.map((i) => i.dataset.type))) {
      expect(type).toBe('docx');
    }
    await expect(page.locator('[data-map-count]')).toContainText(' sur ');

    // Recherche sans casse ni accents : « reglement » trouve « Règlement ».
    await page.goto('/galaxy.php');
    await page.getByLabel('Rechercher par titre').fill(`${STAMP} REGLEMENT`);
    await page.getByRole('button', { name: 'Filtrer' }).click();
    await expect(page.locator('[data-map-item]')).toHaveCount(1);
    await expect(mapItem(page, DOCS.docx.title)).toHaveCount(1);

    // Recherche et type incompatibles : état « aucun document ne correspond », filtres effaçables.
    await page.goto(`/galaxy.php?${new URLSearchParams({ 'type[]': 'txt', q: `${STAMP} Règlement` })}`);
    await expect(page.getByRole('heading', { name: 'Aucun document ne correspond' })).toBeVisible();
    await page.locator('[data-map-no-match]').getByRole('link', { name: 'Effacer les filtres' }).click();
    await expect(page).toHaveURL(/\/galaxy\.php$/);
    await expect(mapItem(page, DOCS.txt.title)).toHaveCount(1);

    // Valeurs forgées : ignorées, jamais d'erreur.
    const forged = await page.request.get('/galaxy.php?type[]=exe&type[]=%3Cscript%3E&q[]=x');
    expect(forged.status()).toBe(200);
    expect(await forged.text()).not.toMatch(TECHNICAL);
  } finally {
    await context.close();
  }
});

test("Bruno ne voit aucun document d'Alice, ni dans la page ni dans les données de la galaxie", async ({
  page,
}) => {
  const errors = watchConsole(page);
  await login(page, BRUNO);
  await page.goto('/galaxy.php');
  await expect(page.locator('main')).not.toContainText(STAMP);
  for (const doc of Object.values(DOCS)) {
    await expect(page.locator(`[data-document-id="${doc.id}"]`)).toHaveCount(0);
  }
  const search = await page.request.get(`/galaxy.php?${new URLSearchParams({ q: STAMP })}`);
  expect(search.status()).toBe(200);
  expect(await search.text()).not.toContain(STAMP);
  const data = await page.request.get('/galaxy_data.php');
  expect(data.status()).toBe(200);
  expect(await data.text()).not.toContain(STAMP);
  expect(errors).toEqual([]);
});

test('un visiteur est renvoyé vers la connexion', async ({ page }) => {
  await page.goto('/galaxy.php');
  await expect(page).toHaveURL(/\/login\.php$/);
});

test('aucun défilement horizontal à 360, 390, 820 et 1440 px', async ({ page }) => {
  const errors = watchConsole(page);
  await login(page, ALICE);
  for (const width of [360, 390, 820, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto('/galaxy.php');
    await expect(mapItem(page, DOCS.docx.title)).toHaveCount(1);
    expect(await horizontalOverflow(page), `${width} px`).toBeLessThanOrEqual(0);
  }
  expect(errors).toEqual([]);
});
