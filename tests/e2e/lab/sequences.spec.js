/**
 * Captures des séquences M1 à M10 dans fx-lab (THE_PLAN §6, .claude/rules/tests.md) : une capture par
 * étiquette, monde figé, données d'exemple, graine 1, niveau haute.
 *
 * Projet Playwright « gpu » seulement (Chromium avec accélération matérielle) : les références sont
 * produites sur la machine d'Antoine (GPU Apple M4 Pro), jamais en CI. Seuil toléré : 3 % de pixels
 * différents (maxDiffPixelRatio 0.03), pour le grain du bloom et l'anticrénelage qui varient d'un pilote à
 * l'autre ; une séquence cassée (objet absent, étape manquante) dépasse largement ce seuil.
 *
 * Instant de chaque capture : étiquette + 0,3 s (le temps fort est engagé et visible ; à l'instant exact,
 * certaines étapes n'ont pas encore changé l'image). Les instants viennent de window.__tekkos.labels(id).
 */
import { test, expect } from '@playwright/test';

const SEQUENCES = ['m01', 'm02', 'm03', 'm04', 'm05', 'm06', 'm07', 'm08', 'm09', 'm10'];
const OFFSET = 0.3;
/** Réponses 4xx et 501 voulues ailleurs : aucune ici, la page fx-lab n'appelle aucun point d'entrée. */
const TOLERATED = [];

/** @type {string[]} */
let consoleErrors = [];

test.beforeEach(async ({ page }) => {
  consoleErrors = [];
  page.on('console', (message) => {
    if (message.type() !== 'error') return;
    if (!TOLERATED.some((pattern) => pattern.test(message.text()))) consoleErrors.push(message.text());
  });
  page.on('pageerror', (error) => consoleErrors.push(error.message));
});

test.afterEach(() => {
  expect(consoleErrors, 'erreurs dans la console').toEqual([]);
});

/**
 * @param {import('@playwright/test').Page} page
 * @param {string} query
 */
async function openLab(page, query) {
  await page.goto(`/fx-lab.php?${query}`);
  await page.waitForFunction(() => document.documentElement.dataset.labReady === '1', null, {
    timeout: 20_000,
  });
}

/** @param {number} t */
const fmt = (t) => (Math.round(t * 1000) / 1000).toFixed(3);

for (const id of SEQUENCES) {
  test(`${id} : une capture figée par étiquette`, async ({ page }) => {
    test.setTimeout(120_000);
    await openLab(page, `play=${id}&seed=1&quality=haute&data=demo&t=0&freeze=1`);
    expect(await page.evaluate(() => window.__tekkos?.info().quality)).toBe('haute');
    const labels = await page.evaluate((seq) => window.__tekkos.labels(seq), id);
    expect(labels).toBeTruthy();
    const names = Object.keys(labels).filter((name) => name !== 'end');
    expect(names.length).toBeGreaterThanOrEqual(4);

    for (const name of names) {
      const t = Math.min(labels[name] + OFFSET, labels.end);
      await openLab(page, `play=${id}&seed=1&quality=haute&data=demo&t=${fmt(t)}&freeze=1`);
      const info = await page.evaluate(() => window.__tekkos.info());
      expect(info.frozen, `${id} ${name} figé`).toBe(true);
      await expect(page).toHaveScreenshot(`${id}-${name}.png`, {
        maxDiffPixelRatio: 0.03,
        mask: [page.locator('[data-lab-status]')],
        animations: 'disabled',
      });
    }
  });
}

test('m05 joué de bout en bout (événements simulés) : sauts aux étiquettes et relance au milieu', async ({
  page,
}) => {
  test.setTimeout(60_000);
  await openLab(page, 'play=m05&seed=1&quality=haute&data=demo');
  // Lecture complète avec retrieval à 0,9 s et des morceaux de réponse toutes les 50 ms.
  await page.waitForFunction(() => window.__tekkos.info().prism === 'answer', null, { timeout: 15_000 });
  const objects = await page.evaluate(() => window.__tekkos.info().objects);
  expect(objects.threads).toBe(true);
  expect(objects.labels).toBe(true);

  // Saut à chaque étiquette : état cohérent (monde figé, aucune exception).
  const labels = await page.evaluate(() => window.__tekkos.labels('m05'));
  for (const name of Object.keys(labels).filter((n) => n !== 'end')) {
    const result = await page.evaluate((label) => window.__tekkos.seek('m05', label), name);
    expect(result.time).toBeCloseTo(labels[name], 3);
  }

  // Interruption : la séquence relancée au milieu repart d'un état stable, sans animation fantôme.
  await page.evaluate(() => window.__tekkos.play('m05'));
  await page.waitForTimeout(1200);
  await page.evaluate(() => window.__tekkos.play('m05'));
  await page.waitForFunction(() => window.__tekkos.info().prism === 'answer', null, { timeout: 15_000 });
  const after = await page.evaluate(() => window.__tekkos.info());
  expect(after.frozen).toBe(false);
});

