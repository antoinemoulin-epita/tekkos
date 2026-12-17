// Préparation des tests de bout en bout : vide les compteurs du limiteur de débit, puis crée ou met à jour
// les comptes de test locaux (Alice, Bruno, admin) dans le conteneur Docker, avec bin/create-user.php.
// Le mot de passe vient de TEKKOS_TEST_PASSWORD, sinon il est tiré au hasard à chaque lancement :
// aucun mot de passe n'est jamais écrit dans le dépôt.
import { execFileSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';

export const ACCOUNTS = [
  { key: 'ALICE', email: 'alice@tekkos.test', first: 'Alice', last: 'Martin', role: 'user' },
  { key: 'BRUNO', email: 'bruno@tekkos.test', first: 'Bruno', last: 'Durand', role: 'user' },
  { key: 'ADMIN', email: 'admin@tekkos.test', first: 'Ada', last: 'Admin', role: 'admin' },
];

export default async function globalSetup() {
  if (process.env.TEKKOS_SKIP_ACCOUNTS === '1') return;

  // Le limiteur de débit (storage/ratelimit/) compte les échecs et les e-mails des lancements précédents :
  // on repart de compteurs vides pour que la suite ne dépende pas de l'heure du dernier lancement.
  execFileSync(
    'docker',
    [
      'compose',
      '-f',
      'infra/dev/compose.yaml',
      'exec',
      '-T',
      'web',
      'sh',
      '-c',
      'rm -rf storage/ratelimit/*',
    ],
    { stdio: ['ignore', 'ignore', 'inherit'] },
  );

  const password = process.env.TEKKOS_TEST_PASSWORD ?? `t-${randomBytes(12).toString('hex')}`;
  for (const account of ACCOUNTS) {
    execFileSync(
      'docker',
      [
        'compose',
        '-f',
        'infra/dev/compose.yaml',
        'exec',
        '-T',
        '-e',
        'TEKKOS_NEW_PASSWORD',
        'web',
        'php',
        'bin/create-user.php',
        `--email=${account.email}`,
        `--first=${account.first}`,
        `--last=${account.last}`,
        `--role=${account.role}`,
      ],
      { env: { ...process.env, TEKKOS_NEW_PASSWORD: password }, stdio: ['ignore', 'ignore', 'inherit'] },
    );
    process.env[`TEKKOS_${account.key}_EMAIL`] = account.email;
    process.env[`TEKKOS_${account.key}_PASSWORD`] = password;
  }
}
