<?php

declare(strict_types=1);

/**
 * Coûts IA (P0-14) : par utilisateur, par modèle ou par jour, filtrés par utilisateur, modèle et période.
 * admin_costs() de C (C-04) ; sans elle, « bientôt disponible ». Filtres validés en liste blanche avant l'appel.
 */

require_once __DIR__ . '/../../src/web/bootstrap.php';
require_once __DIR__ . '/../../src/web/admin.php';

adminview_load_c();

$admin = require_admin();

$filters = adminview_cost_filters($_GET);
$result = adminview_call_list('admin_costs', $filters);

render('pages/admin/costs', [
    'title' => 'Coûts IA',
    'page' => 'admin',
    // Administration : pleine largeur pour les tableaux et les filtres, sans colonne de lecture (data-stage).
    'stage' => 'center',
    'viewer' => $admin,
    'filters' => $filters,
    'result' => $result,
    'userOptions' => adminview_all_user_emails(),
]);
