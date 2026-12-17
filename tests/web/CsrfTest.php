<?php

declare(strict_types=1);

require_once __DIR__ . '/../../src/web/csrf.php';

return [
    'le jeton fait 64 caractères hexadécimaux et reste stable' => function (): void {
        $token = csrf_token();
        assert_true(preg_match('/^[0-9a-f]{64}$/', $token) === 1, 'format du jeton');
        assert_same($token, csrf_token(), 'jeton stable dans la session');
    },
    'un jeton différent par session' => function (): void {
        $first = csrf_token();
        $_SESSION = [];
        assert_true($first !== csrf_token(), 'nouvelle session, nouveau jeton');
    },
    'csrf_valid accepte le bon jeton et refuse le reste' => function (): void {
        $token = csrf_token();
        assert_true(csrf_valid($token));
        assert_false(csrf_valid(substr($token, 0, 63) . 'x'), 'jeton modifié');
        assert_false(csrf_valid(''), 'jeton vide');
        assert_false(csrf_valid(null), 'jeton absent');
        assert_false(csrf_valid(['tableau']), 'tableau au lieu de texte');
    },
    'sans jeton en session, rien n\'est valide' => function (): void {
        assert_false(csrf_valid(''));
        assert_false(csrf_valid('abc'));
    },
    'csrf_field contient le jeton dans un champ caché' => function (): void {
        $field = csrf_field();
        assert_contains('type="hidden"', $field);
        assert_contains('name="_csrf"', $field);
        assert_contains('value="' . csrf_token() . '"', $field);
    },
    'le jeton est lu dans le champ _csrf puis dans l\'en-tête X-CSRF-Token' => function (): void {
        assert_same(null, csrf_from_request());
        $_SERVER['HTTP_X_CSRF_TOKEN'] = 'entete';
        assert_same('entete', csrf_from_request());
        $_POST['_csrf'] = 'champ';
        assert_same('champ', csrf_from_request());
        $_POST['_csrf'] = ['tableau'];
        assert_same('entete', csrf_from_request(), 'un tableau dans _csrf est ignoré');
    },
];
