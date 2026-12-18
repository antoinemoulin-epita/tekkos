/**
 * Mise en page « scène » (contrat data-stage sur #page, templates/layout.php) :
 * - side : à partir de 1100 px, le contenu tient dans une colonne à gauche et [data-stage-area] couvre la zone
 *   libre de droite (la caméra y centre la scène) ; en dessous, la zone est masquée et la colonne prend la largeur ;
 * - center : ni colonne ni zone (fx-lab, carte, administration) ;
 * - none : la page a sa propre mise en page (accueil des visiteurs, pages d'erreur).
 */
import { test, expect } from '@playwright/test';

import { ADMIN, ALICE, PASSWORD, horizontalOverflow, login, watchConsole } from './helpers/comptes.js';

/** Rectangle [gauche, largeur] arrondi d'un élément, ou null s'il n'existe pas. */
function rectOf(page, selector) {
  return page.evaluate(
    `(() => { const el = document.querySelector(${JSON.stringify(selector)}); if (!el) return null;
      const r = el.getBoundingClientRect(); return { left: Math.round(r.left), width: Math.round(r.width) }; })()`,
  );
}

test('les pages des visiteurs annoncent leur mise en page scène @responsive', async ({ page }) => {
  const errors = watchConsole(page);
  for (const [url, stage] of [
    ['/', 'none'],
    ['/login.php', 'side'],
    ['/register.php', 'side'],
    ['/page-absente.php', 'none'],
  ]) {
    await page.goto(url);
    await expect(page.locator('#page')).toHaveAttribute('data-stage', stage);
    expect(await horizontalOverflow(page), url).toBeLessThanOrEqual(0);
  }
  expect(errors).toEqual([]);
});

test('une page side met le contenu à gauche et laisse la droite à la scène sur grand écran', async ({
  page,
}) => {
  test.skip(PASSWORD === '' && ALICE.password === '', 'TEKKOS_TEST_PASSWORD absent');
  const errors = watchConsole(page);
  await login(page, ALICE);

  for (const width of [1100, 1440, 1920]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto('/documents.php');
    await expect(page.locator('#page')).toHaveAttribute('data-stage', 'side');
    const column = await rectOf(page, '[data-stage-column]');
    const area = await rectOf(page, '[data-stage-area]');
    const header = await rectOf(page, 'header > div');
    expect(column.width, `colonne à ${width} px`).toBe(608);
    expect(column.left, `colonne alignée sur l'en-tête à ${width} px`).toBe(header.left + 24);
    expect(area.left, `zone de la scène à droite de la colonne à ${width} px`).toBeGreaterThan(
      column.left + column.width,
    );
    expect(area.left + area.width, `zone jusqu'au bord droit à ${width} px`).toBe(width);
    expect(await horizontalOverflow(page)).toBeLessThanOrEqual(0);
  }

  // Sous 1100 px : pas de colonne étroite, zone masquée.
  await page.setViewportSize({ width: 1024, height: 900 });
  await page.goto('/documents.php');
  expect((await rectOf(page, '[data-stage-column]')).width).toBeGreaterThan(608);
  await expect(page.locator('[data-stage-area]')).toBeHidden();

  // La carte et le fx-lab gardent la scène au centre : ni colonne étroite, ni zone.
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/galaxy.php');
  await expect(page.locator('#page')).toHaveAttribute('data-stage', 'center');
  await expect(page.locator('[data-stage-area]')).toHaveCount(0);
  expect(errors).toEqual([]);
});

test("l'administration est en pleine largeur (tableaux lisibles)", async ({ page }) => {
  test.skip(PASSWORD === '' && ADMIN.password === '', 'TEKKOS_TEST_PASSWORD absent');
  await login(page, ADMIN);
  await page.goto('/admin/users.php');
  await expect(page.locator('#page')).toHaveAttribute('data-stage', 'center');
  expect((await rectOf(page, '[data-stage-column]')).width).toBeGreaterThan(900);
  expect(await horizontalOverflow(page)).toBeLessThanOrEqual(0);
});
