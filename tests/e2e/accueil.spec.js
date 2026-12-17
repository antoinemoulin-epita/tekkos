/**
 * Page d'accueil des visiteurs : le récit en cinq chapitres (moment M2, P3-M2-01 et P3-IMG-01).
 *
 * - le titre, les cinq chapitres dans l'ordre et leurs illustrations de repli ;
 * - les chiffres affichés (taille des passages, chevauchement, K, seuil) égaux à la configuration réelle,
 *   lue dans le conteneur (signature de chunk_text() d'Anna, RAG_TOP_K, RAG_MAX_DISTANCE) ;
 * - la mention des données d'exemple, les liens Créer un compte et Se connecter ;
 * - accessibilité (axe), aucun défilement horizontal de 360 à 1440 px, contenu complet sans JavaScript ;
 * - un utilisateur connecté qui ouvre / est renvoyé au tableau de bord.
 */
import { execFileSync } from 'node:child_process';
import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { clearRateLimits, ALICE, horizontalOverflow, login, watchConsole } from './helpers/comptes.js';

// Les limites de débit (questions, dépôts) cumulent sur toute la suite : on les remet à zéro avant chaque test.
test.beforeEach(() => {
  clearRateLimits();
});

const CHAPTERS = [
  'Vos documents',
  'Découpés en passages',
  'Une étoile par passage',
  'Une question devient une sonde',
  'Une réponse qui cite ses sources',
];

/** Exécute du PHP dans le conteneur web (code fixe, sans donnée extérieure). */
function php(code) {
  return execFileSync(
    'docker',
    ['compose', '-f', 'infra/dev/compose.yaml', 'exec', '-T', 'web', 'php', '-r', code],
    { encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'] },
  ).trim();
}

/** Configuration réelle : défauts de chunk_text() et variables RAG_* (mêmes valeurs par défaut que la page). */
function realConfig() {
  const [size, overlap] = php(
    'require "src/documents.php"; $p = (new ReflectionFunction("chunk_text"))->getParameters(); echo $p[1]->getDefaultValue(), " ", $p[2]->getDefaultValue();',
  )
    .split(' ')
    .map(Number);
  const topK = php('require "src/db.php"; echo env("RAG_TOP_K");');
  const maxDistance = php('require "src/db.php"; echo env("RAG_MAX_DISTANCE");');
  return {
    size,
    overlap,
    topK: Number(topK || '5'),
    maxDistance: Number(maxDistance || '0.5')
      .toFixed(2)
      .replace('.', ','),
  };
}

/** Chiffres seuls d'un nombre au format français (« 1 000 » avec espace fine donne 1000). */
const digits = (text) => Number((text ?? '').replace(/\D/g, ''));

test.describe('accueil des visiteurs', () => {
  test('récit en cinq chapitres, chiffres de la configuration, liens et accessibilité @responsive', async ({
    page,
  }) => {
    const errors = watchConsole(page);
    const config = realConfig();

    await page.goto('/');
    const main = page.locator('main');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Tekkos');

    // Cinq chapitres dans l'ordre, chacun avec son h2 et son illustration de repli décorative.
    await expect(main.getByRole('heading', { level: 2 })).toHaveText(CHAPTERS);
    const chapters = page.locator('section[data-chapter]');
    await expect(chapters).toHaveCount(5);
    for (const [index, title] of CHAPTERS.entries()) {
      const chapter = page.locator(`section[data-chapter="${index + 1}"]`);
      await expect(chapter.getByRole('heading', { level: 2 })).toHaveText(title);
      await expect(chapter.locator('svg[data-fallback]')).toHaveAttribute('aria-hidden', 'true');
    }

    // Chiffres affichés = configuration réelle.
    const shown = page.locator('[data-rag="chunk-size"]');
    expect(digits(await shown.textContent())).toBe(config.size);
    expect(digits(await page.locator('[data-rag="chunk-overlap"]').textContent())).toBe(config.overlap);
    expect(digits(await page.locator('[data-rag="top-k"]').textContent())).toBe(config.topK);
    await expect(page.locator('[data-rag="max-distance"]')).toHaveText(config.maxDistance);
    await expect(page.locator('section[data-chapter="2"]')).toContainText(/1\s?000 caractères au plus/u);
    await expect(page.locator('section[data-chapter="4"]')).toContainText(
      config.topK === 1 ? 'le passage le plus proche' : `les ${config.topK} passages les plus proches`,
    );
    // Les étoiles ne sont pas présentées comme placées par le sens (pas de carte sémantique).
    await expect(main).not.toContainText(/placées? (selon|par) le sens/i);

    await expect(page.locator('[data-sample-notice]')).toHaveText(
      "Les animations de cette page utilisent des documents d'exemple.",
    );

    // Liens d'inscription et de connexion, en tête de page et à la fin du récit.
    for (const zone of ['[data-home-hero]', '[data-home-cta]']) {
      await expect(page.locator(zone).getByRole('link', { name: 'Créer un compte' })).toHaveAttribute(
        'href',
        '/register.php',
      );
      await expect(page.locator(zone).getByRole('link', { name: 'Se connecter' })).toHaveAttribute(
        'href',
        '/login.php',
      );
    }

    const axe = await new AxeBuilder({ page }).analyze();
    expect(axe.violations.filter((v) => ['serious', 'critical'].includes(v.impact ?? ''))).toEqual([]);
    expect(await horizontalOverflow(page)).toBeLessThanOrEqual(0);

    // Le lien « Comment ça marche » mène au premier chapitre, puis l'appel final mène à l'inscription.
    await page.getByRole('link', { name: 'Comment ça marche, en cinq étapes' }).click();
    await expect(page.locator('#chapitre-1')).toBeInViewport();
    await page.locator('[data-home-cta]').getByRole('link', { name: 'Créer un compte' }).click();
    await expect(page).toHaveURL(/\/register\.php$/);

    expect(errors).toEqual([]);
  });

  test('aucun défilement horizontal à 360, 390, 820 et 1440 px', async ({ page }) => {
    const errors = watchConsole(page);
    for (const width of [360, 390, 820, 1440]) {
      await page.setViewportSize({ width, height: 900 });
      await page.goto('/');
      expect(await horizontalOverflow(page), `${width} px`).toBeLessThanOrEqual(0);
    }
    expect(errors).toEqual([]);
  });

  test('sans JavaScript, le récit est complet', async ({ browser }) => {
    const context = await browser.newContext({ javaScriptEnabled: false });
    const page = await context.newPage();
    await page.goto('/');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Tekkos');
    await expect(page.locator('main').getByRole('heading', { level: 2 })).toHaveText(CHAPTERS);
    await expect(page.locator('svg[data-fallback]')).toHaveCount(5);
    for (const svg of await page.locator('svg[data-fallback]').all()) {
      await expect(svg).toBeVisible();
    }
    await context.close();
  });
});

test('Alice connectée est renvoyée au tableau de bord', async ({ page }) => {
  const errors = watchConsole(page);
  await login(page, ALICE);
  await page.goto('/');
  await expect(page).toHaveURL(/\/dashboard\.php$/);
  expect(errors).toEqual([]);
});
