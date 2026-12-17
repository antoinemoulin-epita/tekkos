<?php

declare(strict_types=1);

/**
 * Validation d'adresse e-mail (P0-08) et confirmation d'une nouvelle adresse (P0-10).
 *
 * GET ?token=… : vérifie le lien sans rien modifier et affiche le formulaire de confirmation.
 * La validation elle-même se fait en POST avec CSRF : aucune action en GET, et les logiciels qui
 * ouvrent les liens des e-mails pour les analyser ne consomment pas le jeton à usage unique.
 * Le POST exige aussi le mot de passe du compte (account_confirm_with_password, constat S1) : la personne
 * qui reçoit le lien ne peut pas valider un compte créé par quelqu'un d'autre avec son adresse.
 * GET sans jeton (?sent=1 après l'inscription, ?resend=1 depuis la connexion) : formulaire de renvoi du lien.
 * Le renvoi a une durée de réponse minimale (account_pad_response) : son temps ne révèle pas si l'adresse existe.
 */

require_once __DIR__ . '/../src/web/bootstrap.php';
require_once __DIR__ . '/../src/web/accounts.php';

const VERIFY_NEUTRAL = 'Si un compte en attente de validation existe pour cette adresse, un nouveau lien vient de lui être envoyé.';

$viewer = current_user();
$view = ['title' => 'Validation de l\'adresse e-mail', 'page' => 'verify', 'noHistory' => true, 'state' => 'resend', 'token' => '', 'kind' => 'register', 'email' => '', 'formError' => null, 'emailError' => null, 'passwordError' => null];

if (($_SERVER['REQUEST_METHOD'] ?? 'GET') === 'POST') {
    csrf_check();
    $action = post_string('action');

    if ($action === 'confirm') {
        $token = post_string('token');
        $result = account_confirm_with_password($token, post_string('password'));
        switch ($result['status']) {
            case 'verified':
                audit($result['user_id'], 'email_verified');
                flash('success', 'Votre adresse e-mail est validée. Vous pouvez vous connecter.');
                redirect($viewer !== null ? '/dashboard.php' : '/login.php');

            case 'email_changed':
                audit($result['user_id'], 'email_change', ['step' => 'confirmed']);
                flash('success', 'Votre nouvelle adresse e-mail est confirmée. Utilisez-la pour vous connecter.');
                redirect($viewer !== null && $viewer['id'] === $result['user_id'] ? '/profile.php' : '/login.php');

            case 'conflict':
                flash('error', "Cette adresse est déjà utilisée par un autre compte. Votre adresse n'a pas changé.");
                redirect($viewer !== null ? '/profile.php' : '/login.php');

            case 'wrong_password':
            case 'throttled':
                // Message neutre : il ne dit rien du compte, seulement quoi faire.
                if ($result['status'] === 'throttled') {
                    http_response_code(429);
                    header('Retry-After: ' . max(1, $result['wait']));
                    $view['passwordError'] = 'Trop de tentatives. Réessayez dans ' . format_wait($result['wait']) . '.';
                } else {
                    http_response_code(422);
                    $view['passwordError'] = 'Mot de passe incorrect.';
                }
                audit($result['user_id'], 'login_failed', ['reason' => 'verify_' . $result['status']]);
                $view['state'] = 'confirm';
                $view['token'] = $token;
                $view['kind'] = $result['kind'];
                break;

            default:
                http_response_code(410);
                $view['state'] = 'invalid';
        }
    } elseif ($action === 'resend') {
        $emailRaw = post_string('email');
        $email = normalize_email($emailRaw);
        $view['email'] = mb_substr(trim($emailRaw), 0, EMAIL_MAX);
        $wait = mail_cooldown_wait('verify');
        if ($email === null) {
            http_response_code(422);
            $view['emailError'] = 'Saisissez une adresse e-mail valide.';
        } elseif ($wait > 0) {
            http_response_code(429);
            header('Retry-After: ' . $wait);
            $view['formError'] = 'Un lien vient déjà d\'être demandé. Réessayez dans ' . format_wait($wait) . '.';
        } else {
            account_resend_verification($email);
            mail_cooldown_start('verify');
            flash('info', VERIFY_NEUTRAL);
            account_pad_response();
            redirect('/verify.php?sent=1');
        }
        account_pad_response();
    } else {
        abort(404);
    }
} else {
    $token = $_GET['token'] ?? null;
    if ($token !== null) {
        $account = account_find_by_verify_token($token);
        if ($account === null) {
            http_response_code(410);
            $view['state'] = 'invalid';
        } else {
            $view['state'] = 'confirm';
            $view['token'] = (string) $token;
            $view['kind'] = account_verify_kind($account);
        }
    } elseif (isset($_GET['sent'])) {
        $view['state'] = 'sent';
    }
}

render('pages/verify', $view);
