<?php

declare(strict_types=1);

/**
 * Inscription (P0-08).
 * GET : formulaire. POST : CSRF, validation, account_register(), journal, redirection vers la page
 * « vérifiez vos e-mails ». Le message est le même que l'adresse soit libre ou déjà prise, ou que la limite
 * d'envoi soit atteinte, et la durée de réponse est la même (account_pad_response) sur tous les chemins.
 */

require_once __DIR__ . '/../src/web/bootstrap.php';
require_once __DIR__ . '/../src/web/accounts.php';

if (current_user() !== null) {
    redirect('/dashboard.php');
}

$view = [
    'title' => 'Créer un compte',
    'page' => 'register',
    'values' => ['first_name' => '', 'last_name' => '', 'email' => ''],
    'errors' => [],
    'formError' => null,
];

if (($_SERVER['REQUEST_METHOD'] ?? 'GET') === 'POST') {
    csrf_check();

    $first = validate_text(post_string('first_name'), NAME_MAX);
    $last = validate_text(post_string('last_name'), NAME_MAX);
    $emailRaw = post_string('email');
    $email = normalize_email($emailRaw);
    $password = post_string('password');
    $confirm = post_string('password_confirm');

    $view['values'] = [
        'first_name' => $first['value'],
        'last_name' => $last['value'],
        'email' => mb_substr(trim($emailRaw), 0, EMAIL_MAX),
    ];
    $errors = array_filter([
        'first_name' => $first['error'],
        'last_name' => $last['error'],
        'email' => $email === null ? 'Saisissez une adresse e-mail valide (255 caractères au plus).' : null,
        'password' => password_problem($password),
        'password_confirm' => $password !== $confirm ? 'Les deux mots de passe sont différents.' : null,
    ]);

    $wait = mail_cooldown_wait('register');
    if ($errors === [] && $wait > 0) {
        http_response_code(429);
        header('Retry-After: ' . $wait);
        $view['formError'] = 'Vous venez déjà de créer un compte. Réessayez dans ' . format_wait($wait) . '.';
    } elseif ($errors === [] && $email !== null) {
        $result = account_register($first['value'], $last['value'], $email, $password);
        mail_cooldown_start('register');
        audit($result['user_id'], 'register', ['result' => $result['status']]);
        account_pad_response();
        redirect('/verify.php?sent=1');
    } else {
        http_response_code(422);
        $view['errors'] = $errors;
    }
    account_pad_response();
}

render('pages/register', $view);
