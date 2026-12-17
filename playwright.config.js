// Configuration Playwright des tests de bout en bout (tests/e2e/).
// Le site local tourne dans Docker (infra/dev/compose.yaml) sur http://localhost:8080.
// Les tests fonctionnels tournent en largeur bureau ; ceux marqués @responsive tournent aussi en mobile et tablette.
// Les tests marqués @ia appellent un fournisseur payant : exclus sauf si TEKKOS_E2E_IA=1.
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
  grepInvert: ia ? undefined : /@ia/,
  use: {
    baseURL: process.env.TEKKOS_BASE_URL ?? 'http://localhost:8080',
    locale: 'fr-FR',
    timezoneId: 'Europe/Paris',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: [
    { name: 'bureau', use: { viewport: { width: 1440, height: 900 } } },
    {
      name: 'tablette',
      grep: /@responsive/,
      use: { viewport: { width: 820, height: 1180 }, hasTouch: true },
    },
    {
      name: 'mobile',
      grep: /@responsive/,
      use: { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true },
    },
  ],
});