test('mouvement réduit : m05 et m07 donnent les mêmes informations, sans vol', async ({ page }) => {
  test.setTimeout(60_000);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await openLab(page, 'play=m05&seed=1&quality=haute&data=demo');
  await page.waitForFunction(() => window.__tekkos.info().prism === 'answer', null, { timeout: 15_000 });
  const info = await page.evaluate(() => window.__tekkos.info());
  expect(info.reducedMotion).toBe(true);
  expect(info.objects.threads).toBe(true);
  // Séquence réduite : courte (≤ 1,2 s), étiquettes toutes présentes.
  const labels = await page.evaluate(() => window.__tekkos.labels('m05'));
  expect(labels.end).toBeLessThanOrEqual(1.2);
  await openLab(page, 'play=m07&seed=1&quality=haute&data=demo&t=0.8&freeze=1');
  await expect(page).toHaveScreenshot('m07-reduit.png', {
    maxDiffPixelRatio: 0.03,
    mask: [page.locator('[data-lab-status]')],
  });
});

test('m04 et m06 joués (documents en particules) : la page se forme, part, revient ; relance au milieu sans fantôme', async ({
  page,
}) => {
  test.setTimeout(60_000);
  // M4 : envoi simulé, réponse à 2,6 s ; la vraie page du fichier d'exemple devient particules.
  await openLab(page, 'play=m04&seed=1&quality=haute&data=demo');
  await page.waitForFunction(() => window.__tekkos.world.particlePage.active, null, { timeout: 8000 });
  expect(await page.evaluate(() => window.__tekkos.world.particlePage.count)).toBeGreaterThan(20000);
  // Relance au milieu : l'ancienne page est retirée, la nouvelle repart d'un état stable.
  const before = await page.evaluate(() => window.__tekkos.info().stars);
  await page.evaluate(() => window.__tekkos.play('m04'));
  await page.waitForTimeout(800);
  await page.evaluate(() => window.__tekkos.play('m04'));
  // Une étoile par passage réel (42 dans les données d'exemple), toutes nées à la fin.
  await page.waitForFunction(
    (count) => window.__tekkos.info().stars === count + 42 && window.__tekkos.world.galaxy.birth === 1,
    before,
    { timeout: 10_000 },
  );
  await page.waitForFunction(() => !window.__tekkos.world.particlePage.active, null, { timeout: 10_000 });
  // M6 : la page du passage naît de son étoile, puis y retourne à la fermeture (3,4 s).
  await openLab(page, 'play=m06&seed=1&quality=haute&data=demo');
  await page.waitForFunction(() => window.__tekkos.world.particlePage.crispness > 0.9, null, {
    timeout: 8000,
  });
  await page.waitForFunction(() => !window.__tekkos.world.particlePage.active, null, { timeout: 10_000 });
});

test('niveau basse : m04 annonce le nombre exact de passages, sans note de ratio', async ({ page }) => {
  await openLab(page, 'play=m04&seed=1&quality=basse&data=demo&t=6&freeze=1');
  // Les particules sont la page elle-même (moins nombreuses en basse) ; les étoiles, une par passage.
  await expect(page.locator('[data-upload-counter] p').first()).toHaveText('42 passages ajoutés');
  await expect(page.locator('[data-upload-counter] p').nth(1)).toBeHidden();
});

test('mesure au niveau haute pendant l’onde de m05 (appels de dessin, temps d’image)', async ({
  page,
}, testInfo) => {
  test.setTimeout(60_000);
  await openLab(page, 'play=m05&seed=1&quality=haute&data=demo');
  // L'onde part à retrieval (0,9 s) et dure 1 s : échantillons pendant cette fenêtre.
  const samples = await page.evaluate(async () => {
    const out = [];
    const start = performance.now();
    while (performance.now() - start < 2600) {
      await new Promise((resolve) => setTimeout(resolve, 100));
      const s = window.__tekkos.stats();
      out.push({
        t: Math.round(performance.now() - start),
        calls: s.scene.calls,
        frame: s.frame.calls,
        ms: s.frameMs,
        fps: s.fps,
      });
    }
    return out;
  });
  const during = samples.filter((s) => s.t >= 900 && s.t <= 2200);
  const maxCalls = Math.max(...during.map((s) => s.calls));
  const median = during.map((s) => s.ms).sort((a, b) => a - b)[during.length >> 1];
  testInfo.annotations.push({
    type: 'mesure',
    description: `onde m05, haute : ${maxCalls} appels de dessin (scène), ${Math.max(...during.map((s) => s.frame))} avec le post-traitement, temps d'image médian ${median} ms`,
  });
  console.log(testInfo.annotations.at(-1)?.description);
  expect(maxCalls).toBeLessThanOrEqual(60);
});

