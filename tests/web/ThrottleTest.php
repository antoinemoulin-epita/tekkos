<?php

declare(strict_types=1);

require_once __DIR__ . '/../../src/web/throttle.php';

return [
    'aucune attente avant 5 échecs, puis attente croissante plafonnée' => function (): void {
        assert_same(0, login_lock_seconds(0));
        assert_same(0, login_lock_seconds(4));
        assert_same(30, login_lock_seconds(5));
        assert_same(60, login_lock_seconds(6));
        assert_same(120, login_lock_seconds(7));
        assert_same(900, login_lock_seconds(12));
        assert_same(900, login_lock_seconds(1000));
    },
    'compteur de session par adresse (sans colonnes en base)' => function (): void {
        $now = 1_000_000;
        for ($i = 1; $i <= 4; $i++) {
            assert_same(0, throttle_fail('alice@tekkos.test', null, $now));
        }
        assert_same(0, throttle_wait('alice@tekkos.test', null, $now));
        assert_same(30, throttle_fail('alice@tekkos.test', null, $now));
        assert_same(30, throttle_wait('alice@tekkos.test', null, $now));
        assert_same(10, throttle_wait('alice@tekkos.test', null, $now + 20));
        assert_same(0, throttle_wait('bruno@tekkos.test', null, $now), 'autre adresse non bloquée');
        throttle_clear('alice@tekkos.test', null);
        assert_same(0, throttle_wait('alice@tekkos.test', null, $now));
    },
    'locked_until en base est pris en compte quand la colonne existe' => function (): void {
        $now = time();
        $user = ['id' => 1, 'failed_logins' => 6, 'locked_until' => date('Y-m-d H:i:s', $now + 50)];
        $wait = throttle_wait('alice@tekkos.test', $user, $now);
        assert_true($wait >= 49 && $wait <= 50, 'attente lue en base : ' . $wait);
    },
    'le compteur de session reste borné' => function (): void {
        for ($i = 0; $i < 50; $i++) {
            throttle_fail('u' . $i . '@tekkos.test', null, 1_000_000);
        }
        assert_same(LOGIN_THROTTLE_KEYS, count($_SESSION['login_throttle']));
    },
];
