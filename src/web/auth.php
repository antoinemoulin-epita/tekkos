<?php

declare(strict_types=1);

/**
 * Comptes : utilisateur courant, gardes d'accès, connexion et déconnexion (P0-04).
 */

require_once __DIR__ . '/users.php';
require_once __DIR__ . '/throttle.php';
require_once __DIR__ . '/validation.php';
require_once __DIR__ . '/session.php';

/**
 * Haché d'un mot de passe aléatoire jamais utilisé. Quand l'adresse n'existe pas, on vérifie quand même
 * le mot de passe contre lui : la réponse prend le même temps et ne révèle pas si le compte existe.
 */
const LOGIN_DUMMY_HASH = '$2y$12$zx9NQ0BzRkKgNHeivbta4.6mMhTgGQ.eU5AZ9Qq5/daTiPlKFgw8W';

/** Au-delà, la tentative est refusée sans calcul (évite de faire hacher des mégaoctets). */
const LOGIN_PASSWORD_MAX_BYTES = 1024;

/**
 * Utilisateur connecté (relu en base à chaque requête), ou null.
 * Un compte supprimé, désactivé ou dont le mot de passe a changé ailleurs (changement, réinitialisation)
 * entre deux requêtes perd sa session ici.
 */
function current_user(): ?array
{
    static $cache = [];
    $id = $_SESSION['user_id'] ?? null;
    if (!is_int($id)) {
        return null;
    }
    if (!array_key_exists($id, $cache)) {
        $row = find_user_by_id($id);
        $cache[$id] = ($row !== null && session_still_valid_for($row)) ? public_user($row) : null;
    }
    if ($cache[$id] === null) {
        session_reset_all();
        flash('info', 'Votre session a été fermée. Reconnectez-vous.');
    }

    return $cache[$id];
}

/**
 * Vrai si la session peut rester ouverte pour ce compte : actif, validé, et mot de passe inchangé
 * depuis la connexion. Deux contrôles :
 * - empreinte du haché du mot de passe (toujours) : une session ouverte avant un changement ou une
 *   réinitialisation du mot de passe est fermée, même sans colonne dédiée ;
 * - password_changed_at (si la colonne existe, demande R-B-12).
 * Une session sans empreinte (ouverte avant cette règle) est fermée : l'utilisateur se reconnecte une fois.
 */
function session_still_valid_for(array $row): bool
{
    if (!(bool) $row['is_active'] || !(bool) $row['is_verified']) {
        return false;
    }
    $fingerprint = $_SESSION['pwd_fp'] ?? null;
    if (!is_string($fingerprint) || !hash_equals(user_password_fingerprint($row), $fingerprint)) {
        return false;
    }
    if (!array_key_exists('password_changed_at', $row)) {
        return true;
    }
    $stamp = $_SESSION['pwd_stamp'] ?? '';

    return is_string($stamp) && hash_equals(user_password_stamp($row), $stamp);
}

/** Comme current_user(), mais renvoie null au lieu de lever une exception (base hors service). */
function current_user_safe(): ?array
{
    try {
        return current_user();
    } catch (Throwable $error) {
        error_log('[tekkos] current_user : ' . $error->getMessage());

        return null;
    }
}

/** Exige une session ; sinon redirige vers la connexion et revient ensuite sur la page demandée. */
function require_login(): array
{
    $user = current_user();
    if ($user !== null) {
        return $user;
    }
    if (($_SERVER['REQUEST_METHOD'] ?? 'GET') === 'GET') {
        $target = (string) ($_SERVER['REQUEST_URI'] ?? '/');
        if (is_safe_local_path($target)) {
            $_SESSION['after_login'] = $target;
        }
    }
    redirect('/login.php');
}

/** Exige un administrateur : visiteur, redirection vers la connexion ; utilisateur simple, 403. */
function require_admin(): array
{
    $user = require_login();
    if (($user['role'] ?? '') !== 'admin') {
        abort(403);
    }

    return $user;
}

