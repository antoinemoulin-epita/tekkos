<?php

declare(strict_types=1);

/**
 * Profil (P0-10) : identité, mot de passe, adresse e-mail.
 * Un formulaire par action (champ « action » : identity, password, email), chacun en POST avec CSRF.
 * Tout porte sur le compte de la session : aucun identifiant ne vient du navigateur.
 */

require_once __DIR__ . '/../src/web/bootstrap.php';
require_once __DIR__ . '/../src/web/accounts.php';

$user = require_login();
$userId = $user['id'];

$view = [
    'title' => 'Profil',
    'page' => 'profile',
    'viewer' => $user,
    'identity' => ['first_name' => (string) ($user['first_name'] ?? ''), 'last_name' => (string) ($user['last_name'] ?? '')],
    'newEmail' => '',
    'errors' => ['identity' => [], 'password' => [], 'email' => []],
    'emailChangeAvailable' => email_change_available(),
    'pendingEmail' => isset($user['pending_email']) ? (string) $user['pending_email'] : '',
];

/** Erreur de mot de passe actuel, ou null s'il est bon (avec code HTTP 429 si trop d'échecs). */
function profile_current_password_error(int $userId, string $password): ?string
{
    $check = account_check_current_password($userId, $password);
    if ($check['status'] === 'ok') {
        return null;
    }
    if ($check['status'] === 'throttled') {
        http_response_code(429);
        header('Retry-After: ' . max(1, $check['wait']));

        return 'Trop de tentatives. Réessayez dans ' . format_wait($check['wait']) . '.';
    }

    return 'Mot de passe actuel incorrect.';
}

if (($_SERVER['REQUEST_METHOD'] ?? 'GET') === 'POST') {
    csrf_check();
    $action = post_string('action');

    if ($action === 'identity') {
        $first = validate_text(post_string('first_name'), NAME_MAX);
        $last = validate_text(post_string('last_name'), NAME_MAX);
        $view['identity'] = ['first_name' => $first['value'], 'last_name' => $last['value']];
        $errors = array_filter(['first_name' => $first['error'], 'last_name' => $last['error']]);
        if ($errors === []) {
            update_user_names($userId, $first['value'], $last['value']);
            audit($userId, 'profile_update');
            flash('success', 'Votre identité a été enregistrée.');
            redirect('/profile.php');
        }
        $view['errors']['identity'] = $errors;
    } elseif ($action === 'password') {
        $new = post_string('new_password');
        $errors = array_filter([
            'new_password' => password_problem($new),
            'new_password_confirm' => $new !== post_string('new_password_confirm') ? 'Les deux mots de passe sont différents.' : null,
        ]);
        if ($errors === []) {
            $currentError = profile_current_password_error($userId, post_string('current_password'));
            if ($currentError === null) {
                account_change_password($userId, $new);
                // Nouvel identifiant de session ; les nouvelles marques du mot de passe gardent cette session
                // ouverte, tandis que les autres sessions du compte sont fermées à leur prochaine requête.
                session_regenerate_id(true);
                session_remember_password($userId);
                audit($userId, 'password_change');
                flash('success', 'Votre mot de passe a été modifié.');
                redirect('/profile.php');
            }
            $errors['current_password'] = $currentError;
        }
        $view['errors']['password'] = $errors;
    } elseif ($action === 'email') {
        if (!$view['emailChangeAvailable']) {
            flash('info', 'Le changement d\'adresse e-mail sera bientôt disponible.');
            redirect('/profile.php');
        }
        $newRaw = post_string('new_email');
        $newEmail = normalize_email($newRaw);
        $view['newEmail'] = mb_substr(trim($newRaw), 0, EMAIL_MAX);
        $errors = [];
        if ($newEmail === null) {
            $errors['new_email'] = 'Saisissez une adresse e-mail valide.';
        } elseif ($newEmail === $user['email']) {
            $errors['new_email'] = 'C\'est déjà votre adresse actuelle.';
        } elseif (($currentError = profile_current_password_error($userId, post_string('email_password'))) !== null) {
            $errors['email_password'] = $currentError;
        } elseif (mail_cooldown_wait('email_change') > 0) {
            $errors['new_email'] = 'Un lien vient déjà d\'être envoyé. Réessayez dans une minute.';
        } else {
            $sent = account_request_email_change($userId, $newEmail);
            mail_cooldown_start('email_change');
            audit($userId, 'email_change', ['step' => 'request', 'sent' => $sent]);
            // Même message que l'adresse soit libre ou déjà prise par un autre compte.
            flash('info', 'Si cette adresse peut être utilisée, un lien de confirmation vient d\'y être envoyé. Votre adresse actuelle reste valable jusqu\'à la confirmation.');
            redirect('/profile.php');
        }
        $view['errors']['email'] = $errors;
    } else {
        abort(404);
    }

    if (http_response_code() === 200) {
        http_response_code(422);
    }
}

render('pages/profile', $view);
