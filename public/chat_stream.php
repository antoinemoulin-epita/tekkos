<?php

declare(strict_types=1);

/**
 * Flux SSE de l'assistant (palier 2, M5 ; CONTRACTS §5). Le POST classique de chat.php reste le repli sans JS.
 *
 * POST question (champ de formulaire, ou JSON {"question": "…"}) ; jeton CSRF par en-tête X-CSRF-Token ou champ _csrf.
 *
 * Avant l'ouverture du flux, les refus sont des réponses JSON {error, message} :
 *   401 sans session, 405 hors POST, 419 jeton CSRF, 422 question invalide ou aucun document, 429 trop de questions.
 * Ensuite, text/event-stream : retrieval, puis token et incident éventuels, puis done, notfound ou error.
 *
 * chat_answer() de C (C-01) si elle existe ; sinon repli de A (src/web/chat_provisoire.php) : recherche seule,
 * done avec answer vide et ai_available false. Pas de journal ici : C journalise les requêtes IA.
 */

require_once __DIR__ . '/../src/web/bootstrap.php';
require_once __DIR__ . '/../src/web/json.php';
require_once __DIR__ . '/../src/documents.php';
require_once __DIR__ . '/../src/search.php';
require_once __DIR__ . '/../src/web/chat_flow.php';

chatview_load_c();

$user = require_login_json();
$userId = (int) $user['id'];

if (($_SERVER['REQUEST_METHOD'] ?? 'GET') !== 'POST') {
    header('Allow: POST');
    json_response(['error' => 'methode', 'message' => 'Cette adresse accepte seulement une question envoyée par le formulaire.'], 405);
}
if (!csrf_valid(csrf_from_request())) {
    json_error('csrf', 419);
}

$question = chat_validate_question(chat_question_from_request());
if ($question['error'] !== null) {
    json_response(['error' => 'question_invalide', 'message' => $question['error']], 422);
}

$documents = list_documents($userId);
if ($documents === []) {
    json_error('aucun_document', 422);
}

$wait = chat_throttle($userId);
if ($wait > 0) {
    header('Retry-After: ' . $wait);
    json_error('trop_de_questions', 429);
}
if (!concurrency_slot('chat', $userId)) {
    json_error('requete_en_cours', 429);
}

// En-têtes SSE, session libérée (session_write_close), tampons vidés : à partir d'ici, tout part en événements.
sse_open();
chat_stream_run($userId, $question['value'], chat_mime_by_document($documents));
