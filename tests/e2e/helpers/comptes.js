/**
 * Aides des tests de comptes et de droits : comptes jetables, base locale, connexion, console.
 *
 * Les comptes jetables ont une adresse unique en @tekkos.test et un mot de passe tiré au hasard à chaque
 * lancement (jamais écrit dans le dépôt). Ils sont créés et supprimés dans le conteneur Docker local.
 */
import { execFileSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { expect } from '@playwright/test';

const COMPOSE = ['compose', '-f', 'infra/dev/compose.yaml', 'exec', '-T'];

/** Réponses 4xx attendues (mauvais mot de passe 422, page 403, lien expiré 410…) signalées par Chromium. */
const TOLERATED = [/Failed to load resource: the server responded with a status of 4\d\d/];

export const PASSWORD = process.env.TEKKOS_TEST_PASSWORD ?? '';
export const ALICE = {
  email: process.env.TEKKOS_ALICE_EMAIL ?? 'alice@tekkos.test',
  password: process.env.TEKKOS_ALICE_PASSWORD ?? PASSWORD,
};
export const BRUNO = {
  email: process.env.TEKKOS_BRUNO_EMAIL ?? 'bruno@tekkos.test',
  password: process.env.TEKKOS_BRUNO_PASSWORD ?? PASSWORD,
};
export const ADMIN = {
  email: process.env.TEKKOS_ADMIN_EMAIL ?? 'admin@tekkos.test',
  password: process.env.TEKKOS_ADMIN_PASSWORD ?? PASSWORD,
};

/** Adresse unique pour un compte jetable. */
export function uniqueEmail(prefix) {
  return `${prefix}-${Date.now()}-${randomBytes(3).toString('hex')}@tekkos.test`;
}

/** Mot de passe aléatoire valable (plus de 12 caractères). */
export function randomPassword() {
  return `e2e-${randomBytes(12).toString('hex')}`;
}

/** Exécute du PHP dans le conteneur web, avec les arguments dans $argv[1…] (jamais collés dans le code). */
function runPhp(code, args = []) {
  return execFileSync(
    'docker',
    [...COMPOSE, 'web', 'php', '-r', `require "src/db.php"; ${code}`, '--', ...args.map(String)],
    { encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'] },
  );
}

/** Crée un compte validé et actif avec bin/create-user.php. */
export function createAccount({ email, password, first = 'Test', last = 'E2E' }) {
  execFileSync(
    'docker',
    [
      ...COMPOSE,
      '-e',
      'TEKKOS_NEW_PASSWORD',
      'web',
      'php',
      'bin/create-user.php',
      `--email=${email}`,
      `--first=${first}`,
      `--last=${last}`,
      '--role=user',
    ],
    { env: { ...process.env, TEKKOS_NEW_PASSWORD: password }, stdio: ['ignore', 'ignore', 'inherit'] },
  );
}

/** Active ou désactive un compte (simule l'action de l'administration, pas encore construite). */
export function setActive(email, active) {
  runPhp(
    'db()->prepare("UPDATE users SET is_active = ? WHERE email = ?")->execute([(int) $argv[1], $argv[2]]);',
    [active ? 1 : 0, email],
  );
}

/** Fait expirer le lien de réinitialisation d'un compte (comme si l'heure de validité était passée). */
export function expireResetLink(email) {
  runPhp(
    'db()->prepare("UPDATE users SET reset_expires = NOW() - INTERVAL 1 MINUTE WHERE email = ?")->execute([$argv[1]]);',
    [email],
  );
}

/** Supprime des comptes jetables (seulement des adresses @tekkos.test). */
export function deleteAccounts(emails) {
  for (const email of emails) {
    if (!email.endsWith('@tekkos.test')) continue;
    runPhp('db()->prepare("DELETE FROM users WHERE email = ?")->execute([$argv[1]]);', [email]);
  }
}

/** Vrai si la colonne existe dans users (colonnes de R-B-08 et R-B-12, ajoutées par Anna). */
export function hasUserColumn(column) {
  const out = runPhp(
    '$s = db()->prepare("SELECT COUNT(*) FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND COLUMN_NAME = ?"); $s->execute(["users", $argv[1]]); echo $s->fetchColumn();',
    [column],
  );
  return out.trim() === '1';
}

/** Collecte les erreurs de console et de page (hors 4xx attendus). */
export function watchConsole(page) {
  const errors = [];
  page.on('console', (message) => {
    if (message.type() === 'error' && !TOLERATED.some((pattern) => pattern.test(message.text()))) {
      errors.push(message.text());
    }
  });
  page.on('pageerror', (error) => errors.push(error.message));
  return errors;
}

/** Envoie le formulaire de connexion (sans vérifier le résultat). */
export async function submitLogin(page, account) {
  await page.goto('/login.php');
  await page.getByLabel('Adresse e-mail').fill(account.email);
  await page.getByLabel('Mot de passe', { exact: true }).fill(account.password);
  await page.getByRole('button', { name: 'Se connecter' }).click();
}

/** Connexion réussie attendue. */
export async function login(page, account) {
  await submitLogin(page, account);
  await expect(page).toHaveURL(/\/dashboard\.php$/);
}

/** Ouvre le menu mobile s'il est replié (sous 768 px, avec JS). */
export async function openMenuIfNeeded(page) {
  const toggle = page.locator('[data-nav-toggle]');
  if ((await toggle.isVisible()) && (await toggle.getAttribute('aria-expanded')) !== 'true') {
    await toggle.click();
  }
}

/** Déconnexion par le bouton de l'en-tête. */
export async function logoutFromMenu(page) {
  await openMenuIfNeeded(page);
  await page.getByRole('button', { name: 'Déconnexion' }).click();
  await expect(page).toHaveURL(/\/login\.php$/);
}

/**
 * POST d'un formulaire avec un contexte de requêtes (sans navigateur) : lit d'abord le jeton CSRF
 * sur la page `formPath`, puis envoie les champs. Renvoie la réponse (redirections non suivies).
 */
export async function postForm(request, formPath, postPath, fields) {
  const html = await (await request.get(formPath)).text();
  const csrf = html.match(/name="_csrf" value="([a-f0-9]{64})"/)?.[1];
  if (!csrf) throw new Error(`jeton CSRF absent de ${formPath}`);
  return request.post(postPath, { form: { _csrf: csrf, ...fields }, maxRedirects: 0 });
}
