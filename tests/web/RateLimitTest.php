<?php

declare(strict_types=1);

require_once __DIR__ . '/../../src/web/rate_limit.php';

return [
    'les tests écrivent dans un dossier temporaire, jamais dans storage/' => function (): void {
        assert_true(str_starts_with(rate_limit_dir(), sys_get_temp_dir()), rate_limit_dir());
    },
    'hit accepte $max coups puis refuse, sans enregistrer les coups refusés' => function (): void {
        $now = 1_000_000;
        assert_false(rate_limit_peek('t', 'k', 3, 60, $now));
        for ($i = 0; $i < 3; $i++) {
            assert_false(rate_limit_hit('t', 'k', 3, 60, $now), 'coup ' . ($i + 1));
        }
        assert_true(rate_limit_peek('t', 'k', 3, 60, $now), 'limite atteinte');
        assert_true(rate_limit_hit('t', 'k', 3, 60, $now), '4e coup refusé');
        assert_true(rate_limit_hit('t', 'k', 3, 60, $now + 30), 'toujours refusé dans la fenêtre');
        $stored = json_decode((string) file_get_contents(rate_limit_path('t', 'k')), true);
        assert_same(3, count($stored), 'coups refusés non enregistrés');
    },
    'la fenêtre glisse : les coups anciens sortent' => function (): void {
        $now = 1_000_000;
        rate_limit_hit('t', 'k', 2, 60, $now);
        rate_limit_hit('t', 'k', 2, 60, $now + 40);
        assert_true(rate_limit_peek('t', 'k', 2, 60, $now + 59));
        assert_same(1, rate_limit_wait('t', 'k', 2, 60, $now + 59));
        assert_false(rate_limit_peek('t', 'k', 2, 60, $now + 60), 'premier coup sorti');
        assert_same(0, rate_limit_wait('t', 'k', 2, 60, $now + 60));
        assert_false(rate_limit_hit('t', 'k', 2, 60, $now + 60));
        assert_same(40, rate_limit_wait('t', 'k', 2, 60, $now + 60), 'attente jusqu\'à la sortie du coup de +40');
    },
    'seaux et clés sont indépendants' => function (): void {
        $now = 1_000_000;
        rate_limit_hit('login', 'alice@tekkos.test', 1, 60, $now);
        assert_true(rate_limit_peek('login', 'alice@tekkos.test', 1, 60, $now));
        assert_false(rate_limit_peek('login', 'bruno@tekkos.test', 1, 60, $now), 'autre clé');
        assert_false(rate_limit_peek('mail', 'alice@tekkos.test', 1, 60, $now), 'autre seau');
    },
    'le nom du fichier est le sha256 de « seau:clé », sans donnée en clair' => function (): void {
        rate_limit_hit('login_email', 'alice@tekkos.test', 5, 60);
        $path = rate_limit_path('login_email', 'alice@tekkos.test');
        assert_same(hash('sha256', 'login_email:alice@tekkos.test') . '.json', basename($path));
        assert_true(is_file($path));
        assert_not_contains('alice', (string) file_get_contents($path));
        assert_same('0770', substr(sprintf('%o', fileperms(rate_limit_dir())), -4), 'droits du dossier');
    },
    'clear oublie les coups ; peek ne crée aucun fichier' => function (): void {
        rate_limit_peek('t', 'jamais', 1, 60);
        assert_false(is_file(rate_limit_path('t', 'jamais')), 'peek ne crée rien');
        rate_limit_hit('t', 'k', 1, 60);
        assert_true(rate_limit_peek('t', 'k', 1, 60));
        rate_limit_clear('t', 'k');
        assert_false(rate_limit_peek('t', 'k', 1, 60));
        rate_limit_clear('t', 'absent');
    },
    'le nettoyage supprime seulement les fichiers expirés' => function (): void {
        $now = time();
        rate_limit_hit('t', 'vieux', 5, 60, $now - 120);
        rate_limit_hit('t', 'recent', 5, 60, $now);
        assert_same(1, rate_limit_gc($now));
        assert_false(is_file(rate_limit_path('t', 'vieux')));
        assert_true(is_file(rate_limit_path('t', 'recent')));
    },
    'un fichier illisible ou falsifié compte comme vide' => function (): void {
        rate_limit_hit('t', 'k', 1, 60);
        file_put_contents(rate_limit_path('t', 'k'), '{"x":"pas une liste"');
        assert_false(rate_limit_peek('t', 'k', 1, 60));
        file_put_contents(rate_limit_path('t', 'k'), '["a", null, 1.5]');
        assert_false(rate_limit_peek('t', 'k', 1, 60));
    },
    'limite ou fenêtre nulle refusée' => function (): void {
        assert_throws(InvalidArgumentException::class, fn () => rate_limit_hit('t', 'k', 0, 60));
        assert_throws(InvalidArgumentException::class, fn () => rate_limit_peek('t', 'k', 1, 0));
    },
    'client_ip lit REMOTE_ADDR seulement, jamais X-Forwarded-For' => function (): void {
        $_SERVER['REMOTE_ADDR'] = '198.51.100.4';
        $_SERVER['HTTP_X_FORWARDED_FOR'] = '10.0.0.1';
        assert_same('198.51.100.4', client_ip());
        $_SERVER['REMOTE_ADDR'] = '2001:db8::1';
        assert_same('2001:db8::1', client_ip());
        $_SERVER['REMOTE_ADDR'] = 'pas une ip';
        assert_same('inconnue', client_ip());
        unset($_SERVER['REMOTE_ADDR'], $_SERVER['HTTP_X_FORWARDED_FOR']);
        assert_same('inconnue', client_ip());
    },
    'pad_response_time attend jusqu\'à la durée minimale, pas au-delà' => function (): void {
        $start = microtime(true);
        pad_response_time($start, 80);
        $elapsed = (microtime(true) - $start) * 1000;
        assert_true($elapsed >= 79 && $elapsed < 200, 'durée : ' . round($elapsed) . ' ms');

        $old = microtime(true) - 1;
        $before = microtime(true);
        pad_response_time($old, 80);
        assert_true((microtime(true) - $before) * 1000 < 20, 'déjà plus long : aucune attente');
    },
];
