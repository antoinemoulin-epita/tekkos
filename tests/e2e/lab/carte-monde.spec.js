/**
 * M10 sur le vrai site, avec le monde 3D (projet « gpu ») : la carte (galaxy.php?quality=haute).
 *
 * - liste et filtres synchronisés côté client (cases de type, recherche), compteur à jour, aucune navigation ;
 * - Finale et Centrer apparaissent avec le monde ; la finale se joue et se rejoue (html[data-sequence],
 *   écrit en local par le régisseur) ; tout se fait au clavier depuis la liste ;
 * - sortie de la page : le mode carte est quitté, le canvas rend les pointeurs à l'interface ;
 * - aucune erreur console ;
 * - mesure : images par seconde de la carte à 20 000 étoiles pendant une orbite (annotation).
 *
 * Tant que list_chunk_refs() de B (R-B-01) manque, galaxy_data.php ne donne aucune étoile : le test
 * injecte une galaxie de remplacement (tekkos:galaxy, mêmes identifiants de documents que la liste) et le
 * note dans une annotation. Alice dépose deux documents avant les tests et les supprime après.
 */
import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import path from 'node:path';

const FIXTURES = path.join(import.meta.dirname, '..', 'fixtures');
const ALICE = {
  email: process.env.TEKKOS_ALICE_EMAIL ?? 'alice@tekkos.test',
  password: process.env.TEKKOS_ALICE_PASSWORD ?? process.env.TEKKOS_TEST_PASSWORD ?? '',
};
const STAMP = `carte3d-${Date.now()}`;
const DOCS = [
  { title: `${STAMP} Procédure`, file: 'procedure-remboursement.txt', mime: 'text/plain', type: 'txt' },
  {
    title: `${STAMP} Règlement`,
    file: 'reglement-interieur.docx',
    mime: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    type: 'docx',
  },
];
/** Réponses 4xx voulues. */
const TOLERATED = [/Failed to load resource: the server responded with a status of 4\d\d/];

/** @type {string[]} */
let consoleErrors = [];

/** @param {import('@playwright/test').APIRequestContext} request @param {string} url */
async function csrfOf(request, url) {
  const html = await (await request.get(url)).text();
  const csrf = html.match(/name="_csrf" value="([a-f0-9]{64})"/)?.[1];
  if (!csrf) throw new Error(`jeton CSRF absent de ${url}`);
  return csrf;
}

/** @param {import('@playwright/test').Page} page */
async function login(page) {
  await page.goto('/login.php');
  await page.getByLabel('Adresse e-mail').fill(ALICE.email);
  await page.getByLabel('Mot de passe').fill(ALICE.password);
  await page.getByRole('button', { name: 'Se connecter' }).click();
  await expect(page).toHaveURL(/\/dashboard\.php$/);
}

/**
 * Galaxie de remplacement : les documents de la liste (mêmes id, titres et types), puis des documents
 * fictifs jusqu'à `count` passages au total.
 * @param {Array<{id: number, title: string, type: string}>} documents
 * @param {number} count
 */
function galaxyFor(documents, count) {
  const docs = [...documents];
  const types = ['pdf', 'docx', 'txt'];
  let fake = 900_000;
  while (docs.length < Math.max(documents.length, Math.ceil(count / 250))) {
    docs.push({ id: fake++, title: `Exemple ${docs.length}`, type: types[docs.length % 3] });
  }
  const stars = [];
  let chunk = 5_000_000;
  for (let i = 0; i < count; i++) {
    const doc = docs[i % docs.length];
    stars.push({ chunk_id: chunk++, document_id: doc.id, position: Math.floor(i / docs.length) });
  }
  return { version: 1, layout: 'constellations', stars_available: true, documents: docs, stars };
}

/**
 * Ouvre la carte avec le monde ; injecte la galaxie de remplacement si galaxy_data.php n'a pas d'étoiles.
 * @param {import('@playwright/test').Page} page
 * @param {import('@playwright/test').TestInfo} testInfo
 * @param {number} [count]
 */
