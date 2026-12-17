<?php

declare(strict_types=1);

require_once __DIR__ . '/../../src/web/view.php';
require_once __DIR__ . '/../../src/web/billing_view.php';

return [
    'billingview_offer_id accepte un identifiant simple et refuse le reste' => function (): void {
        assert_same('pack-50', billingview_offer_id('pack-50'));
        assert_same(null, billingview_offer_id('pack 50'));
        assert_same(null, billingview_offer_id('../x'));
        assert_same(null, billingview_offer_id(['pack-50']));
        assert_same(null, billingview_offer_id(str_repeat('a', 51)));
    },
    'billingview_price : deux décimales, virgule et symbole euro' => function (): void {
        assert_same("9,90\u{00A0}€", billingview_price(9.9));
        assert_same("1\u{202F}200,00\u{00A0}€", billingview_price('1200'));
        assert_same("5,00\u{00A0}USD", billingview_price(5, 'usd'));
        assert_same('—', billingview_price(null));
    },
    'billingview_offers ignore les offres sans identifiant valable' => function (): void {
        $offers = billingview_offers([
            ['id' => 'pack-50', 'type' => 'pack', 'label' => 'Pack 50', 'credits' => 50, 'price_ht' => 5, 'price_ttc' => 6, 'currency' => 'EUR'],
            ['id' => '<script>', 'label' => 'x'],
            'pas un tableau',
            ['id' => 'pro', 'type' => 'subscription', 'label' => 'Pro'],
        ]);
        assert_same(['pack-50', 'pro'], array_keys($offers));
        assert_same(50, $offers['pack-50']['credits']);
        assert_same('subscription', $offers['pro']['type']);
        assert_same(null, $offers['pro']['credits']);
    },
    'billingview_validate_billing : champs obligatoires, longueurs, valeurs nettoyées' => function (): void {
        $ok = billingview_validate_billing(['name' => ' Alice Martin ', 'address' => '1 rue A', 'postcode' => '75001', 'city' => 'Paris', 'country' => 'France']);
        assert_same([], $ok['errors']);
        assert_same('Alice Martin', $ok['values']['name']);

        $bad = billingview_validate_billing(['name' => '', 'address' => ['x'], 'postcode' => str_repeat('1', 21), 'city' => 'Paris']);
        assert_same(['name', 'address', 'postcode', 'country'], array_keys($bad['errors']));
    },
    'billingview_content_disposition : nom ASCII de repli et nom UTF-8 encodé' => function (): void {
        assert_same(
            "attachment; filename=\"facture-2026-001.pdf\"; filename*=UTF-8''facture-2026-001.pdf",
            billingview_content_disposition('facture-2026-001.pdf')
        );
        $header = billingview_content_disposition("Facture \"été\"\r\nX-Injecté: 1.pdf");
        assert_not_contains("\r", $header);
        assert_not_contains("\n", $header);
        assert_contains('filename="Facture ___t____X-Inject___ 1.pdf"', $header);
        assert_contains("filename*=UTF-8''Facture%20%22%C3%A9t%C3%A9%22_X-Inject%C3%A9%3A%201.pdf", $header);
        assert_contains('filename="facture"', billingview_content_disposition(''));
        assert_contains('filename="_etc_passwd"', billingview_content_disposition('/etc/passwd'));
    },
    'billingview_mime : type bien formé ou application/octet-stream' => function (): void {
        assert_same('application/pdf', billingview_mime('application/pdf'));
        assert_same('application/xml', billingview_mime('application/xml'));
        assert_same('application/octet-stream', billingview_mime("text/html\r\nX: y"));
        assert_same('application/octet-stream', billingview_mime(null));
    },
    'billingview_purchase_row accepte les colonnes du schéma (type, credits, amount)' => function (): void {
        $row = billingview_purchase_row(['id' => '7', 'type' => 'pack', 'credits' => '50', 'amount' => '6.00', 'created_at' => '2026-12-17 10:00:00']);
        assert_same(7, $row['id']);
        assert_same('Pack de crédits', $row['label']);
        assert_same(50, $row['credits']);
        assert_same("6,00\u{00A0}€", $row['amount']);
        assert_same('17 déc. 2026', $row['date']);
        assert_same(null, billingview_purchase_row(['id' => 'x'])['id']);
    },
];
