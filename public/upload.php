<?php

declare(strict_types=1);

/**
 * Dépôt d'un document par XHR (palier 2, M4 ; CONTRACTS §4). Le formulaire de documents.php reste le repli sans JS.
 *
 * POST multipart : file, title (facultatif), description (facultative) ; jeton CSRF par en-tête X-CSRF-Token ou champ _csrf.
 * 201 {document: {id, title, type, created_at}, chunk_count, chunks: [{chunk_id, position}]}
 * Erreurs en JSON {error, message} (message humain, CONTRACTS §7) :
 *   401 sans session, 405 hors POST, 413 fichier trop gros, 419 jeton CSRF, 422 champ ou fichier refusé,
 *   429 trop de dépôts, 503 service d'embeddings ou stockage indisponible.
 *
 * chunk_count et chunks viennent de list_chunk_refs() de B (R-B-01). Tant qu'elle manque : chunk_count vaut null
 * et chunks est vide. Aucun nombre de passages n'est inventé (le front affiche alors « Document ajouté »).
 */

require_once __DIR__ . '/../src/web/bootstrap.php';
require_once __DIR__ . '/../src/web/json.php';
require_once __DIR__ . '/../src/documents.php';
require_once __DIR__ . '/../src/web/upload_flow.php';

doc_require_optional('upload.php');

$user = require_login_json();
$userId = (int) $user['id'];

if (($_SERVER['REQUEST_METHOD'] ?? 'GET') !== 'POST') {
    header('Allow: POST');
    json_response(['error' => 'methode', 'message' => 'Cette adresse accepte seulement un envoi de fichier.'], 405);
}

// Corps trop gros : PHP a vidé $_POST et $_FILES. Rien n'est modifié, donc la réponse ne dépend pas du jeton.
if (doc_post_too_large()) {
    json_error('fichier_trop_gros', 413);
}
if (!csrf_valid(csrf_from_request())) {
    json_error('csrf', 419);
}

$title = validate_text(post_string('title'), DOC_TITLE_MAX, false);
$description = validate_text(post_string('description'), DOC_DESCRIPTION_MAX, false);
$fieldError = $title['error'] ?? $description['error'];
if ($fieldError !== null) {
    json_response([
        'error' => 'champ_invalide',
        'message' => $fieldError,
        'fields' => array_filter(['title' => $title['error'], 'description' => $description['error']]),
    ], 422);
}

$wait = doc_upload_throttle($userId);
if ($wait > 0) {
    header('Retry-After: ' . $wait);
    json_error('trop_de_depots', 429);
}
if (!concurrency_slot('upload', $userId)) {
    json_error('depot_en_cours', 429);
}

try {
    $stored = doc_ingest_upload($userId, $_FILES['file'] ?? null, $title['value'], $description['value']);
} catch (RuntimeException $error) {
    json_error($error->getMessage(), doc_upload_status($error->getMessage()));
}

$doc = doc_find_for_user($userId, $stored['id']);

$chunkCount = null;
$chunks = [];
if (function_exists('list_chunk_refs')) {
    foreach (list_chunk_refs($userId, $stored['id']) as $ref) {
        $chunks[] = ['chunk_id' => (int) $ref['chunk_id'], 'position' => (int) $ref['position']];
    }
    $chunkCount = count($chunks);
}

json_response([
    'document' => [
        'id' => $stored['id'],
        'title' => $doc['title'] ?? $stored['title'],
        'type' => doc_type($stored['mime']),
        'created_at' => $doc['date_iso'] ?? null,
    ],
    'chunk_count' => $chunkCount,
    'chunks' => $chunks,
], 201);
