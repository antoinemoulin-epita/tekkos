<?php

declare(strict_types=1);

/**
 * Limitation des tentatives de connexion : après 5 échecs, attente croissante (30 s, 1 min, 2 min…, 15 min au plus).
 *
 * Plusieurs compteurs, on retient l'attente la plus longue :
 * - en session, par adresse e-mail normalisée (toujours actif, mais contournable en jetant le cookie) ;
 * - dans le limiteur de fichiers (rate_limit.php), qui résiste au changement de cookie :
 *   5 échecs en 15 min par adresse e-mail normalisée (adresse inconnue comprise, pour ne rien révéler)
 *   et 20 échecs en 15 min par adresse IP ;
 * - en base (users.failed_logins et users.locked_until), seulement si les colonnes de R-B-08 existent
 *   et que le compte existe.
 * Les mêmes fonctions servent à la vérification du mot de passe actuel (profil, jetons API, validation).
 */

require_once __DIR__ . '/users.php';
require_once __DIR__ . '/rate_limit.php';

const LOGIN_FREE_FAILS = 5;
const LOGIN_BASE_WAIT = 30;
const LOGIN_MAX_WAIT = 900;
const LOGIN_THROTTLE_KEYS = 20;
const LOGIN_EMAIL_MAX_FAILS = 5;
const LOGIN_IP_MAX_FAILS = 20;
const LOGIN_FAIL_WINDOW = 900;

/** Attente imposée après $fails échecs consécutifs (fonction pure, testée). */
function login_lock_seconds(int $fails): int
{
    if ($fails < LOGIN_FREE_FAILS) {
        return 0;
    }
    $exponent = min($fails - LOGIN_FREE_FAILS, 10);

    return min(LOGIN_BASE_WAIT * (2 ** $exponent), LOGIN_MAX_WAIT);
}

function throttle_key(string $email): string
{
    return hash('sha256', $email);
}

function throttle_uses_db(?array $user): bool
{
    return $user !== null && array_key_exists('failed_logins', $user) && array_key_exists('locked_until', $user);
}

/** Attente imposée par le limiteur de fichiers (adresse e-mail et IP), indépendante du cookie. */
function throttle_shared_wait(string $email, int $now): int
{
    return max(
        rate_limit_wait('login_email', $email, LOGIN_EMAIL_MAX_FAILS, LOGIN_FAIL_WINDOW, $now),
        rate_limit_wait('login_ip', client_ip(), LOGIN_IP_MAX_FAILS, LOGIN_FAIL_WINDOW, $now),
    );
}

/** Secondes à attendre avant une nouvelle tentative pour cette adresse (0 : tentative permise). */
function throttle_wait(string $email, ?array $user, ?int $now = null): int
{
    $now ??= time();
    $entry = $_SESSION['login_throttle'][throttle_key($email)] ?? null;
    $wait = is_array($entry) ? max(0, (int) ($entry['until'] ?? 0) - $now) : 0;
    $wait = max($wait, throttle_shared_wait($email, $now));

    if (throttle_uses_db($user) && !empty($user['locked_until'])) {
        $until = strtotime((string) $user['locked_until']);
        if ($until !== false) {
            $wait = max($wait, $until - $now);
        }
    }

    return $wait;
}

/** Enregistre un échec et renvoie l'attente qui en résulte. */
function throttle_fail(string $email, ?array $user, ?int $now = null): int
{
    $now ??= time();
    $key = throttle_key($email);
    $sessionFails = (int) ($_SESSION['login_throttle'][$key]['fails'] ?? 0) + 1;
    $wait = login_lock_seconds($sessionFails);
    $_SESSION['login_throttle'][$key] = ['fails' => $sessionFails, 'until' => $wait > 0 ? $now + $wait : 0];
    rate_limit_hit('login_email', $email, LOGIN_EMAIL_MAX_FAILS, LOGIN_FAIL_WINDOW, $now);
    rate_limit_hit('login_ip', client_ip(), LOGIN_IP_MAX_FAILS, LOGIN_FAIL_WINDOW, $now);
    $wait = max($wait, throttle_shared_wait($email, $now));

    // Le compteur de session ne grossit pas sans fin si quelqu'un essaie beaucoup d'adresses.
    if (count($_SESSION['login_throttle']) > LOGIN_THROTTLE_KEYS) {
        $_SESSION['login_throttle'] = array_slice($_SESSION['login_throttle'], -LOGIN_THROTTLE_KEYS, null, true);
    }

    if (throttle_uses_db($user)) {
        $dbFails = (int) $user['failed_logins'] + 1;
        $dbWait = login_lock_seconds($dbFails);
        $stmt = db()->prepare('UPDATE users SET failed_logins = ?, locked_until = ? WHERE id = ?');
        $stmt->execute([$dbFails, $dbWait > 0 ? date('Y-m-d H:i:s', $now + $dbWait) : null, (int) $user['id']]);
        $wait = max($wait, $dbWait);
    }

    return $wait;
}

/** Remet les compteurs à zéro après une connexion réussie. */
function throttle_clear(string $email, ?array $user): void
{
    unset($_SESSION['login_throttle'][throttle_key($email)]);
    // Seul le compteur de l'adresse repart à zéro : celui de l'IP continue de compter les autres essais.
    rate_limit_clear('login_email', $email);
    if (throttle_uses_db($user) && ((int) $user['failed_logins'] > 0 || !empty($user['locked_until']))) {
        $stmt = db()->prepare('UPDATE users SET failed_logins = 0, locked_until = NULL WHERE id = ?');
        $stmt->execute([(int) $user['id']]);
    }
}
