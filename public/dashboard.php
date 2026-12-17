<?php

declare(strict_types=1);

/**
 * Tableau de bord (palier 0) : bonjour, nombre de documents, liens vers les documents et l'assistant.
 */

require_once __DIR__ . '/../src/web/bootstrap.php';
require_once __DIR__ . '/../src/documents.php';

$user = require_login();

render('pages/dashboard', [
    'title' => 'Tableau de bord',
    'page' => 'dashboard',
    'viewer' => $user,
    'documentCount' => count(list_documents($user['id'])),
]);
