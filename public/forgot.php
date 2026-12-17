<?php

declare(strict_types=1);

/**
 * Mot de passe oublié (P0-09).
 * POST : CSRF, adresse, account_request_reset(), journal, message neutre identique que le compte existe ou non,
 * avec la même durée de réponse minimale sur tous les chemins (account_pad_response).
 */

require_once __DIR__ . '/../src/web/bootstrap.php';
require_once __DIR__ . '/../src/web/accounts.php';

const FORGOT_NEUTRAL = "Si un compte existe pour cette adresse, un e-mail vient d'être envoyé. Le lien est valable une heure.";

$view = ['title' => 'Mot de passe oublié', 'page' => 'forgot', 'email' => '', 'emailError' => null, 'formError' => null];

if (($_SERVER['REQUEST_METHOD'] ?? 'GET') === 'POST') {
    csrf_check();

    $emailRaw = post_string('email');
    $email = normalize_email($emailRaw);
    $view['email'] = mb_substr(trim($emailRaw), 0, EMAIL_MAX);
    $wait = mail_cooldown_wait('reset');

    if ($email === null) {
        http_response_code(422);
        $view['emailError'] = 'Saisissez une adresse e-mail valide.';
    } elseif ($wait > 0) {
        http_response_code(429);
        header('Retry-After: ' . $wait);
        $view['formError'] = 'Un lien vient déjà d\'être demandé. Réessayez dans ' . format_wait($wait) . '.';
    } else {
        $userId = account_request_reset($email);
        mail_cooldown_start('reset');
        audit($userId, 'password_reset_request', ['sent' => $userId !== null]);
        flash('info', FORGOT_NEUTRAL);
        account_pad_response();
        redirect('/forgot.php');
    }
    account_pad_response();
}

render('pages/forgot', $view);