async function openMap(page, testInfo, count = 120) {
  await page.goto('/galaxy.php?quality=haute');
  await page.waitForFunction(() => document.documentElement.dataset.world === 'ready', null, {
    timeout: 20_000,
  });
  await expect(page.locator('html')).toHaveClass(/world-map/, { timeout: 10_000 });
  await page.waitForLoadState('networkidle');
  const real = await page.evaluate(() => fetch('/galaxy_data.php').then((r) => r.json()));
  if (real.stars_available && real.stars.length > 0 && count <= real.stars.length) return;
  const documents = await page.locator('[data-map-item]').evaluateAll((items) =>
    items.map((li) => ({
      id: Number(li.dataset.documentId),
      title: li.dataset.title,
      type: li.dataset.type,
    })),
  );
  await page.evaluate(
    (data) => window.dispatchEvent(new CustomEvent('tekkos:galaxy', { detail: data })),
    galaxyFor(documents, count),
  );
  testInfo.annotations.push({
    type: 'à revoir',
    description: `galaxy_data.php sans étoiles (list_chunk_refs() de B, R-B-01) : galaxie de remplacement de ${count} passages injectée.`,
  });
}

test.beforeAll(async ({ browser }) => {
  if (ALICE.password === '') return;
  const context = await browser.newContext();
  const page = await context.newPage();
  await login(page);
  for (const doc of DOCS) {
    const response = await context.request.post('/documents.php', {
      multipart: {
        _csrf: await csrfOf(context.request, '/documents.php'),
        action: 'upload',
        title: doc.title,
        description: '',
        file: { name: doc.file, mimeType: doc.mime, buffer: readFileSync(path.join(FIXTURES, doc.file)) },
      },
      maxRedirects: 0,
    });
    expect(response.status(), `dépôt de ${doc.file}`).toBe(303);
  }
  await context.close();
});

test.afterAll(async ({ browser }) => {
  if (ALICE.password === '') return;
  const context = await browser.newContext();
  const page = await context.newPage();
  await login(page);
  const html = await (await context.request.get('/galaxy.php')).text();
  for (const match of html.matchAll(/data-document-id="(\d+)"[^>]*data-title="([^"]*)"/g)) {
    if (!match[2].startsWith(STAMP)) continue;
    await context.request.post('/documents.php', {
      form: { _csrf: await csrfOf(context.request, '/documents.php'), action: 'delete', id: match[1] },
      maxRedirects: 0,
    });
  }
  await context.close();
});

test.beforeEach(async ({ page }) => {
  test.skip(ALICE.password === '', 'TEKKOS_ALICE_PASSWORD ou TEKKOS_TEST_PASSWORD absent');
  consoleErrors = [];
  page.on('console', (message) => {
    if (message.type() !== 'error') return;
    if (!TOLERATED.some((pattern) => pattern.test(message.text()))) consoleErrors.push(message.text());
  });
  page.on('pageerror', (error) => consoleErrors.push(error.message));
  await login(page);
});

test.afterEach(() => {
  expect(consoleErrors, 'erreurs dans la console').toEqual([]);
});

