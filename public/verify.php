<?php

declare(strict_types=1);

/**
 * Validation d'adresse e-mail (P0-08) et confirmation d'une nouvelle adresse (P0-10).
 *
 * GET ?token=… : vérifie le lien sans rien modifier et affiche un bouton de confirmation.
 * La validation elle-même se fait en POST avec CSRF : aucune action en GET, et les logiciels qui
 * ouvrent les liens des e-mails pour les analyser ne consomment pas le jeton à usage unique.
 * GET sans jeton (?sent=1 après l'inscription, ?resend=1 depuis la connexion) : formulaire de renvoi du lien.
 */

require_once __DIR__ . '/../src/web/bootstrap.php';
require_once __DIR__ . '/../src/web/accounts.php';

const VERIFY_NEUTRAL = 'Si un compte en attente de validation existe pour cette adresse, un nouveau lien vient de lui être envoyé.';

$viewer = current_user();
$view = ['title' => 'Validation de l\'adresse e-mail', 'page' => 'verify', 'noHistory' => true, 'state' => 'resend', 'token' => '', 'kind' => 'register', 'email' => '', 'formError' => null, 'emailError' => null];

if (($_SERVER['REQUEST_METHOD'] ?? 'GET') === 'POST') {
    csrf_check();
    $action = post_string('action');

    if ($action === 'confirm') {
        $result = account_confirm_token(post_string('token'));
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
            redirect('/verify.php?sent=1');
        }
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
            $view['kind'] = $account['is_verified'] && $account['pending_email'] !== null ? 'email_change' : 'register';
        }
    } elseif (isset($_GET['sent'])) {
        $view['state'] = 'sent';
    }
}

render('pages/verify', $view);
