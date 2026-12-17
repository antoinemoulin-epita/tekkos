<?php

declare(strict_types=1);

/**
 * Crédits (P0-13) : solde, requêtes gratuites restantes, abonnement, offres et achat simulé.
 *
 * GET  /credits.php               état des crédits et offres
 * GET  /credits.php?offer=ID      confirmation de l'achat avec l'adresse de facturation (sans JS)
 * POST action=purchase (CSRF)     purchase_offer() de C, puis redirection vers l'historique des achats
 *
 * Tout vient de C (CONTRACTS C-02) : get_credit_status, list_offers, purchase_offer. Une fonction absente
 * donne un état « bientôt disponible », jamais une erreur. Pas de journal « purchase » ici : C enregistre l'achat
 * et ne peut pas encore être vérifié (risque de double journal) ; à ajouter si Isa confirme qu'elle ne le fait pas.
 */

require_once __DIR__ . '/../src/web/bootstrap.php';
require_once __DIR__ . '/../src/web/billing_view.php';

billingview_load_c();

$user = require_login();
$userId = $user['id'];

$offers = billingview_load_offers();
$canBuy = $offers !== null && function_exists('purchase_offer');

/** Affiche la confirmation d'achat d'une offre (GET, ou POST refusé avec ses erreurs). */
$renderConfirm = static function (array $offer, array $billing, array $fieldErrors, ?string $error) use ($user): never {
    render('pages/credits-confirm', [
        'title' => 'Confirmer l\'achat',
        'page' => 'credits',
        'viewer' => $user,
        'offer' => $offer,
        'billing' => $billing,
        'fieldErrors' => $fieldErrors,
        'purchaseError' => $error,
    ]);
    exit;
};

if (($_SERVER['REQUEST_METHOD'] ?? 'GET') === 'POST') {
    csrf_check();
    if (post_string('action') !== 'purchase' || !$canBuy) {
        abort(404);
    }
    $offerId = billingview_offer_id(post_string('offer'));
    $offer = $offerId === null ? null : ($offers[$offerId] ?? null);
    if ($offer === null) {
        flash('error', human_error('offre_inconnue'));
        redirect('/credits.php');
    }

    $billing = billingview_validate_billing($_POST);
    if ($billing['errors'] !== []) {
        http_response_code(422);
        $renderConfirm($offer, $billing['values'], $billing['errors'], null);
    }

    try {
        $result = purchase_offer($userId, $offer['id'], $billing['values']);
    } catch (Throwable $error) {
        $code = $error instanceof RuntimeException && !$error instanceof PDOException ? $error->getMessage() : '';
        error_log('[tekkos] achat refusé (' . ($code !== '' ? $code : 'inconnu') . ') : ' . $error::class . ' ' . $error->getMessage());
        http_response_code(422);
        $renderConfirm($offer, $billing['values'], [], human_error($code));
    }

    $added = isset($result['credits_added']) && is_numeric($result['credits_added']) ? (int) $result['credits_added'] : null;
    flash('success', 'Achat simulé confirmé : « ' . $offer['label'] . ' ».' . ($added !== null ? ' ' . format_number($added) . ' crédits ajoutés.' : ''));
    redirect('/purchases.php');
}

if (array_key_exists('offer', $_GET)) {
    $offerId = billingview_offer_id($_GET['offer']);
    $offer = ($canBuy && $offerId !== null) ? ($offers[$offerId] ?? null) : null;
    if ($offer === null) {
        abort(404);
    }
    $renderConfirm($offer, array_fill_keys(array_keys(BILLING_FIELDS), ''), [], null);
}

$status = null;
if (function_exists('get_credit_status')) {
    try {
        $raw = get_credit_status($userId);
        $subscription = is_array($raw['subscription'] ?? null) ? $raw['subscription'] : null;
        $status = [
            'credits' => isset($raw['credits']) ? (int) $raw['credits'] : null,
            'free_left' => isset($raw['free_left']) ? (int) $raw['free_left'] : null,
            'subscription' => $subscription === null ? null : [
                'plan' => (string) ($subscription['plan'] ?? ''),
                'until' => format_date((string) ($subscription['until'] ?? '')),
                'until_iso' => format_iso((string) ($subscription['until'] ?? '')),
            ],
        ];
    } catch (Throwable $error) {
        error_log('[tekkos] get_credit_status : ' . $error->getMessage());
    }
}

render('pages/credits', [
    'title' => 'Crédits',
    'page' => 'credits',
    'viewer' => $user,
    'status' => $status,
    'statusAvailable' => function_exists('get_credit_status'),
    'offers' => $offers,
    'canBuy' => $canBuy,
]);