test('carte avec le monde : filtres et liste synchronisés, Centrer au clavier, Finale rejouable', async ({
  page,
}, testInfo) => {
  test.setTimeout(60_000);
  await openMap(page, testInfo);
  const finale = page.getByRole('button', { name: 'Finale' });
  await expect(finale).toBeVisible();
  const url = page.url();

  // Filtre par type : la liste suit tout de suite, sans navigation.
  const txtItem = page.locator('[data-map-item][data-type="txt"]').filter({ hasText: STAMP });
  const docxItem = page.locator('[data-map-item][data-type="docx"]').filter({ hasText: STAMP });
  await expect(txtItem).toBeVisible();
  await page.locator('input[data-map-type][value="txt"]').uncheck();
  await expect(txtItem).toBeHidden();
  await expect(docxItem).toBeVisible();
  await expect(page.locator('[data-map-count]')).toContainText(/ sur /);
  // Recherche par titre (sans accents ni majuscules).
  await page.locator('input[data-map-type][value="txt"]').check();
  await page.getByLabel('Rechercher par titre').fill(`${STAMP} reglement`.toUpperCase());
  await expect(txtItem).toBeHidden();
  await expect(docxItem).toBeVisible();
  await page.getByRole('button', { name: 'Filtrer' }).click();
  await expect(page.locator('[data-map-count]')).toHaveText(/^1 document sur \d/);
  expect(page.url()).toBe(url);
  await page.getByLabel('Rechercher par titre').fill('');
  await page.getByRole('button', { name: 'Filtrer' }).click();
  await expect(txtItem).toBeVisible();

  // Clavier : Centrer depuis la liste.
  const center = docxItem.getByRole('button', { name: /Centrer/ });
  await center.focus();
  await page.keyboard.press('Enter');
  await expect(docxItem).toHaveAttribute('data-map-current', '');

  // Finale : jouée jusqu'au bout, puis rejouée au milieu (aucune erreur, état stable).
  await finale.click();
  await expect(page.locator('html')).toHaveAttribute('data-sequence', 'm10');
  await expect(page.locator('html')).toHaveAttribute('data-sequence-state', 'running');
  await page.waitForTimeout(1200);
  await finale.press('Enter');
  await expect(page.locator('html')).toHaveAttribute('data-sequence-state', 'complete', { timeout: 12_000 });
  // Échap pendant une finale : état final stable tout de suite.
  await finale.click();
  await page.waitForTimeout(500);
  await page.keyboard.press('Escape');
  await expect(page.locator('html')).toHaveAttribute('data-sequence-state', 'finished');
  await expect(page.locator('html')).toHaveClass(/world-map/);
});

test('sortie de la carte : le canvas rend les pointeurs à l’interface', async ({ page }, testInfo) => {
  await openMap(page, testInfo);
  expect(await page.evaluate(() => getComputedStyle(document.getElementById('world')).pointerEvents)).toBe(
    'auto',
  );
  // Navigation htmx vers le tableau de bord.
  await page
    .getByRole('navigation', { name: 'Navigation principale' })
    .getByRole('link', { name: 'Tableau de bord' })
    .click();
  await expect(page).toHaveURL(/\/dashboard\.php$/);
  await expect(page.locator('html')).not.toHaveClass(/world-map/);
  expect(await page.evaluate(() => getComputedStyle(document.getElementById('world')).pointerEvents)).toBe(
    'none',
  );
  // Un lien de la page reçoit bien le clic (le canvas ne l'intercepte plus).
  await page
    .getByRole('navigation', { name: 'Navigation principale' })
    .getByRole('link', { name: 'Carte' })
    .click();
  await expect(page).toHaveURL(/\/galaxy\.php$/);
  await expect(page.locator('html')).toHaveClass(/world-map/, { timeout: 10_000 });
});

test('mesure : carte à 20 000 étoiles au niveau haute pendant une orbite, puis la finale', async ({
  page,
}, testInfo) => {
  test.setTimeout(90_000);
  await openMap(page, testInfo, 20_000);
  await page.waitForTimeout(1500);
  /** Images par seconde mesurées par requestAnimationFrame pendant `ms`. */
  const fps = (ms) =>
    page.evaluate(
      (duration) =>
        new Promise((resolve) => {
          let frames = 0;
          const start = performance.now();
          const tick = (now) => {
            frames++;
            if (now - start < duration) requestAnimationFrame(tick);
            else resolve(Math.round((frames * 1000) / (now - start)));
          };
          requestAnimationFrame(tick);
        }),
      ms,
    );
  // Orbite : glissé lent au milieu de la galaxie (hors des panneaux).
  const orbit = (async () => {
    await page.mouse.move(300, 620);
    await page.mouse.down();
    for (let i = 0; i < 60; i++) {
      await page.mouse.move(300 + i * 4, 620 - i, { steps: 1 });
      await page.waitForTimeout(40);
    }
    await page.mouse.up();
  })();
  const orbitFps = await fps(2500);
  await orbit;
  await page.getByRole('button', { name: 'Finale' }).click();
  const finaleFps = await fps(3000);
  testInfo.annotations.push({
    type: 'mesure',
    description: `carte haute, 20 000 étoiles : ${orbitFps} i/s en orbite, ${finaleFps} i/s pendant la finale`,
  });
  console.log(testInfo.annotations.at(-1)?.description);
  expect(orbitFps).toBeGreaterThanOrEqual(50);
});
