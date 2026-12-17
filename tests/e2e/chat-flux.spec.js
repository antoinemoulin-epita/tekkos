/**
 * Assistant avec JS (palier 2, M5 à M7 côté interface) : flux /chat_stream.php lu par fetch, sources et
 * distances en HTML, cadran, zone aria-live, introuvable avec ses actions, annulation, panneau de la source.
 *
 * Embeddings : faux serveur local de infra/dev ; LLM : faux fournisseur ou repli « passages trouvés ».
 * Pas d'étiquette @ia tant que ces réglages locaux sont ceux par défaut.
 * Chaque test crée son document (titre « e2e-flux-… ») et le supprime à la fin.
 */
import { test, expect } from '@playwright/test';
import path from 'node:path';
import AxeBuilder from '@axe-core/playwright';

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
const PREFIX = `e2e-flux-${Date.now()}`;
/** 4xx voulus, et 501 de source.php tant que get_chunk() de B n'est pas livrée (repli sur l'extrait). */
const TOLERATED = [/Failed to load resource: the server responded with a status of (4\d\d|501)/];
const DISTANCE = new Intl.NumberFormat('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const IN_SCOPE = 'Quel est le plafond de remboursement du repas ?';
const OFF_TOPIC = 'Combien coûte un abonnement à la salle de sport du quartier ?';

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
  // Journal des événements tekkos:* du flux, lu par les tests.
  await page.addInitScript(() => {
    window.__flux = [];
    for (const name of [
      'ask',
      'retrieval',
      'token',
      'answer-done',
      'notfound',
      'error',
      'source-open',
      'source-close',
    ]) {
      window.addEventListener(`tekkos:${name}`, (event) =>
        window.__flux.push({ name, detail: event.detail }),
      );
    }
  });

  await page.goto('/login.php');
  await page.getByLabel('Adresse e-mail').fill(ALICE.email);
  await page.getByLabel('Mot de passe').fill(ALICE.password);
  await page.getByRole('button', { name: 'Se connecter' }).click();
  await expect(page).toHaveURL(/\/dashboard\.php$/);
});

test.afterEach(async ({ page }) => {
  if (ALICE.password !== '') {
    await page.goto('/documents.php');
    const csrf = (await page.locator('meta[name="csrf-token"]').getAttribute('content')) ?? '';
    for (const item of await page.locator('[data-document-id]').all()) {
      const title = (await item.locator('h3').textContent())?.trim() ?? '';
      if (!title.startsWith(PREFIX)) continue;
      const id = (await item.getAttribute('data-document-id')) ?? '';
      await page.request.post('/documents.php', { form: { _csrf: csrf, action: 'delete', id } });
    }
  }
  expect(consoleErrors, 'erreurs dans la console').toEqual([]);
});

async function uploadProcedure(page) {
  await page.goto('/documents.php');
  await page
    .getByLabel('Fichier (TXT, PDF ou DOCX)')
    .setInputFiles(path.join(FIXTURES, 'procedure-remboursement.txt'));
  await page.getByLabel('Titre (facultatif)').fill(`${PREFIX}-procedure`);
  await page.getByRole('button', { name: 'Déposer le document' }).click();
  await expect(page.locator('[data-flash]')).toContainText('ajouté');
}

/** Va sur l'assistant et pose une question par le formulaire (interception JS). */
async function ask(page, question, url = '/chat.php') {
  await page.goto(url);
  await page.evaluate(() => {
    window.__noReload = true;
    window.__flux = [];
  });
  await page.getByLabel('Votre question').fill(question);
  const request = page.waitForRequest((r) => r.url().endsWith('/chat_stream.php') && r.method() === 'POST');
  await page.getByRole('button', { name: 'Poser la question' }).click();
  await request;
}

/** Événements tekkos:* reçus depuis la dernière question. */
async function flux(page, name) {
  return page.evaluate((n) => window.__flux.filter((e) => e.name === n).map((e) => e.detail), name);
}

