/**
 * Palier 3 sur le vrai site (projet « gpu » : le monde 3D tourne) : ouverture (M1), récit de l'accueil
 * (M2), plongée après la connexion (M3). THE_PLAN §6, critères d'acceptation.
 *
 * - M1 : forcée par ?opening=1 (sous Playwright, navigator.webdriver la coupe sinon) ; contenu de la page
 *   dans le DOM et accessible dès le départ, bouton « Passer » au clavier après 1 s, Échap, ≤ 4,5 s, aucun
 *   décalage de mise en page, clé de session posée ;
 * - M2 : monde forcé (?quality=haute) : illustrations de repli masquées (visibility), épingles et Lenis,
 *   texte lisible dans chaque chapitre, aucun défilement horizontal, i/s pendant le défilement (annotation) ;
 *   mouvement réduit : ni Lenis, ni épingle, ni scrub ;
 * - M3 : connexion d'Alice (mot de passe de test lu dans l'environnement), plongée lancée, interrompue
 *   par un clic, tableau de bord utilisable.
 * Le régisseur écrit, en local seulement, html[data-sequence] et html[data-sequence-state].
 */
import { test, expect } from '@playwright/test';

const ALICE = {
  email: process.env.TEKKOS_ALICE_EMAIL ?? 'alice@tekkos.test',
  password: process.env.TEKKOS_ALICE_PASSWORD ?? process.env.TEKKOS_TEST_PASSWORD ?? '',
};
/** Réponses 4xx voulues ailleurs : aucune attendue ici. */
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

/** @param {import('@playwright/test').Page} page */
const overflow = (page) => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);

test.describe('M1 : ouverture', () => {
  test('contenu présent dès le départ, Passer au clavier après 1 s, clé de session', async ({ page }) => {
    await page.addInitScript(() => {
      window.__shifts = 0;
      new PerformanceObserver((list) => {
        for (const entry of list.getEntries()) window.__shifts += /** @type {any} */ (entry).value;
      }).observe({ type: 'layout-shift', buffered: true });
    });
    await page.goto('/?opening=1&quality=haute');
    const layer = page.locator('[data-opening]');
    await expect(layer).toBeAttached();
    // Le contenu reste lisible par les lecteurs d'écran : seule la partie dessinée est aria-hidden.
    await expect(page.getByRole('heading', { level: 1, name: 'Tekkos' })).toBeAttached();
    await expect(page.locator('[data-opening] .opening-art')).toHaveAttribute('aria-hidden', 'true');
    expect(await page.evaluate(() => sessionStorage.getItem('tekkos.opening'))).toBe('1');

    const skip = page.getByRole('button', { name: /Passer/ });
    await expect(skip).toBeHidden();
    await expect(skip).toBeVisible({ timeout: 1500 });
    // Capture à mi-parcours (fil, impact ou logo), pour relecture visuelle.
    await page.screenshot({ path: test.info().outputPath('m1-mi-parcours.png') });
    await page.keyboard.press('Tab');
    await expect(skip).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(layer).not.toBeAttached({ timeout: 800 });
    expect(await page.evaluate(() => window.__shifts)).toBeLessThan(0.01);
  });

  test('Échap la termine ; sans action, elle dure 4,5 s au plus', async ({ page }) => {
    await page.goto('/?opening=1&quality=haute');
    await expect(page.locator('[data-opening]')).toBeAttached();
    await page.keyboard.press('Escape');
    await expect(page.locator('[data-opening]')).not.toBeAttached({ timeout: 800 });

    const start = Date.now();
    await page.goto('/?opening=1&quality=haute');
    await expect(page.locator('[data-opening]')).toBeAttached();
    await expect(page.locator('[data-opening]')).not.toBeAttached({ timeout: 6000 });
    const elapsed = Date.now() - start;
    test.info().annotations.push({ type: 'mesure', description: `ouverture complète : ${elapsed} ms` });
    expect(elapsed).toBeLessThanOrEqual(4500 + 700);
  });

  test('mouvement réduit : logo fixe, fondu court', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    const start = Date.now();
    await page.goto('/?opening=1&quality=haute');
    await expect(page.locator('[data-opening]')).not.toBeAttached({ timeout: 3000 });
    expect(Date.now() - start).toBeLessThan(2500);
  });
});

