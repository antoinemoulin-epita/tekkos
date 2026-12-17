<?php

declare(strict_types=1);

/**
 * Un passage de l'utilisateur, pour la source en 3D (palier 2, M6 ; CONTRACTS §4).
 *
 * GET /source.php?chunk=ID
 * 200 {chunk_id, document_id, title, type, position, text, file_url}
 * 404 {error, message} si le passage n'existe pas ou n'est pas à l'utilisateur (on ne confirme pas qu'il existe).
 * 401 sans session.
 *
 * Appelle get_chunk() de B (R-B-03), qui filtre sur l'utilisateur. Tant qu'elle manque : 501 bientot_disponible
 * pour tout identifiant (la réponse ne dépend donc pas du propriétaire et ne révèle rien) ; le front ouvre alors
 * la source à partir de l'extrait déjà reçu dans l'événement retrieval.
 */

require_once __DIR__ . '/../src/web/bootstrap.php';
require_once __DIR__ . '/../src/web/json.php';
require_once __DIR__ . '/../src/documents.php';
require_once __DIR__ . '/../src/search.php';
require_once __DIR__ . '/../src/web/documents_view.php';

$user = require_login_json();
$userId = (int) $user['id'];

$chunkId = parse_id($_GET['chunk'] ?? null);
if ($chunkId === null) {
    json_error('introuvable', 404);
}

if (!function_exists('get_chunk')) {
    json_response([
        'error' => 'bientot_disponible',
        'message' => "L'ouverture d'un passage sera bientôt disponible. Son extrait reste affiché dans les sources.",
    ], 501);
}

$chunk = get_chunk($userId, $chunkId);
if (!is_array($chunk)) {
    json_error('introuvable', 404);
}

$documentId = (int) $chunk['document_id'];
json_response([
    'chunk_id' => (int) $chunk['chunk_id'],
    'document_id' => $documentId,
    'title' => (string) $chunk['document_title'],
    'type' => doc_type((string) $chunk['mime_type']),
    'position' => (int) $chunk['position'],
    'text' => (string) $chunk['text'],
    'file_url' => '/file.php?' . http_build_query(['doc' => $documentId]),
]);
