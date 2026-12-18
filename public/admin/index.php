<?php

declare(strict_types=1);

/**
 * Accueil de l'administration (P0-14) : statistiques globales et liens vers les sous-pages.
 *
 * admin_stats() de C (C-04) si elle existe. Sinon, seulement ce que A sait compter sans logique de B ni de C :
 * comptes (SQL de A sur users) et documents (somme des list_documents() de B) ; passages, requêtes IA et coûts
 * sont annoncés « bientôt disponibles ».
 */

require_once __DIR__ . '/../../src/web/bootstrap.php';
require_once __DIR__ . '/../../src/documents.php';
require_once __DIR__ . '/../../src/web/admin.php';

adminview_load_c();

$admin = require_admin();

$stats = null;
if (function_exists('admin_stats')) {
    try {
        $stats = admin_stats();
    } catch (Throwable $error) {
        error_log('[tekkos] admin_stats : ' . $error->getMessage());
    }
}

$users = adminview_user_counts();
$perDay = [];
if (is_array($stats) && is_array($stats['per_day'] ?? null)) {
    foreach ($stats['per_day'] as $day) {
        if (is_array($day)) {
            $perDay[] = [
                'day' => format_date((string) ($day['day'] ?? '')),
                'day_iso' => (string) ($day['day'] ?? ''),
                'ai_requests' => adminview_cell($day['ai_requests'] ?? null),
                'cost' => adminview_cell($day['cost'] ?? null, 4),
            ];
        }
    }
}

render('pages/admin/index', [
    'title' => 'Administration',
    'page' => 'admin',
    // Administration : pleine largeur pour les tableaux et les filtres, sans colonne de lecture (data-stage).
    'stage' => 'center',
    'viewer' => $admin,
    'statsAvailable' => is_array($stats),
    'users' => $users,
    'documents' => is_array($stats) && isset($stats['documents']) ? (int) $stats['documents'] : adminview_document_count(),
    'chunks' => is_array($stats) && isset($stats['chunks']) ? (int) $stats['chunks'] : null,
    'aiRequests' => is_array($stats) && isset($stats['ai_requests']) ? (int) $stats['ai_requests'] : null,
    'costTotal' => is_array($stats) && isset($stats['cost_total']) && is_numeric($stats['cost_total']) ? (float) $stats['cost_total'] : null,
    'perDay' => $perDay,
]);
