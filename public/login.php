<?php

declare(strict_types=1);

/**
 * Connexion (P0-04).
 * GET : formulaire. POST : CSRF, vérification par login_attempt(), journal, ouverture de session, redirection.
 * Message unique « E-mail ou mot de passe incorrect » : on ne dit jamais lequel des deux est faux.
 */

require_once __DIR__ . '/../src/web/bootstrap.php';

if (current_user() !== null) {
    redirect('/dashboard.php');
}

$view = ['title' => 'Connexion', 'page' => 'login', 'email' => '', 'formError' => null, 'showResend' => false];

if (($_SERVER['REQUEST_METHOD'] ?? 'GET') === 'POST') {
    csrf_check();

    $emailRaw = post_string('email');
    $result = login_attempt($emailRaw, post_string('password'));
    $view['email'] = mb_substr(trim($emailRaw), 0, EMAIL_MAX);

    switch ($result['status']) {
        case 'ok':
            login($result['user']);
            audit($result['user']['id'], 'login');
            flash('success', 'Bienvenue, ' . user_display_name($result['user']) . '.');
            redirect(pull_after_login());

        case 'throttled':
            http_response_code(429);
            header('Retry-After: ' . max(1, $result['wait']));
            $view['formError'] = 'Trop de tentatives de connexion. Réessayez dans ' . format_wait($result['wait']) . '.';
            break;

        case 'inactive':
            http_response_code(403);
            $view['formError'] = "Ce compte est désactivé. Contactez l'administrateur.";
            break;

        case 'unverified':
            http_response_code(403);
            $view['formError'] = "Votre adresse e-mail n'est pas encore validée. Ouvrez le lien reçu par e-mail.";
            $view['showResend'] = true;
            break;

        default:
            http_response_code(422);
            $view['formError'] = 'E-mail ou mot de passe incorrect.';
    }
}

render('pages/login', $view);
