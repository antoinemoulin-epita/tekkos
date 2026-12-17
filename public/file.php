<?php

declare(strict_types=1);

/**
 * Fichier original d'un document de l'utilisateur (palier 2, M6 ; CONTRACTS §4) : lien « Ouvrir le document »
 * et page PDF rendue par PDF.js.
 *
 * GET /file.php?doc=ID
 * Fichier servi en ligne (type MIME de la base, nosniff, Cache-Control private) ; 404 si le document n'existe pas,
 * n'est pas à l'utilisateur ou manque sur le disque. Sans session : redirection vers la connexion (lien ouvert
 * dans le navigateur).
 *
 * Appelle get_document_file() de B (R-B-04) ; tant qu'elle manque, repli de A (src/web/file_provisoire.php).
 * Lecture seule : pas de CSRF ni de journal.
 */

require_once __DIR__ . '/../src/web/bootstrap.php';
require_once __DIR__ . '/../src/documents.php';
require_once __DIR__ . '/../src/web/files.php';
require_once __DIR__ . '/../src/web/file_provisoire.php';

$user = require_login();
$userId = (int) $user['id'];

$docId = parse_id($_GET['doc'] ?? null);
if ($docId === null) {
    abort(404);
}

$file = function_exists('get_document_file') ? get_document_file($userId, $docId) : file_provisoire($userId, $docId);
if (!is_array($file)) {
    abort(404);
}

file_send($file);
