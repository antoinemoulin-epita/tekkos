/**
 * Persistance du monde 3D (P1-10, P1-11) : le canvas #world est hors de #page, htmx ne le remplace jamais.
 * Après trois navigations htmx et un retour arrière, c'est le même élément et son contexte WebGL est intact.
 * Le niveau est forcé par ?quality=haute : en navigateur sans GPU (rendu logiciel), la détection choisirait
 * le niveau « repli », sans monde.
 */
import { test, expect } from '@playwright/test';
import { ALICE, login, openMenuIfNeeded, watchConsole } from './helpers/comptes.js';

test('le canvas du monde survit aux navigations htmx et au retour arrière', async ({ page }) => {
  test.skip(ALICE.password === '', 'mot de passe de test absent');
  test.setTimeout(60_000);
  const errors = watchConsole(page);

  await login(page, ALICE);
  await page.goto('/dashboard.php?quality=haute');
  await expect(page.locator('html')).toHaveAttribute('data-world', 'ready', { timeout: 20_000 });
  await page.evaluate(() => {
    window.__canvasRef = document.getElementById('world');
  });

  for (const name of ['Documents', 'Assistant', 'Tableau de bord']) {
    await openMenuIfNeeded(page);
    await page.getByRole('link', { name, exact: true }).first().click();
    await expect(page.locator('#page')).toHaveAttribute('data-page', /documents|chat|dashboard/);
  }
  await page.goBack();
  await expect(page.locator('#page')).toHaveAttribute('data-page', 'chat');

  const state = await page.evaluate(() => {
    const canvas = document.getElementById('world');
    return {
      same: window.__canvasRef === canvas,
      count: document.querySelectorAll('canvas#world').length,
      lost: canvas.getContext('webgl2')?.isContextLost() ?? null,
    };
  });
  expect(state).toEqual({ same: true, count: 1, lost: false });
  expect(errors).toEqual([]);
});

test('au niveau repli, aucun monde et le site reste utilisable', async ({ page }) => {
  test.skip(ALICE.password === '', 'mot de passe de test absent');
  await login(page, ALICE);
  await page.goto('/dashboard.php?quality=repli');
  await expect(page.getByRole('heading', { level: 1 })).toContainText('Alice');
  await expect(page.locator('html')).not.toHaveAttribute('data-world', 'ready');
  await openMenuIfNeeded(page);
  await page.getByRole('link', { name: 'Documents', exact: true }).first().click();
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
});
