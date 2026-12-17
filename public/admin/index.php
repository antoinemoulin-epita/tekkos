<?php

declare(strict_types=1);

/**
 * Accueil de l'administration (réservé au rôle admin ; 403 pour un utilisateur connecté).
 * Page minimale du palier 0, complétée par le prompt 03d (utilisateurs, documents, statistiques, journaux).
 */

require_once __DIR__ . '/../../src/web/bootstrap.php';

$admin = require_admin();

render('pages/admin/index', ['title' => 'Administration', 'page' => 'admin', 'viewer' => $admin]);
