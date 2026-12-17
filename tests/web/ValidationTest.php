<?php

declare(strict_types=1);

require_once __DIR__ . '/../../src/web/validation.php';

return [
    'normalize_email met en minuscules et retire les espaces' => function (): void {
        assert_same('alice@tekkos.test', normalize_email('  Alice@Tekkos.TEST '));
    },
    'normalize_email refuse les adresses invalides ou trop longues' => function (): void {
        assert_same(null, normalize_email(''));
        assert_same(null, normalize_email('alice'));
        assert_same(null, normalize_email('alice@'));
        assert_same(null, normalize_email("alice@tekkos.test\n"  . 'x'));
        assert_same(null, normalize_email(str_repeat('a', 250) . '@b.fr'));
    },
    'password_problem applique 12 à 128 caractères' => function (): void {
        assert_true(password_problem('court') !== null);
        assert_true(password_problem(str_repeat('a', 11)) !== null);
        assert_same(null, password_problem(str_repeat('a', 12)));
        assert_same(null, password_problem(str_repeat('é', 12)), 'compté en caractères, pas en octets');
        assert_true(password_problem(str_repeat('a', 129)) !== null);
    },
    'validate_text contrôle l\'obligation et la longueur' => function (): void {
        assert_same(['value' => 'Titre', 'error' => null], validate_text('  Titre  ', 255));
        assert_true(validate_text('   ', 255)['error'] !== null, 'vide obligatoire');
        assert_same(null, validate_text('', 255, false)['error'], 'vide facultatif');
        assert_same(null, validate_text(str_repeat('é', 100), 100)['error'], '100 caractères accentués');
        assert_true(validate_text(str_repeat('a', 101), 100)['error'] !== null, 'trop long');
        assert_true(validate_text("a\xC3(", 100)['error'] !== null, 'UTF-8 invalide');
    },
    'post_string ignore les tableaux' => function (): void {
        $_POST = ['a' => 'texte', 'b' => ['x']];
        assert_same('texte', post_string('a'));
        assert_same('', post_string('b'));
        assert_same('', post_string('absent'));
    },
    'parse_id n\'accepte que des entiers positifs' => function (): void {
        assert_same(12, parse_id('12'));
        assert_same(3, parse_id(3));
        assert_same(null, parse_id('12abc'));
        assert_same(null, parse_id('0'));
        assert_same(null, parse_id('-1'));
        assert_same(null, parse_id(['1']));
        assert_same(null, parse_id(null));
    },
];
