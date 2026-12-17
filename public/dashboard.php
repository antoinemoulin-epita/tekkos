<?php

declare(strict_types=1);

/**
 * Tableau de bord (minimal au palier 0) : bonjour et liens vers les documents et l'assistant.
 */

require_once __DIR__ . '/../src/web/bootstrap.php';

$user = require_login();

render('pages/dashboard', ['title' => 'Tableau de bord', 'page' => 'dashboard', 'viewer' => $user]);
