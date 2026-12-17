<?php

declare(strict_types=1);

/**
 * Limitation des tentatives de connexion : après 5 échecs, attente croissante (30 s, 1 min, 2 min…, 15 min au plus).
 *
 * Deux compteurs, on retient l'attente la plus longue :
 * - en session, par adresse e-mail normalisée (toujours actif, mais contournable en jetant le cookie) ;
 * - en base (users.failed_logins et users.locked_until), seulement si les colonnes de R-B-08 existent
 *   et que le compte existe. Celui-ci résiste à la suppression du cookie.
 * La limitation par adresse IP reste à faire (hors contrat, voir la demande à Anna).
 */

require_once __DIR__ . '/users.php';

const LOGIN_FREE_FAILS = 5;
const LOGIN_BASE_WAIT = 30;
const LOGIN_MAX_WAIT = 900;
const LOGIN_THROTTLE_KEYS = 20;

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

/** Secondes à attendre avant une nouvelle tentative pour cette adresse (0 : tentative permise). */
function throttle_wait(string $email, ?array $user, ?int $now = null): int
{
    $now ??= time();
    $entry = $_SESSION['login_throttle'][throttle_key($email)] ?? null;
    $wait = is_array($entry) ? max(0, (int) ($entry['until'] ?? 0) - $now) : 0;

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
    if (throttle_uses_db($user) && ((int) $user['failed_logins'] > 0 || !empty($user['locked_until']))) {
        $stmt = db()->prepare('UPDATE users SET failed_logins = 0, locked_until = NULL WHERE id = ?');
        $stmt->execute([(int) $user['id']]);
    }
}
