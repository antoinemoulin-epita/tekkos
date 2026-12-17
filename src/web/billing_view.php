<?php

declare(strict_types=1);

/**
 * Aides des pages Crédits, Achats et Factures (P0-13) : chargement des fonctions de C, validation du formulaire
 * d'achat, mise en forme des offres et des achats, en-têtes de téléchargement.
 *
 * Aucune logique de crédit, de paiement ni de facture : tout passe par les fonctions de C (CONTRACTS C-02).
 * Les noms commencent par billingview_ pour ne jamais entrer en collision avec une fonction de C.
 */

require_once __DIR__ . '/documents_view.php';
require_once __DIR__ . '/validation.php';
require_once __DIR__ . '/format.php';

/** Champs de l'adresse de facturation (CONTRACTS C-02, $billing) : libellé, longueur maximale, autocomplétion. */
const BILLING_FIELDS = [
    'name' => ['label' => 'Nom ou raison sociale', 'max' => 100, 'autocomplete' => 'name'],
    'address' => ['label' => 'Adresse', 'max' => 255, 'autocomplete' => 'street-address'],
    'postcode' => ['label' => 'Code postal', 'max' => 20, 'autocomplete' => 'postal-code'],
    'city' => ['label' => 'Ville', 'max' => 100, 'autocomplete' => 'address-level2'],
    'country' => ['label' => 'Pays', 'max' => 100, 'autocomplete' => 'country-name'],
];

const INVOICE_FORMATS = ['pdf', 'xml'];

/** Charge les fichiers de C pour les crédits, les achats et les factures, s'ils existent. */
function billingview_load_c(): void
{
    if (!function_exists('get_credit_status') || !function_exists('list_offers') || !function_exists('purchase_offer')
        || !function_exists('list_purchases') || !function_exists('get_invoice_file')) {
        doc_require_optional('ai/*.php', 'credits*.php', 'billing/*.php', 'invoice*.php');
    }
}

/** Identifiant d'offre plausible (« pack-50 ») ou null. Vérifié ensuite contre list_offers(). */
function billingview_offer_id(mixed $raw): ?string
{
    return is_string($raw) && preg_match('/^[A-Za-z0-9_-]{1,50}$/', $raw) === 1 ? $raw : null;
}

/** Prix au format français avec sa devise : 9.9 en EUR donne « 9,90 € ». */
function billingview_price(mixed $amount, string $currency = 'EUR'): string
{
    if (!is_numeric($amount)) {
        return '—';
    }
    $symbol = strtoupper($currency) === 'EUR' ? '€' : strtoupper(preg_replace('/[^A-Za-z]/', '', $currency) ?? '');

    return format_number((float) $amount, 2) . "\u{00A0}" . $symbol;
}

/**
 * Offres de list_offers() mises au format de la page, indexées par identifiant.
 * Une ligne sans identifiant valable est ignorée (jamais affichée ni achetable).
 *
 * @return array<string, array{id: string, type: string, label: string, credits: ?int, price_ht: string, price_ttc: string}>
 */
function billingview_offers(array $offers): array
{
    $result = [];
    foreach ($offers as $offer) {
        if (!is_array($offer)) {
            continue;
        }
        $id = billingview_offer_id($offer['id'] ?? null);
        if ($id === null) {
            continue;
        }
        $currency = is_string($offer['currency'] ?? null) ? $offer['currency'] : 'EUR';
        $result[$id] = [
            'id' => $id,
            'type' => ($offer['type'] ?? '') === 'subscription' ? 'subscription' : 'pack',
            'label' => (string) ($offer['label'] ?? $id),
            'credits' => isset($offer['credits']) && is_numeric($offer['credits']) ? (int) $offer['credits'] : null,
            'price_ht' => billingview_price($offer['price_ht'] ?? null, $currency),
            'price_ttc' => billingview_price($offer['price_ttc'] ?? null, $currency),
        ];
    }

    return $result;
}

/** Offres de C (list_offers) au format de la page, ou null si la fonction manque ou échoue. */
function billingview_load_offers(): ?array
{
    if (!function_exists('list_offers')) {
        return null;
    }
    try {
        return billingview_offers(list_offers());
    } catch (Throwable $error) {
        error_log('[tekkos] list_offers : ' . $error->getMessage());

        return null;
    }
}

/**
 * Adresse de facturation saisie : valeurs nettoyées et erreurs par champ (tous obligatoires).
 *
 * @return array{values: array<string, string>, errors: array<string, string>}
 */
function billingview_validate_billing(array $input): array
{
    $values = [];
    $errors = [];
    foreach (BILLING_FIELDS as $key => $field) {
        $raw = $input[$key] ?? '';
        $check = validate_text(is_string($raw) ? $raw : '', $field['max']);
        $values[$key] = $check['value'];
        if ($check['error'] !== null) {
            $errors[$key] = $check['error'];
        }
    }

    return ['values' => $values, 'errors' => $errors];
}

/**
 * Achat de list_purchases() au format de la page. Les clés exactes ne sont pas encore fixées par C :
 * on accepte celles du schéma (type, credits, amount) et celles d'une offre (label, price_ttc).
 */
function billingview_purchase_row(array $row): array
{
    $id = parse_id(is_int($row['id'] ?? null) ? $row['id'] : (string) ($row['id'] ?? ''));
    $currency = is_string($row['currency'] ?? null) ? $row['currency'] : 'EUR';
    $type = ($row['type'] ?? '') === 'subscription' ? 'Abonnement' : 'Pack de crédits';

    return [
        'id' => $id,
        'label' => (string) ($row['label'] ?? $row['offer_label'] ?? $type),
        'credits' => isset($row['credits']) && is_numeric($row['credits']) ? (int) $row['credits'] : null,
        'amount' => billingview_price($row['price_ttc'] ?? $row['amount'] ?? null, $currency),
        'number' => isset($row['invoice_number']) ? (string) $row['invoice_number'] : null,
        'date' => format_date((string) ($row['created_at'] ?? '')),
        'date_iso' => format_iso((string) ($row['created_at'] ?? '')),
    ];
}

/**
 * En-tête Content-Disposition d'un téléchargement : nom ASCII de repli (guillemets et caractères de contrôle
 * retirés) puis nom exact en UTF-8 (RFC 6266 et 5987). Le nom vient de C, jamais du navigateur.
 */
function billingview_content_disposition(string $name, string $disposition = 'attachment'): string
{
    $name = trim((string) preg_replace('/[\x00-\x1F\x7F\/\\\\]+/u', '_', $name));
    if ($name === '' || !mb_check_encoding($name, 'UTF-8')) {
        $name = 'facture';
    }
    $ascii = (string) preg_replace('/[^A-Za-z0-9._ -]/', '_', $name);
    $disposition = $disposition === 'inline' ? 'inline' : 'attachment';

    return $disposition . '; filename="' . $ascii . '"; filename*=UTF-8\'\'' . rawurlencode($name);
}

/** Type MIME d'un fichier renvoyé par C s'il est bien formé, sinon application/octet-stream. */
function billingview_mime(mixed $mime): string
{
    return is_string($mime) && preg_match('#^[a-z]+/[a-z0-9.+-]+$#', $mime) === 1 ? $mime : 'application/octet-stream';
}