test('une question passe par le flux : sources, distances du serveur, cadran et annonce @responsive', async ({
  page,
}) => {
  await uploadProcedure(page);
  await ask(page, IN_SCOPE);

  const result = page.locator('[data-chat-result]');
  await expect(result.getByRole('heading', { level: 2 })).toHaveText(
    /^(Réponse|Passages trouvés \(réponse IA bientôt disponible\))$/,
  );
  await expect(result.locator('[data-source]').first()).toBeVisible();
  await expect.poll(async () => (await flux(page, 'answer-done')).length).toBe(1);

  // Les distances affichées sont exactement celles de l'événement retrieval, au format français.
  const [retrieval] = await flux(page, 'retrieval');
  expect(retrieval.top.length).toBeGreaterThan(0);
  const shown = await result.locator('[data-source]').evaluateAll((items) =>
    items.map((li) => ({
      chunk: Number(li.getAttribute('data-chunk-id')),
      distance: li.querySelector('[data-distance]')?.textContent,
    })),
  );
  const [done] = await flux(page, 'answer-done');
  const listed = done.sources?.length ? done.sources : retrieval.top;
  expect(shown).toEqual(listed.map((s) => ({ chunk: s.chunk_id, distance: DISTANCE.format(s.distance) })));
  for (const item of shown) expect(item.distance).toMatch(/^\d,\d\d$/);

  const source = result
    .locator('[data-source]')
    .filter({ hasText: `${PREFIX}-procedure` })
    .first();
  await expect(source).toContainText('25 euros');
  await expect(source.locator('.badge')).toHaveText('TXT');

  // Cadran : un point par passage du top, même distance, et son tableau masqué.
  const dial = page.locator('[data-dial]');
  await expect(dial).toBeVisible();
  await expect(dial.locator('.dial-point')).toHaveCount(retrieval.top.length);
  await expect(dial.locator('table tbody tr').first().locator('td').nth(1)).toHaveText(
    DISTANCE.format(retrieval.top[0].distance),
  );

  // Zone aria-live : annonces par phrase (des paragraphes entiers, pas des morceaux).
  const live = page.locator('[data-chat-live]');
  await expect(live).toHaveAttribute('aria-live', 'polite');
  await expect(live.locator('p').first()).toHaveText(/\S.*[.!?…)]$/);
  await expect(result).toHaveAttribute('aria-live', 'off');

  // Pas de rechargement, bouton réactivé, question gardée dans le champ.
  expect(await page.evaluate(() => window.__noReload)).toBe(true);
  await expect(page.getByRole('button', { name: 'Poser la question' })).toBeEnabled();
  await expect(page.getByLabel('Votre question')).toHaveValue(IN_SCOPE);
});

test('une question hors sujet : message M7 avec les valeurs réelles, « Reformuler » met le focus', async ({
  page,
}) => {
  await uploadProcedure(page);
  await ask(page, OFF_TOPIC);

  const result = page.locator('[data-chat-result]');
  await expect(result.getByRole('heading', { level: 2 })).toHaveText('Information introuvable');
  const [notfound] = await flux(page, 'notfound');
  await expect(result.locator('[data-notfound-message]')).toHaveText(
    `Je ne trouve pas cette information dans vos documents. Passage le plus proche : distance ${DISTANCE.format(
      notfound.best_distance,
    )} (seuil ${DISTANCE.format(notfound.threshold)}).`,
  );
  await expect(result.locator('[data-source]')).toHaveCount(0);
  await expect(page.locator('[data-chat-live]')).toContainText(
    `Distance la plus proche ${DISTANCE.format(notfound.best_distance)}, seuil ${DISTANCE.format(notfound.threshold)}.`,
  );
  // Les échos du top tombent hors de l'anneau du seuil.
  await expect(page.locator('[data-dial] .dial-point.is-far')).toHaveCount(notfound.top.length);

  await result.getByRole('button', { name: 'Reformuler' }).click();
  await expect(page.getByLabel('Votre question')).toBeFocused();
  await expect(page.getByLabel('Votre question')).toHaveValue(OFF_TOPIC);

  // « Voir le passage le plus proche » ouvre le panneau sur top[0], Échap le ferme et rend le focus.
  const nearest = result.getByRole('button', { name: 'Voir le passage le plus proche' });
  await nearest.click();
  const panel = page.locator('[data-source-panel]');
  await expect(panel).toBeVisible();
  expect((await flux(page, 'source-open')).at(-1)).toEqual({ chunk_id: notfound.top[0].chunk_id });
  await page.keyboard.press('Escape');
  await expect(panel).toBeHidden();
  await expect(nearest).toBeFocused();
});

