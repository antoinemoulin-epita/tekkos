<?php

declare(strict_types=1);

/**
 * Journaux (P0-14) : actions enregistrées, filtrées par utilisateur, action et période.
 * admin_logs() de C (C-04) ; sans elle, « bientôt disponible ». Filtres validés en liste blanche avant l'appel.
 */

require_once __DIR__ . '/../../src/web/bootstrap.php';
require_once __DIR__ . '/../../src/web/admin.php';

adminview_load_c();

$admin = require_admin();

$filters = adminview_log_filters($_GET);
$result = adminview_call_list('admin_logs', $filters);

render('pages/admin/logs', [
    'title' => 'Journaux',
    'page' => 'admin',
    // Administration : pleine largeur pour les tableaux et les filtres, sans colonne de lecture (data-stage).
    'stage' => 'center',
    'viewer' => $admin,
    'filters' => $filters,
    'result' => $result,
    'userOptions' => adminview_all_user_emails(),
]);