test('m09 joué : incident simulé puis tokens du secours, bandeau puis pastille, prisme recomposé', async ({
  page,
}) => {
  test.setTimeout(60_000);
  await openLab(page, 'play=m09&seed=1&quality=haute&data=demo');
  const banner = page.locator('[data-incident="failover"]');
  await expect(banner).toHaveText('Fournisseur principal indisponible, bascule vers le secours.');
  await expect(banner).toHaveAttribute('role', 'status');
  // Tokens à 2,6 s : la pastille remplace le bandeau, la recomposition dure 1,2 s.
  await expect(page.locator('[data-incident="backup"]')).toHaveText('Secours : Mistral', { timeout: 8000 });
  await page.waitForTimeout(1600);
  const info = await page.evaluate(() => window.__tekkos.info());
  expect(info.prism).toBe('answer');
  // Relance au milieu (window.__tekkos.play, sans bandeau) : état stable, aucune exception, prisme recomposé.
  await page.evaluate(() => window.__tekkos.play('m09'));
  await page.waitForTimeout(800);
  await page.evaluate(() => window.__tekkos.play('m09'));
  await page.waitForFunction(() => window.__tekkos.info().prism === 'answer', null, { timeout: 10_000 });
});

test('mouvement réduit : m09 et m10 en fondus courts, mêmes étapes', async ({ page }) => {
  test.setTimeout(60_000);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await openLab(page, 'play=m10&seed=1&quality=haute&data=demo&t=0&freeze=1');
  const finale = await page.evaluate(() => window.__tekkos.labels('m10'));
  // Pas de migration : le logo apparaît en 0,4 s et tient 2 s.
  expect(finale.logo).toBeLessThanOrEqual(0.4);
  expect(finale.retour - finale.logo).toBeCloseTo(2, 3);
  const panne = await page.evaluate(() => window.__tekkos.labels('m09'));
  expect(panne.alerte).toBeLessThanOrEqual(0.2);
  await openLab(
    page,
    `play=m09&seed=1&quality=haute&data=demo&t=${(panne.alerte + 0.3).toFixed(3)}&freeze=1`,
  );
  await expect(page).toHaveScreenshot('m09-reduit.png', {
    maxDiffPixelRatio: 0.03,
    mask: [page.locator('[data-lab-status]')],
  });
});

/**
 * Documents en particules (ParticleImage, ressort) : préréglages fx-lab figés à quelques instants du script
 * de la démo (état simulé par pas fixes, donc reproductible), et budget d'appels de dessin (≤ 60).
 */
const PARTICLE_PRESETS = /** @type {Array<[string, number[]]>} */ ([
  ['page-globe', [0, 0.6, 2.5, 6]],
  ['question-lettres', [0, 0.5, 1.5]],
  ['page-texte', [0]],
  ['page-docx', [0]],
  ['page-erreur', [0]],
]);

for (const [id, times] of PARTICLE_PRESETS) {
  test(`${id} : document en particules, captures figées`, async ({ page }) => {
    test.setTimeout(90_000);
    for (const t of times) {
      await openLab(page, `preset=${id}&seed=1&quality=haute&data=demo&t=${fmt(t)}&freeze=1`);
      const state = await page.evaluate(() => {
        const world = window.__tekkos.world;
        const objects = world.lazyObjects();
        const image = 'particleText' in objects ? world.particleText : world.particlePage;
        return { frozen: world.frozen, calls: window.__tekkos.stats().scene.calls, count: image.count };
      });
      expect(state.frozen, `${id} t=${t} figé`).toBe(true);
      expect(state.calls).toBeLessThanOrEqual(60);
      expect(state.count).toBeGreaterThan(id === 'question-lettres' ? 500 : 50000);
      await expect(page).toHaveScreenshot(`${id}-${fmt(t)}.png`, {
        maxDiffPixelRatio: 0.03,
        mask: [page.locator('[data-lab-status]')],
        animations: 'disabled',
      });
    }
  });
}

test('page-globe joué : maintenir le pointeur forme le globe, relâcher reforme la page, rien ne fuit', async ({
  page,
}) => {
  test.setTimeout(60_000);
  await openLab(page, 'preset=page-globe&seed=1&quality=haute&data=demo');
  const morph = () => page.evaluate(() => window.__tekkos.world.particlePage.morph);
  await page.mouse.move(1000, 500);
  await page.mouse.down();
  await page.waitForFunction(() => window.__tekkos.world.particlePage.settled, null, { timeout: 8000 });
  expect(await morph()).toBe(1);
  await page.mouse.up();
  await page.waitForFunction(
    () => window.__tekkos.world.particlePage.settled && window.__tekkos.world.particlePage.crispness > 0.9,
    null,
    { timeout: 8000 },
  );
  expect(await morph()).toBe(0);
  // Libération : géométries et textures reviennent à zéro.
  const report = await page.evaluate(() => window.__tekkos.world.dispose());
  expect(report.memory).toEqual({ geometries: 0, textures: 0 });
});