test('deux questions de suite : la première est annulée, aucun flux ne reste ouvert', async ({ page }) => {
  await uploadProcedure(page);
  // La première requête est retenue 1,5 s côté réseau : la seconde part pendant qu'elle est ouverte.
  let first = true;
  await page.route('**/chat_stream.php', async (route) => {
    if (first) {
      first = false;
      await new Promise((resolve) => setTimeout(resolve, 1500));
    }
    await route.continue().catch(() => {});
  });
  const failed = [];
  page.on('requestfailed', (request) => {
    if (request.url().endsWith('/chat_stream.php')) failed.push(request.failure()?.errorText ?? '');
  });
  const finished = [];
  page.on('requestfinished', (request) => {
    if (request.url().endsWith('/chat_stream.php')) finished.push(request.url());
  });

  await ask(page, OFF_TOPIC);
  await expect(page.getByRole('button', { name: 'Poser la question' })).toBeDisabled();
  const field = page.getByLabel('Votre question');
  await field.fill(IN_SCOPE);
  await field.press('Control+Enter');

  const result = page.locator('[data-chat-result]');
  await expect(result.getByRole('heading', { level: 2 })).toHaveText(
    /^(Réponse|Passages trouvés \(réponse IA bientôt disponible\))$/,
  );
  await expect.poll(async () => (await flux(page, 'answer-done')).length).toBe(1);
  // Seule la seconde question a produit des événements ; la première a été annulée côté navigateur.
  expect((await flux(page, 'ask')).map((d) => d.question)).toEqual([OFF_TOPIC, IN_SCOPE]);
  expect(await flux(page, 'notfound')).toEqual([]);
  expect(await flux(page, 'retrieval')).toHaveLength(1);
  await expect.poll(() => failed.length).toBe(1);
  await expect.poll(() => finished.length).toBe(1);
  await expect(page.getByRole('button', { name: 'Poser la question' })).toBeEnabled();
  await expect(page.locator('[data-chat-stop]')).toBeHidden();
});

test('le panneau de la source : passage, document, lien, Échap rend le focus @responsive', async ({
  page,
}) => {
  await uploadProcedure(page);
  await ask(page, IN_SCOPE);
  const result = page.locator('[data-chat-result]');
  const opener = result
    .locator('[data-source]')
    .first()
    .getByRole('button', { name: /^Voir le passage/ });
  await expect(opener).toBeVisible();
  await opener.click();

  const panel = page.getByRole('dialog', { name: 'Passage cité' });
  await expect(panel).toBeVisible();
  await expect(panel.locator('[data-source-text]')).not.toBeEmpty();
  await expect(panel.locator('.badge')).toBeVisible();
  await expect(panel.getByRole('link', { name: /Ouvrir le document/ })).toHaveAttribute(
    'href',
    /^\/file\.php\?doc=\d+$/,
  );
  await expect(panel.getByRole('button', { name: 'Fermer' })).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(panel).toBeHidden();
  await expect(opener).toBeFocused();
  expect((await flux(page, 'source-close')).length).toBe(1);

  // Une citation ou le bouton Fermer suivent le même chemin.
  await opener.click();
  await panel.getByRole('button', { name: 'Fermer' }).click();
  await expect(panel).toBeHidden();
  await expect(opener).toBeFocused();
});

test('mouvement réduit et niveau repli : mêmes informations, sans violation axe grave', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await uploadProcedure(page);
  await ask(page, IN_SCOPE, '/chat.php?quality=repli');
  const result = page.locator('[data-chat-result]');
  await expect(result.locator('[data-source]').first()).toBeVisible();
  await expect(page.locator('[data-dial] .dial-point').first()).toBeVisible();
  await expect.poll(async () => (await flux(page, 'answer-done')).length).toBe(1);
  const [retrieval] = await flux(page, 'retrieval');
  await expect(result.locator('[data-source] [data-distance]').first()).toHaveText(
    DISTANCE.format(retrieval.top[0].distance),
  );

  const axe = await new AxeBuilder({ page }).analyze();
  const serious = axe.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical');
  expect(serious.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`)).toEqual([]);

  await result
    .locator('[data-source]')
    .first()
    .getByRole('button', { name: /^Voir le passage/ })
    .click();
  await expect(page.getByRole('dialog', { name: 'Passage cité' })).toBeVisible();
  const axeDialog = await new AxeBuilder({ page }).include('[data-source-panel]').analyze();
  expect(axeDialog.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical')).toEqual([]);
});
