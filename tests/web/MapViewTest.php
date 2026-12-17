<?php

declare(strict_types=1);

require_once __DIR__ . '/../../src/web/galaxy_view.php';
require_once __DIR__ . '/../../src/web/ai_status_view.php';

/** Documents de test (inventés) au format de doc_list_for_view(). */
function map_test_documents(): array
{
    return [
        ['id' => 1, 'title' => 'Règlement intérieur', 'type' => 'docx'],
        ['id' => 2, 'title' => 'Procédure de remboursement', 'type' => 'txt'],
        ['id' => 3, 'title' => 'Contrat de maintenance', 'type' => 'pdf'],
        ['id' => 4, 'title' => 'Annexe au contrat', 'type' => 'pdf'],
        ['id' => 5, 'title' => 'Fichier ancien', 'type' => null],
    ];
}

return [
    'mapview_types : liste blanche, ordre fixe, sans doublon' => function (): void {
        assert_same([], mapview_types(null));
        assert_same(['pdf'], mapview_types('pdf'));
        assert_same(['pdf', 'txt'], mapview_types(['txt', 'pdf', 'txt']));
        assert_same(['docx'], mapview_types(['docx', 'exe', '../pdf', 'PDF', ['pdf']]));
        assert_same([], mapview_types(['exe', 'html']));
        assert_same([], mapview_types(42));
    },
    'mapview_types : tous les types cochés équivalent à aucun filtre' => function (): void {
        assert_same([], mapview_types(['pdf', 'docx', 'txt']));
    },
    'mapview_query nettoie, limite à 255 caractères et refuse les caractères de contrôle' => function (): void {
        assert_same('contrat', mapview_query('  contrat '));
        assert_same('', mapview_query(['contrat']));
        assert_same('', mapview_query("a\nb"));
        assert_same('', mapview_query("\xC3\x28"));
        assert_same(255, mb_strlen(mapview_query(str_repeat('é', 300))));
    },
    'mapview_filter : par type, par titre (sans casse ni accents), et les deux' => function (): void {
        $docs = map_test_documents();
        assert_same([1, 2, 3, 4, 5], array_column(mapview_filter($docs, [], ''), 'id'));
        assert_same([3, 4], array_column(mapview_filter($docs, ['pdf'], ''), 'id'));
        assert_same([1, 3, 4], array_column(mapview_filter($docs, ['pdf', 'docx'], ''), 'id'));
        assert_same([3, 4], array_column(mapview_filter($docs, [], 'CONTRAT'), 'id'));
        assert_same([2], array_column(mapview_filter($docs, ['txt', 'pdf'], 'procedure'), 'id'));
        assert_same([], array_column(mapview_filter($docs, ['docx'], 'contrat'), 'id'));
        assert_same([], mapview_filter([], ['pdf'], 'x'));
    },
    'mapview_filter : un caractère joker ne filtre pas comme un motif' => function (): void {
        $docs = map_test_documents();
        assert_same([], mapview_filter($docs, [], '%'));
        assert_same([], mapview_filter($docs, [], '.*'));
    },
    'mapview_type_counts compte les types connus seulement' => function (): void {
        assert_same(['pdf' => 2, 'docx' => 1, 'txt' => 1], mapview_type_counts(map_test_documents()));
        assert_same(['pdf' => 0, 'docx' => 0, 'txt' => 0], mapview_type_counts([]));
    },
    'mapview_chunk_label accorde au pluriel' => function (): void {
        assert_same('1 passage', mapview_chunk_label(1));
        assert_same('0 passage', mapview_chunk_label(0));
        assert_same('1 204 passages', str_replace("\u{202F}", ' ', mapview_chunk_label(1204)));
    },
    'statusview_target : seulement on et off' => function (): void {
        assert_same(true, statusview_target('on'));
        assert_same(false, statusview_target('off'));
        foreach (['', 'ON', '1', 'true', null, ['on']] as $bad) {
            assert_same(null, statusview_target($bad));
        }
    },
    'statusview_provider_row ramène une ligne de ai_status() à un format sûr' => function (): void {
        assert_same(
            ['provider' => 'cohere', 'model' => 'command-r', 'ok' => true, 'latency_ms' => 121],
            statusview_provider_row(['provider' => 'cohere', 'model' => 'command-r', 'ok' => true, 'latency_ms' => 120.6])
        );
        assert_same(
            ['provider' => '', 'model' => '', 'ok' => false, 'latency_ms' => null],
            statusview_provider_row('nimporte quoi')
        );
        // ok doit valoir exactement true : « 1 » ou « oui » ne comptent pas comme disponible.
        assert_same(false, statusview_provider_row(['ok' => 1])['ok']);
        assert_same(null, statusview_provider_row(['latency_ms' => 'lent'])['latency_ms']);
        assert_same(0, statusview_provider_row(['latency_ms' => -5])['latency_ms']);
    },
    'statusview_chaos_from : état, fin prévue seulement si la panne est en cours' => function (): void {
        $on = statusview_chaos_from(['on' => true, 'until' => '2026-12-17 14:15:00'], true);
        assert_same(true, $on['on']);
        assert_contains('2026-12-17T14:15:00', (string) $on['until']);
        assert_same(['on' => false, 'until' => null, 'available' => true], statusview_chaos_from(['on' => false, 'until' => '2026-12-17 14:15:00'], true));
        assert_same(['on' => null, 'until' => null, 'available' => false], statusview_chaos_from(['on' => 'oui'], false));
        assert_same(['on' => true, 'until' => null, 'available' => true], statusview_chaos_from(['on' => true, 'until' => 'pas une date'], true));
    },
    'statusview_latency_label' => function (): void {
        assert_same('inconnue', statusview_latency_label(null));
        assert_same('120 ms', statusview_latency_label(120));
    },
];
