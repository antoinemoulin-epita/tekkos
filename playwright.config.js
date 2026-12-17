// Configuration Playwright des tests de bout en bout (tests/e2e/).
// Le site local tourne dans Docker (infra/dev/compose.yaml) sur http://localhost:8080.
// Les tests fonctionnels tournent en largeur bureau ; ceux marqués @responsive tournent aussi en mobile et tablette.
// Les tests marqués @ia appellent un fournisseur payant : exclus sauf si TEKKOS_E2E_IA=1.
// Les tests de tests/e2e/lab/ (captures fx-lab des séquences, monde 3D sur le vrai site) demandent un GPU :
// ils tournent seulement dans le projet « gpu » (Chromium avec accélération matérielle, ANGLE sur Metal).
import { defineConfig } from '@playwright/test';

const ia = process.env.TEKKOS_E2E_IA === '1';

export default defineConfig({
  testDir: 'tests/e2e',
  globalSetup: './tests/e2e/global-setup.js',
  fullyParallel: false,
  workers: 1,
  retries: 0,
  timeout: 30_000,
  reporter: [['list'], ['html', { open: 'never' }]],
  // Captures de référence du fx-lab : produites sur la machine d'Antoine (GPU réel) et non versionnées
  // (une vingtaine d'images de 1440 × 900). Absentes au premier lancement : elles sont écrites, pas comparées.
  updateSnapshots: 'missing',
  grepInvert: ia ? undefined : /@ia/,
  use: {
    baseURL: process.env.TEKKOS_BASE_URL ?? 'http://localhost:8080',
    locale: 'fr-FR',
    timezoneId: 'Europe/Paris',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: [
    { name: 'bureau', testIgnore: 'lab/**', use: { viewport: { width: 1440, height: 900 } } },
    {
      name: 'tablette',
      testIgnore: 'lab/**',
      grep: /@responsive/,
      use: { viewport: { width: 820, height: 1180 }, hasTouch: true },
    },
    {
      name: 'mobile',
      testIgnore: 'lab/**',
      grep: /@responsive/,
      use: { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true },
    },
    {
      name: 'gpu',
      testMatch: 'lab/**/*.spec.js',
      use: {
        viewport: { width: 1440, height: 900 },
        deviceScaleFactor: 1,
        launchOptions: { args: ['--enable-gpu', '--use-angle=metal', '--ignore-gpu-blocklist'] },
      },
    },
  ],
});
