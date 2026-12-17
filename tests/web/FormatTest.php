<?php

declare(strict_types=1);

require_once __DIR__ . '/../../src/web/format.php';

return [
    'nombres au format français' => function (): void {
        assert_same("1\u{202F}234,5", format_number(1234.5, 1));
        assert_same("1\u{202F}000\u{202F}000", format_number(1000000));
        assert_same('0', format_number(0));
    },
    'distance avec deux décimales' => function (): void {
        assert_same('0,43', format_distance(0.4321));
        assert_same('0,50', format_distance(0.5));
    },
    'tailles de fichiers' => function (): void {
        assert_same('512 o', format_bytes(512));
        assert_same('3,4 Ko', format_bytes(3482));
        assert_same('10 Mo', format_bytes(10 * 1024 * 1024));
        assert_same('0 o', format_bytes(-5));
    },
    'dates courtes françaises' => function (): void {
        assert_same('17 déc. 2026', format_date('2026-12-17 14:05:00'));
        assert_same('1 août 2026 à 09:30', format_date('2026-08-01 09:30:00', true));
        assert_same('3 févr. 2027', format_date(new DateTimeImmutable('2027-02-03')));
        assert_same('', format_date(null));
        assert_same('', format_date('pas une date'));
    },
    'durées d\'attente' => function (): void {
        assert_same('1 seconde', format_wait(1));
        assert_same('45 secondes', format_wait(45));
        assert_same('1 minute', format_wait(60));
        assert_same('2 minutes', format_wait(61));
    },
];