function is_admin(?array $user): bool
{
    return $user !== null && ($user['role'] ?? '') === 'admin';
}

/**
 * Vérifie une tentative de connexion, sans ouvrir la session.
 *
 * Statuts : ok, invalid (e-mail ou mot de passe faux), throttled (trop d'échecs, voir wait),
 * inactive (compte désactivé), unverified (adresse pas encore validée).
 * inactive et unverified ne sont renvoyés qu'avec le bon mot de passe : ils ne révèlent rien à un inconnu.
 *
 * @return array{status: string, user: ?array, wait: int}
 */
function login_attempt(string $emailRaw, string $password): array
{
    $result = ['status' => 'invalid', 'user' => null, 'wait' => 0];
    $email = normalize_email($emailRaw);
    if ($email === null || $password === '' || strlen($password) > LOGIN_PASSWORD_MAX_BYTES) {
        return $result;
    }

    $user = find_user_by_email($email);
    $wait = throttle_wait($email, $user);
    if ($wait > 0) {
        audit($user !== null ? (int) $user['id'] : null, 'login_failed', ['reason' => 'throttled']);

        return ['status' => 'throttled', 'user' => null, 'wait' => $wait];
    }

    $passwordOk = password_verify($password, $user['password_hash'] ?? LOGIN_DUMMY_HASH);
    if ($user === null || !$passwordOk) {
        $wait = throttle_fail($email, $user);
        audit($user !== null ? (int) $user['id'] : null, 'login_failed', ['reason' => 'credentials']);

        return ['status' => $wait > 0 ? 'throttled' : 'invalid', 'user' => null, 'wait' => $wait];
    }

    throttle_clear($email, $user);
    $userId = (int) $user['id'];
    if (!(bool) $user['is_active']) {
        audit($userId, 'login_failed', ['reason' => 'inactive']);

        return ['status' => 'inactive', 'user' => null, 'wait' => 0];
    }
    if (!(bool) $user['is_verified']) {
        audit($userId, 'login_failed', ['reason' => 'unverified']);

        return ['status' => 'unverified', 'user' => null, 'wait' => 0];
    }

    if (password_needs_rehash((string) $user['password_hash'], PASSWORD_DEFAULT)) {
        update_password_hash($userId, password_hash($password, PASSWORD_DEFAULT));
    }

    return ['status' => 'ok', 'user' => public_user($user), 'wait' => 0];
}

/**
 * Ouvre la session d'un utilisateur vérifié par login_attempt().
 * Nouvel identifiant de session (contre la fixation de session) ; le jeton CSRF est conservé.
 */
function login(array $user): void
{
    session_regenerate_id(true);
    $_SESSION['user_id'] = (int) $user['id'];
    $_SESSION['login_at'] = time();
    session_remember_password((int) $user['id']);
    touch_last_login((int) $user['id']);
}

/**
 * Garde en session les marques du mot de passe actuel (empreinte du haché, password_changed_at).
 * Appelée à la connexion et juste après un changement de mot de passe dans le profil : la session courante
 * reste ouverte, les autres sessions du compte sont fermées à leur prochaine requête (current_user).
 * Le haché est relu en base : $user (public_user) ne le contient pas, et il a pu être recalculé (rehash).
 */
function session_remember_password(int $userId): void
{
    $row = find_user_by_id($userId);
    $_SESSION['pwd_stamp'] = $row !== null ? user_password_stamp($row) : '';
    $_SESSION['pwd_fp'] = $row !== null ? user_password_fingerprint($row) : '';
}

/** Ferme la session : données effacées, nouvel identifiant, nouveau jeton CSRF à la prochaine page. */
function logout(): void
{
    session_reset_all();
}

/** Page où revenir après la connexion (mémorisée par require_login), effacée après lecture. */
function pull_after_login(): string
{
    $target = $_SESSION['after_login'] ?? null;
    unset($_SESSION['after_login']);

    return is_string($target) && is_safe_local_path($target) ? $target : '/dashboard.php';
}
