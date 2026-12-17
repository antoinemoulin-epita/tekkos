<?php

declare(strict_types=1);

/**
 * Crée ou met à jour un compte Tekkos (ligne de commande uniquement).
 *
 * Usage :
 *   php bin/create-user.php --email=alice@tekkos.test --first=Alice --last=Martin [--role=user|admin]
 *
 * Le mot de passe est demandé deux fois, sans écho. Pour l'automatisation (tests locaux), il peut venir
 * de la variable d'environnement TEKKOS_NEW_PASSWORD, qui n'est jamais écrite dans le dépôt.
 * Le compte est créé validé et actif. Si l'adresse existe déjà : mot de passe, rôle (et nom s'il est donné)
 * sont mis à jour, le compte est revalidé et réactivé.
 * Pas de journal (log_action) : la table logs exige une adresse IP, absente en ligne de commande.
 */

if (PHP_SAPI !== 'cli') {
    http_response_code(404);
    exit;
}

require_once __DIR__ . '/../src/db.php';
require_once __DIR__ . '/../src/web/validation.php';

function cli_fail(string $message, int $code = 1): never
{
    fwrite(STDERR, $message . PHP_EOL);
    exit($code);
}

/**
 * Active ou coupe l'écho du terminal.
 * Seul appel au shell du code A, avec une commande fixe, uniquement en ligne de commande :
 * PHP n'a pas d'autre moyen de masquer la saisie d'un mot de passe.
 */
function tty_echo(bool $on): void
{
    if (stream_isatty(STDIN)) {
        shell_exec($on ? 'stty echo' : 'stty -echo');
    }
}

function prompt_secret(string $label): string
{
    fwrite(STDOUT, $label);
    tty_echo(false);
    try {
        $line = fgets(STDIN);
    } finally {
        tty_echo(true);
        fwrite(STDOUT, PHP_EOL);
    }

    return $line === false ? '' : rtrim($line, "\r\n");
}

$options = getopt('', ['email:', 'first:', 'last:', 'role:', 'help']);
if ($options === false || isset($options['help']) || !isset($options['email'])) {
    fwrite(STDOUT, "Usage : php bin/create-user.php --email=ADRESSE [--first=PRÉNOM] [--last=NOM] [--role=user|admin]\n");
    fwrite(STDOUT, "Mot de passe : saisi sans écho, ou lu dans la variable TEKKOS_NEW_PASSWORD.\n");
    exit(isset($options['help']) ? 0 : 2);
}

$email = normalize_email((string) $options['email']);
if ($email === null) {
    cli_fail('Adresse e-mail invalide.', 2);
}

$role = (string) ($options['role'] ?? 'user');
if (!in_array($role, ['user', 'admin'], true)) {
    cli_fail('Rôle invalide : user ou admin.', 2);
}

$names = [];
foreach (['first' => 'Prénom', 'last' => 'Nom'] as $key => $label) {
    if (!isset($options[$key])) {
        $names[$key] = null;
        continue;
    }
    $check = validate_text((string) $options[$key], NAME_MAX, false);
    if ($check['error'] !== null) {
        cli_fail($label . ' : ' . $check['error'], 2);
    }
    $names[$key] = $check['value'] === '' ? null : $check['value'];
}

$password = getenv('TEKKOS_NEW_PASSWORD');
if (!is_string($password) || $password === '') {
    $password = prompt_secret('Mot de passe : ');
    if (prompt_secret('Confirmez le mot de passe : ') !== $password) {
        cli_fail('Les deux mots de passe sont différents.', 2);
    }
}
$problem = password_problem($password);
if ($problem !== null) {
    cli_fail($problem, 2);
}
$hash = password_hash($password, PASSWORD_DEFAULT);

try {
    $pdo = db();
    $stmt = $pdo->prepare('SELECT id FROM users WHERE email = ? LIMIT 1');
    $stmt->execute([$email]);
    $existingId = $stmt->fetchColumn();

    if ($existingId !== false) {
        $stmt = $pdo->prepare(
            'UPDATE users SET password_hash = ?, role = ?, first_name = COALESCE(?, first_name),
                last_name = COALESCE(?, last_name), is_verified = 1, is_active = 1, verify_token = NULL
             WHERE id = ?'
        );
        $stmt->execute([$hash, $role, $names['first'], $names['last'], (int) $existingId]);
        fwrite(STDOUT, sprintf("Compte mis à jour : %s (id %d, rôle %s).\n", $email, (int) $existingId, $role));
    } else {
        $stmt = $pdo->prepare(
            'INSERT INTO users (email, password_hash, first_name, last_name, role, is_verified, is_active)
             VALUES (?, ?, ?, ?, ?, 1, 1)'
        );
        $stmt->execute([$email, $hash, $names['first'], $names['last'], $role]);
        fwrite(STDOUT, sprintf("Compte créé : %s (id %d, rôle %s).\n", $email, (int) $pdo->lastInsertId(), $role));
    }
} catch (PDOException $error) {
    cli_fail('Base de données inaccessible ou requête refusée : ' . $error->getMessage());
}
