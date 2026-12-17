<?php

declare(strict_types=1);

require_once __DIR__ . '/../../src/web/view.php';
require_once __DIR__ . '/../../src/web/accounts.php';
require_once __DIR__ . '/../../src/web/auth.php';

return [
    'un jeton d\'e-mail fait 64 caractères hexadécimaux et seul son haché sha256 est gardé' => function (): void {
        $pair = account_token_create();
        assert_true(preg_match('/^[a-f0-9]{64}$/', $pair['token']) === 1, 'format du jeton');
        assert_same(hash('sha256', $pair['token']), $pair['hash']);
        assert_true($pair['token'] !== $pair['hash'], 'le haché diffère du jeton envoyé');
        assert_true(account_token_create()['token'] !== $pair['token'], 'deux jetons différents');
    },
    'account_token_hash refuse les formats invalides sans interroger la base' => function (): void {
        $token = str_repeat('ab', 32);
        assert_same(hash('sha256', $token), account_token_hash($token));
        assert_same(null, account_token_hash(''));
        assert_same(null, account_token_hash('abc'));
        assert_same(null, account_token_hash(strtoupper($token)), 'majuscules refusées');
        assert_same(null, account_token_hash($token . 'a'), 'trop long');
        assert_same(null, account_token_hash(['x']), 'tableau venu de ?token[]=');
        assert_same(null, account_token_hash(null));
    },
    'le lien envoyé contient le jeton en paramètre encodé' => function (): void {
        $link = account_link('/verify.php', str_repeat('0', 64));
        assert_true(str_ends_with($link, '/verify.php?token=' . str_repeat('0', 64)), $link);
        assert_true(str_starts_with($link, 'http://') || str_starts_with($link, 'https://'), 'lien absolu');
    },
    'un seul e-mail par minute et par type depuis une session' => function (): void {
        $now = 1_000_000;
        assert_same(0, mail_cooldown_wait('reset', $now));
        mail_cooldown_start('reset', $now);
        assert_same(60, mail_cooldown_wait('reset', $now));
        assert_same(15, mail_cooldown_wait('reset', $now + 45));
        assert_same(0, mail_cooldown_wait('reset', $now + 60));
        assert_same(0, mail_cooldown_wait('verify', $now), 'autre type non bloqué');
    },
    'le chiffrement SMTP passe par une liste blanche' => function (): void {
        $settings = mail_settings();
        assert_true(in_array($settings['encryption'], MAIL_ENCRYPTIONS, true));
        assert_true($settings['port'] > 0);
    },
    'les gabarits d\'e-mail échappent les données en HTML' => function (): void {
        $html = render_to_string('emails/verify', ['firstName' => '<b>Eve</b>', 'link' => 'https://x.test/?a=1&b="2"', 'hours' => 48, 'expires' => true]);
        assert_not_contains('<b>Eve</b>', $html);
        assert_contains('&lt;b&gt;Eve&lt;/b&gt;', $html);
        assert_contains('expire dans 48 heures', $html);
        assert_not_contains('"2"', $html);
        $text = render_to_string('emails/verify-text', ['firstName' => 'Eve', 'link' => 'https://x.test/l', 'hours' => 48, 'expires' => false]);
        assert_contains('https://x.test/l', $text);
        assert_not_contains('expire', $text, 'pas d\'expiration annoncée sans verify_expires');
    },
    'chaque e-mail a une version HTML et une version texte' => function (): void {
        foreach (['verify', 'register-exists', 'reset', 'email-change'] as $name) {
            assert_true(is_file(TEMPLATES_DIR . '/emails/' . $name . '.php'), $name);
            assert_true(is_file(TEMPLATES_DIR . '/emails/' . $name . '-text.php'), $name . '-text');
        }
    },
    'une session reste valable tant que le compte est actif, validé et que le mot de passe n\'a pas changé' => function (): void {
        $row = ['is_active' => 1, 'is_verified' => 1];
        assert_true(session_still_valid_for($row), 'sans colonne password_changed_at');
        assert_false(session_still_valid_for(['is_active' => 0, 'is_verified' => 1]), 'compte désactivé');
        assert_false(session_still_valid_for(['is_active' => 1, 'is_verified' => 0]), 'compte non validé');

        $row['password_changed_at'] = null;
        assert_true(session_still_valid_for($row), 'session ouverte avant la colonne, mot de passe jamais changé');
        $row['password_changed_at'] = '2026-12-17 10:00:00';
        assert_false(session_still_valid_for($row), 'mot de passe changé ailleurs');
        $_SESSION['pwd_stamp'] = '2026-12-17 10:00:00';
        assert_true(session_still_valid_for($row), 'session qui a fait le changement');
    },
];