test.describe('M2 : récit de l’accueil', () => {
  test('monde forcé : épingles et Lenis, repli masqué, texte lisible, sans défilement horizontal', async ({
    page,
  }, testInfo) => {
    test.setTimeout(60_000);
    await page.goto('/?quality=haute');
    await expect(page.locator('html')).toHaveAttribute('data-story', 'scrub', { timeout: 20_000 });
    await expect(page.locator('html')).toHaveClass(/lenis/);
    expect(await page.locator('.pin-spacer').count()).toBe(5);
    const hidden = await page
      .locator('svg[data-fallback]')
      .evaluateAll((svgs) => svgs.map((svg) => getComputedStyle(svg).visibility));
    expect(hidden).toEqual(['hidden', 'hidden', 'hidden', 'hidden', 'hidden']);
    await expect(page.locator('[data-sample-notice]')).toBeVisible();

    // Défilement de toute la page en 6 s : images par seconde mesurées par requestAnimationFrame.
    const measure = await page.evaluate(async () => {
      const frames = [];
      let last = performance.now();
      let running = true;
      const loop = (t) => {
        frames.push(t - last);
        last = t;
        if (running) requestAnimationFrame(loop);
      };
      requestAnimationFrame(loop);
      const max = document.documentElement.scrollHeight - innerHeight;
      const start = performance.now();
      while (performance.now() - start < 6000) {
        await new Promise((resolve) => setTimeout(resolve, 40));
        window.scrollTo(0, ((performance.now() - start) / 6000) * max);
      }
      running = false;
      const sorted = frames.slice(5).sort((a, b) => a - b);
      return {
        fps: Math.round((frames.length / 6) * 10) / 10,
        median: sorted[sorted.length >> 1],
        p95: sorted[Math.floor(sorted.length * 0.95)],
      };
    });
    testInfo.annotations.push({
      type: 'mesure',
      description: `défilement de l'accueil, haute : ${measure.fps} i/s, image médiane ${measure.median.toFixed(1)} ms, 95e centile ${measure.p95.toFixed(1)} ms`,
    });
    console.log(testInfo.annotations.at(-1)?.description);
    expect(measure.fps).toBeGreaterThanOrEqual(45);

    for (const n of [1, 2, 3, 4, 5]) {
      const text = page.locator(`[data-chapter="${n}"] [data-chapter-text]`);
      await text.scrollIntoViewIfNeeded();
      await page.waitForTimeout(400);
      await expect(text).toBeVisible();
      expect(Number(await text.evaluate((el) => getComputedStyle(el).opacity))).toBeGreaterThan(0.99);
    }
    expect(await overflow(page)).toBe(0);
  });

  test('mouvement réduit : ni Lenis, ni épingle, ni scrub ; texte qui apparaît à l’entrée', async ({
    page,
  }) => {
    test.setTimeout(45_000);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('/?quality=haute');
    await expect(page.locator('html')).toHaveAttribute('data-story', 'reduced', { timeout: 20_000 });
    await expect(page.locator('html')).not.toHaveClass(/lenis/);
    expect(await page.locator('.pin-spacer').count()).toBe(0);
    const last = page.locator('[data-chapter="5"] [data-chapter-text]');
    await last.scrollIntoViewIfNeeded();
    await expect
      .poll(() => last.evaluate((el) => Number(getComputedStyle(el).opacity)))
      .toBeGreaterThan(0.99);
    expect(await overflow(page)).toBe(0);
  });

  test('navigation htmx vers la connexion : récit arrêté, épingles retirées', async ({ page }) => {
    await page.goto('/?quality=haute');
    await expect(page.locator('html')).toHaveAttribute('data-story', 'scrub', { timeout: 20_000 });
    await page.locator('[data-home-hero]').getByRole('link', { name: 'Se connecter' }).click();
    await expect(page).toHaveURL(/\/login\.php$/);
    await expect(page.locator('html')).not.toHaveAttribute('data-story', /.+/);
    await expect(page.locator('html')).not.toHaveClass(/lenis/);
    expect(await page.locator('.pin-spacer').count()).toBe(0);
  });
});

test.describe('M3 : plongée après la connexion', () => {
  test.beforeEach(() => {
    test.skip(ALICE.password === '', 'TEKKOS_ALICE_PASSWORD ou TEKKOS_TEST_PASSWORD absent');
  });

  test('lancée après la connexion, interrompue par un clic, tableau de bord utilisable', async ({ page }) => {
    test.setTimeout(45_000);
    await page.goto('/?quality=haute');
    await expect(page.locator('html')).toHaveAttribute('data-story', 'scrub', { timeout: 20_000 });
    // Depuis l'accueil : les étoiles d'exemple sont à l'écran, puis la connexion (navigation htmx).
    await page.locator('[data-home-hero]').getByRole('link', { name: 'Se connecter' }).click();
    await expect(page).toHaveURL(/\/login\.php$/);
    await page.getByLabel('Adresse e-mail').fill(ALICE.email);
    await page.getByLabel('Mot de passe').fill(ALICE.password);
    await page.getByRole('button', { name: 'Se connecter' }).click();
    await expect(page).toHaveURL(/\/dashboard\.php$/);
    await expect(page.locator('html')).toHaveAttribute('data-sequence', 'm03');
    await page.waitForTimeout(300);
    await page.screenshot({ path: test.info().outputPath('m3-vol.png') });
    // Toute action interrompt le vol : état final stable.
    await page.mouse.click(5, 300);
    await expect(page.locator('html')).toHaveAttribute('data-sequence-state', /finished|complete|stopped/);
    // Le tableau de bord sert tout de suite.
    await page.getByRole('link', { name: 'Voir mes documents' }).click();
    await expect(page).toHaveURL(/\/documents\.php$/);
  });
});
