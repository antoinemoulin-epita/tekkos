<?php

declare(strict_types=1);

/**
 * Jetons API (P0-11).
 * Création par create_api_token() de B : le jeton en clair passe par la session le temps d'une redirection
 * (motif POST, redirection, GET), il est affiché une seule fois puis oublié. En base, B ne garde que son haché.
 * La création exige le mot de passe actuel (constat S4) : une session volée ou laissée ouverte ne suffit pas
 * à fabriquer un accès durable à l'API. Les échecs comptent comme des échecs de connexion.
 * Liste et révocation : list_api_tokens() et revoke_api_token() de B (demande R-B-06), « bientôt disponible »
 * tant qu'elles n'existent pas.
 * Page sensible : hors de l'historique htmx (hx-history="false") et jamais mise en cache.
 */

require_once __DIR__ . '/../src/web/bootstrap.php';
require_once __DIR__ . '/../src/web/mail.php';
require_once __DIR__ . '/../src/web/accounts.php';
require_once __DIR__ . '/../src/api_auth.php';

$user = require_login();
$userId = $user['id'];
header('Cache-Control: no-store, private');
$passwordError = null;

if (($_SERVER['REQUEST_METHOD'] ?? 'GET') === 'POST') {
    csrf_check();
    $action = post_string('action');

    if ($action === 'create') {
        $check = account_check_current_password($userId, post_string('current_password'));
        if ($check['status'] === 'ok') {
            $_SESSION['new_api_token'] = create_api_token($userId);
            audit($userId, 'api_token_create');
            redirect('/tokens.php');
        }
        if ($check['status'] === 'throttled') {
            http_response_code(429);
            header('Retry-After: ' . max(1, $check['wait']));
            $passwordError = 'Trop de tentatives. Réessayez dans ' . format_wait($check['wait']) . '.';
        } else {
            http_response_code(422);
            $passwordError = 'Mot de passe actuel incorrect.';
        }
    } elseif ($action === 'revoke') {
        if (!function_exists('revoke_api_token')) {
            flash('info', 'La révocation des jetons arrive bientôt.');
            redirect('/tokens.php');
        }
        // Jeton d'un autre utilisateur ou inexistant : 404, sans confirmer qu'il existe.
        $tokenId = parse_id($_POST['token_id'] ?? null);
        if ($tokenId === null || !revoke_api_token($userId, $tokenId)) {
            abort(404);
        }
        audit($userId, 'api_token_revoke', ['token_id' => $tokenId]);
        flash('success', 'Le jeton a été révoqué. Les programmes qui l\'utilisaient n\'ont plus accès.');
        redirect('/tokens.php');
    } else {
        abort(404);
    }
}

$newToken = $_SESSION['new_api_token'] ?? null;
unset($_SESSION['new_api_token']);

render('pages/tokens', [
    'title' => 'Jetons API',
    'page' => 'tokens',
    'viewer' => $user,
    'noHistory' => true,
    'newToken' => is_string($newToken) ? $newToken : null,
    'tokens' => function_exists('list_api_tokens') ? list_api_tokens($userId) : null,
    'canRevoke' => function_exists('revoke_api_token'),
    'passwordError' => $passwordError,
    'apiUrl' => app_url() . '/api.php/documents',
]);
