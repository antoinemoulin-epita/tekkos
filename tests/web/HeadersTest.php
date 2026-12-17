<?php

declare(strict_types=1);

require_once __DIR__ . '/../../src/web/headers.php';

return [
    'CSP de production identique à THE_PLAN §4.7' => function (): void {
        $expected = "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data: blob:; font-src 'self'; "
            . "connect-src 'self'; media-src 'self' blob:; worker-src 'self' blob:; object-src 'none'; base-uri 'self'; "
            . "form-action 'self'; frame-ancestors 'none'; upgrade-insecure-requests";
        assert_same($expected, build_csp(true));
    },
    'CSP locale sans Vite : stricte, sans upgrade-insecure-requests' => function (): void {
        $csp = build_csp(false);
        assert_not_contains('upgrade-insecure-requests', $csp);
        assert_not_contains('unsafe-inline', $csp);
        assert_contains("script-src 'self';", $csp);
    },
    'CSP avec serveur Vite : origine http et ws, styles en ligne tolérés, jamais les scripts' => function (): void {
        $csp = build_csp(false, 'http://localhost:5173');
        assert_contains("script-src 'self' http://localhost:5173;", $csp);
        assert_contains("style-src 'self' 'unsafe-inline' http://localhost:5173;", $csp);
        assert_contains("connect-src 'self' http://localhost:5173 ws://localhost:5173;", $csp);
        assert_contains("font-src 'self' http://localhost:5173;", $csp);
        assert_not_contains("script-src 'self' 'unsafe-inline'", $csp);
    },
    'une valeur VITE_DEV_SERVER invalide est ignorée' => function (): void {
        assert_same(build_csp(false), build_csp(false, "javascript:alert(1)"));
        assert_same(build_csp(false), build_csp(false, "http://a b; script-src *"));
        assert_same(['http' => 'https://vite.test:5173', 'ws' => 'wss://vite.test:5173'], vite_origins('https://vite.test:5173/chemin'));
    },
];
