<?php

declare(strict_types=1);

/**
 * Réinitialisation du mot de passe (P0-09).
 * GET ?token=… : vérifie le lien (sans le consommer) et affiche le formulaire.
 * POST : CSRF, nouveau mot de passe et confirmation, account_reset_password() (usage unique, expiration 1 h),
 * session vidée et régénérée, journal, retour à la connexion.
 */

require_once __DIR__ . '/../src/web/bootstrap.php';
require_once __DIR__ . '/../src/web/accounts.php';

$view = ['title' => 'Nouveau mot de passe', 'page' => 'reset', 'noHistory' => true, 'valid' => false, 'token' => '', 'errors' => []];

if (($_SERVER['REQUEST_METHOD'] ?? 'GET') === 'POST') {
    csrf_check();

    $token = post_string('token');
    $password = post_string('password');
    $errors = array_filter([
        'password' => password_problem($password),
        'password_confirm' => $password !== post_string('password_confirm') ? 'Les deux mots de passe sont différents.' : null,
    ]);

    if (account_find_by_reset_token($token) === null) {
        http_response_code(410);
    } elseif ($errors !== []) {
        http_response_code(422);
        $view['valid'] = true;
        $view['token'] = $token;
        $view['errors'] = $errors;
    } else {
        $userId = account_reset_password($token, $password);
        if ($userId === null) {
            http_response_code(410);
        } else {
            // Session vidée et régénérée : quelle que soit la personne connectée sur ce navigateur, elle se reconnecte.
            session_reset_all();
            audit($userId, 'password_reset');
            flash('success', 'Votre mot de passe a été modifié. Connectez-vous avec le nouveau.');
            redirect('/login.php');
        }
    }
} else {
    $token = $_GET['token'] ?? null;
    if (account_find_by_reset_token($token) !== null) {
        $view['valid'] = true;
        $view['token'] = (string) $token;
    } else {
        http_response_code(410);
    }
}

render('pages/reset', $view);
