<?php

declare(strict_types=1);

/**
 * Session PHP de Tekkos.
 *
 * Cookie « tekkos » : HttpOnly, SameSite=Lax, Secure dès que la requête est en HTTPS ou en production.
 * use_strict_mode refuse un identifiant de session inventé par le navigateur (fixation de session).
 * Expiration après SESSION_LIFETIME secondes d'inactivité (2 h par défaut).
 */

require_once __DIR__ . '/config.php';

/** Vrai si la requête courante est arrivée en HTTPS. */
function is_https(): bool
{
    $https = strtolower((string) ($_SERVER['HTTPS'] ?? ''));

    return ($https !== '' && $https !== 'off') || (string) ($_SERVER['SERVER_PORT'] ?? '') === '443';
}

/** Durée d'inactivité maximale, en secondes. */
function session_lifetime(): int
{
    return max(300, config_int('SESSION_LIFETIME', 7200));
}

/** Démarre la session avec des paramètres sûrs et applique l'expiration d'inactivité. */
function session_boot(): void
{
    if (session_status() === PHP_SESSION_ACTIVE) {
        return;
    }

    ini_set('session.use_strict_mode', '1');
    ini_set('session.use_only_cookies', '1');
    ini_set('session.use_trans_sid', '0');
    ini_set('session.gc_maxlifetime', (string) session_lifetime());
    session_name('tekkos');
    session_set_cookie_params([
        'lifetime' => 0,
        'path' => '/',
        'secure' => is_https() || app_is_production(),
        'httponly' => true,
        'samesite' => 'Lax',
    ]);
    session_start();

    $now = time();
    $lastSeen = $_SESSION['last_seen'] ?? null;
    if (is_int($lastSeen) && $now - $lastSeen > session_lifetime()) {
        // Session inactive trop longtemps : on repart d'une session vide, avec un message.
        session_reset_all();
        $_SESSION['flash'][] = ['type' => 'info', 'message' => 'Votre session a expiré. Reconnectez-vous.'];
    }
    $_SESSION['last_seen'] = $now;
}

/** Vide la session et change son identifiant (déconnexion, expiration). */
function session_reset_all(): void
{
    $_SESSION = [];
    if (session_status() === PHP_SESSION_ACTIVE) {
        session_regenerate_id(true);
    }
}
