<?php

declare(strict_types=1);

/**
 * Statut IA (M9, palier 4) : état des fournisseurs et interrupteur « Simuler une panne du fournisseur principal ».
 *
 * GET  /admin/status.php              page (ou JSON si l'en-tête Accept demande application/json)
 * GET  /admin/status.php?confirm=on   confirmation de la panne simulée (sans JS)
 * POST state=on|off (CSRF)            chaos_set() de C, journal chaos_on ou chaos_off, redirection (ou JSON)
 *
 * JSON : {providers: [{provider, model, ok, latency_ms}] | null, providers_error, chaos: {on, until, available}}.
 * Fonctions de C (CONTRACTS C-05) : ai_status(), chaos_set(), chaos_status() (proposée). Sans elles : « bientôt disponible ».
 * La panne se coupe seule après 10 minutes : c'est C qui gère l'expiration, pas cette page.
 */

require_once __DIR__ . '/../../src/web/bootstrap.php';
require_once __DIR__ . '/../../src/web/json.php';
require_once __DIR__ . '/../../src/web/ai_status_view.php';

statusview_load_c();

// La même adresse sert du HTML ou du JSON selon Accept : un cache ne doit jamais confondre les deux.
header('Vary: Accept');
$wantsJson = statusview_wants_json();

if ($wantsJson) {
    // Un appel JSON du front ne doit pas recevoir une page HTML de connexion ou d'erreur.
    $viewer = current_user();
    if ($viewer === null) {
        json_error('non_connecte', 401);
    }
    if (!is_admin($viewer)) {
        json_response(['error' => 'acces_refuse', 'message' => 'Accès refusé.'], 403);
    }
}
$admin = require_admin();

if (($_SERVER['REQUEST_METHOD'] ?? 'GET') === 'POST') {
    if ($wantsJson && !csrf_valid(csrf_from_request())) {
        json_error('csrf', 419);
    }
    csrf_check();
    $target = statusview_target(post_string('state'));
    if ($target === null) {
        if ($wantsJson) {
            json_response(['error' => 'etat_invalide', 'message' => 'Demande invalide.'], 422);
        }
        abort(404);
    }
    if (!function_exists('chaos_set')) {
        if ($wantsJson) {
            json_response(['error' => 'bientot_disponible', 'message' => 'La simulation de panne sera bientôt disponible.'], 501);
        }
        flash('error', 'La simulation de panne sera bientôt disponible.');
        redirect('/admin/status.php');
    }
    try {
        chaos_set($target);
    } catch (Throwable $error) {
        error_log('Statut IA : échec de chaos_set() : ' . $error->getMessage());
        if ($wantsJson) {
            json_error('erreur', 503);
        }
        flash('error', "La panne simulée n'a pas pu être " . ($target ? 'lancée' : 'arrêtée') . '. Réessayez.');
        redirect('/admin/status.php');
    }
    audit($admin['id'], $target ? 'chaos_on' : 'chaos_off', $target ? ['minutes' => STATUS_CHAOS_MINUTES] : []);
    if ($wantsJson) {
        json_response(statusview_payload());
    }
    flash('success', $target
        ? 'Panne simulée lancée : le fournisseur principal échoue, le secours prend le relais. Elle se coupe seule après ' . STATUS_CHAOS_MINUTES . ' minutes.'
        : 'Panne simulée arrêtée : le fournisseur principal est rétabli.');
    redirect('/admin/status.php');
}

if ($wantsJson) {
    json_response(statusview_payload());
}

$chaos = statusview_chaos();

if (($_GET['confirm'] ?? null) === 'on') {
    if (!$chaos['available']) {
        redirect('/admin/status.php');
    }
    render('pages/admin/status-confirm', [
        'title' => 'Simuler une panne',
        'page' => 'admin',
        // Administration : pleine largeur pour les tableaux et les filtres, sans colonne de lecture (data-stage).
        'stage' => 'center',
        'viewer' => $admin,
    ]);
    exit;
}

render('pages/admin/status', [
    'title' => 'Statut IA',
    'page' => 'admin',
    // Administration : pleine largeur pour les tableaux et les filtres, sans colonne de lecture (data-stage).
    'stage' => 'center',
    'viewer' => $admin,
    'providers' => statusview_providers(),
    'chaos' => $chaos,
]);
