<?php

declare(strict_types=1);

/**
 * Jetons API (P0-11).
 * Création par create_api_token() de B : le jeton en clair passe par la session le temps d'une redirection
 * (motif POST, redirection, GET), il est affiché une seule fois puis oublié. En base, B ne garde que son haché.
 * Liste et révocation : list_api_tokens() et revoke_api_token() de B (demande R-B-06), « bientôt disponible »
 * tant qu'elles n'existent pas.
 * Page sensible : hors de l'historique htmx (hx-history="false") et jamais mise en cache.
 */

require_once __DIR__ . '/../src/web/bootstrap.php';
require_once __DIR__ . '/../src/web/mail.php';
require_once __DIR__ . '/../src/api_auth.php';

$user = require_login();
$userId = $user['id'];
header('Cache-Control: no-store, private');

if (($_SERVER['REQUEST_METHOD'] ?? 'GET') === 'POST') {
    csrf_check();
    $action = post_string('action');

    if ($action === 'create') {
        $_SESSION['new_api_token'] = create_api_token($userId);
        audit($userId, 'api_token_create');
        redirect('/tokens.php');
    }

    if ($action === 'revoke') {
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
    }

    abort(404);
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
    'apiUrl' => app_url() . '/api.php/documents',
]);
