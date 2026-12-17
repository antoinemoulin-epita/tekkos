<?php

declare(strict_types=1);

require_once __DIR__ . '/../../src/web/view.php';
require_once __DIR__ . '/../../src/web/admin.php';
require_once __DIR__ . '/../../src/web/admin_provisoire.php';

return [
    'adminview_like_contains échappe %, _ et le caractère d\'échappement !' => function (): void {
        assert_same('%alice%', adminview_like_contains('alice'));
        assert_same('%a!_b%', adminview_like_contains('a_b'));
        assert_same('%100!%%', adminview_like_contains('100%'));
        assert_same('%a!!b%', adminview_like_contains('a!b'));
        assert_same('%%', adminview_like_contains(''));
    },
    'adminview_storage_name_ok accepte les noms stockés et refuse toute sortie du dossier' => function (): void {
        assert_true(adminview_storage_name_ok('0123456789abcdef0123456789abcdef.pdf'));
        assert_true(adminview_storage_name_ok('a1b2c3d4e5f60718_rapport_annuel.docx'));
        foreach (['', '../.env', '..', 'a/b.txt', 'a\\b.txt', '.htaccess', 'x..y.txt', "a\0b.txt", 'nom avec espace.txt', '/etc/passwd', str_repeat('a', 256)] as $bad) {
            assert_false(adminview_storage_name_ok($bad), 'nom accepté à tort : ' . $bad);
        }
    },
    'adminview_page : entier de 1 à 10 000, sinon 1' => function (): void {
        assert_same(1, adminview_page(null));
        assert_same(1, adminview_page('0'));
        assert_same(1, adminview_page('-3'));
        assert_same(1, adminview_page('2abc'));
        assert_same(1, adminview_page(['3']));
        assert_same(1, adminview_page('10001'));
        assert_same(7, adminview_page('7'));
        assert_same(120, adminview_offset(7));
        assert_same(1, adminview_page_count(0));
        assert_same(2, adminview_page_count(21));
    },
    'adminview_search nettoie, limite à 255 caractères et refuse les caractères de contrôle' => function (): void {
        assert_same('bruno', adminview_search('  bruno '));
        assert_same('', adminview_search(['bruno']));
        assert_same('', adminview_search("a\nb"));
        assert_same('', adminview_search("\xC3\x28"));
        assert_same(255, mb_strlen(adminview_search(str_repeat('é', 300))));
    },
    'adminview_date refuse les dates invalides ou mal formées' => function (): void {
        assert_same('2026-12-17', adminview_date('2026-12-17'));
        assert_same(null, adminview_date('2026-02-30'));
        assert_same(null, adminview_date('17/12/2026'));
        assert_same(null, adminview_date('2026-12-17 OR 1=1'));
        assert_same(null, adminview_date(null));
    },
    'filtres des coûts et des journaux : listes blanches, valeurs invalides ignorées, période remise dans l\'ordre' => function (): void {
        $costs = adminview_cost_filters(['user' => '4', 'model' => 'command-r', 'group' => 'model', 'from' => '2026-12-20', 'to' => '2026-12-01', 'page' => '2']);
        assert_same(4, $costs['user_id']);
        assert_same('command-r', $costs['model']);
        assert_same('model', $costs['group']);
        assert_same('2026-12-01', $costs['from']);
        assert_same('2026-12-20', $costs['to']);
        assert_same(20, $costs['offset']);

        $bad = adminview_cost_filters(['user' => 'x', 'model' => "a' OR 1=1", 'group' => 'password_hash']);
        assert_same(null, $bad['user_id']);
        assert_same(null, $bad['model']);
        assert_same('user', $bad['group']);

        assert_same('login_failed', adminview_log_filters(['action' => 'login_failed'])['action']);
        assert_same(null, adminview_log_filters(['action' => 'DROP TABLE'])['action']);
        assert_same(['user' => 4, 'from' => '2026-12-01', 'to' => '2026-12-20', 'model' => 'command-r', 'group' => 'model'], adminview_filter_query($costs));
    },
    'adminview_rows_total accepte {rows, total} et une simple liste' => function (): void {
        assert_same([[['a' => 1]], 12], adminview_rows_total(['rows' => [['a' => 1]], 'total' => 12]));
        assert_same([[['a' => 1], ['a' => 2]], null], adminview_rows_total([['a' => 1], ['a' => 2]]));
        assert_same([[], 0], adminview_rows_total(null));
    },
    'adminview_call_list refuse une fonction hors liste blanche et renvoie null si C manque' => function (): void {
        $filters = adminview_log_filters([]);
        assert_same(null, adminview_call_list('phpinfo', $filters));
        if (!function_exists('admin_logs')) {
            assert_same(null, adminview_call_list('admin_logs', $filters));
        }
    },
    'adminview_cell : tiret pour une valeur absente, nombres au format français' => function (): void {
        assert_same('—', adminview_cell(null));
        assert_same('—', adminview_cell(''));
        assert_same('12', adminview_cell(12));
        assert_same('0,0123', adminview_cell('0.0123', 4));
        assert_same('mistral', adminview_cell('mistral'));
    },
];
