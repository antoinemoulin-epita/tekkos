<?php

declare(strict_types=1);

/**
 * Téléchargement d'une facture (P0-13, CONTRACTS §4) : /invoice.php?purchase=ID&format=pdf|xml
 *
 * get_invoice_file() de C filtre sur l'utilisateur de la session : un achat d'un autre utilisateur,
 * inexistant ou sans facture donne null, donc 404 (on ne confirme pas qu'il existe).
 * Sans get_invoice_file() : 404 aussi. Le chemin vient de C, jamais du navigateur.
 */

require_once __DIR__ . '/../src/web/bootstrap.php';
require_once __DIR__ . '/../src/web/billing_view.php';

billingview_load_c();

$user = require_login();

$purchaseId = parse_id($_GET['purchase'] ?? null);
$format = is_string($_GET['format'] ?? null) && in_array($_GET['format'], INVOICE_FORMATS, true) ? $_GET['format'] : null;
if ($purchaseId === null || $format === null || !function_exists('get_invoice_file')) {
    abort(404);
}

$file = get_invoice_file($user['id'], $purchaseId, $format);
$path = is_array($file) && is_string($file['path'] ?? null) ? $file['path'] : '';
if ($path === '' || !is_file($path) || !is_readable($path)) {
    if (is_array($file)) {
        error_log('[tekkos] facture introuvable sur le disque pour l\'achat ' . $purchaseId);
    }
    abort(404);
}

// Le tampon ouvert par bootstrap.php ne doit pas retenir le fichier en mémoire.
while (ob_get_level() > 0) {
    ob_end_clean();
}
header_remove('Content-Security-Policy');
header('Content-Security-Policy: default-src \'none\'; sandbox');
header('Content-Type: ' . billingview_mime($file['mime_type'] ?? null));
header('X-Content-Type-Options: nosniff');
header('Content-Disposition: ' . billingview_content_disposition((string) ($file['download_name'] ?? ('facture-' . $purchaseId . '.' . $format))));
header('Cache-Control: private, no-store');
header('Content-Length: ' . (string) filesize($path));
readfile($path);
exit;
