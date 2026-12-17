<?php

declare(strict_types=1);

/**
 * Données de la galaxie de l'utilisateur connecté (CONTRACTS §4), lues par front/src/bridge/data.js.
 *
 * GET /galaxy_data.php
 * {version, layout: "constellations", documents: [{id, title, type}], stars: [{chunk_id, document_id, position}]}
 *
 * Une étoile par passage réel. Tant que list_chunk_refs() d'Anna (R-B-01) n'existe pas, « stars » est vide
 * et la galaxie affiche des constellations vides, annoncées comme telles : aucune étoile n'est inventée.
 */

require_once __DIR__ . '/../src/web/bootstrap.php';
require_once __DIR__ . '/../src/web/json.php';
require_once __DIR__ . '/../src/documents.php';
require_once __DIR__ . '/../src/web/documents_view.php';

$user = require_login_json();
$userId = (int) $user['id'];

$documents = [];
foreach (list_documents($userId) as $row) {
    $documents[] = [
        'id' => (int) $row['id'],
        'title' => (string) $row['title'],
        'type' => doc_type((string) $row['mime_type']) ?? 'txt',
    ];
}

$stars = [];
if (function_exists('list_chunk_refs')) {
    foreach (list_chunk_refs($userId) as $ref) {
        $stars[] = [
            'chunk_id' => (int) $ref['chunk_id'],
            'document_id' => (int) $ref['document_id'],
            'position' => (int) $ref['position'],
        ];
    }
}

json_response([
    // Change dès qu'un document ou un passage est ajouté ou retiré : le front peut éviter un recalcul inutile.
    'version' => count($documents) . '-' . count($stars) . '-' . ($documents[0]['id'] ?? 0),
    'layout' => 'constellations',
    'stars_available' => function_exists('list_chunk_refs'),
    'documents' => $documents,
    'stars' => $stars,
]);
