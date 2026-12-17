<?php

declare(strict_types=1);

/**
 * Historique des achats (P0-13) : list_purchases() de C, liens de téléchargement des factures PDF et XML.
 * Sans list_purchases() : état « bientôt disponible ». Les liens mènent à invoice.php, qui contrôle le propriétaire.
 */

require_once __DIR__ . '/../src/web/bootstrap.php';
require_once __DIR__ . '/../src/web/billing_view.php';

billingview_load_c();

$user = require_login();

$purchases = null;
if (function_exists('list_purchases')) {
    try {
        $purchases = [];
        foreach (list_purchases($user['id']) as $row) {
            if (is_array($row)) {
                $purchases[] = billingview_purchase_row($row);
            }
        }
    } catch (Throwable $error) {
        error_log('[tekkos] list_purchases : ' . $error->getMessage());
        $purchases = null;
    }
}

render('pages/purchases', [
    'title' => 'Mes achats',
    'page' => 'credits',
    'viewer' => $user,
    'available' => function_exists('list_purchases'),
    'purchases' => $purchases,
    'invoicesAvailable' => function_exists('get_invoice_file'),
]);
