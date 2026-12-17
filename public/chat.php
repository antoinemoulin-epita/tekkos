<?php

declare(strict_types=1);

/**
 * Assistant, version de base sans streaming (P0-07).
 *
 * GET  : formulaire de question.
 * POST : CSRF, question de 1 à 1 000 caractères, puis :
 *   - chat_answer() de C si elle existe (CONTRACTS C-01) : réponse, sources, « introuvable », erreurs, crédits ;
 *   - sinon repli annoncé : search_question() de B et affichage des passages sous le seuil RAG_MAX_DISTANCE.
 * Pas de redirection après le POST : la réponse est la page elle-même (CONTRACTS §4).
 * Pas de journal ici : C journalise les requêtes IA.
 */

require_once __DIR__ . '/../src/web/bootstrap.php';
require_once __DIR__ . '/../src/documents.php';
require_once __DIR__ . '/../src/search.php';
require_once __DIR__ . '/../src/web/documents_view.php';

chatview_load_c();

$user = require_login();
$userId = $user['id'];
$documents = doc_list_for_view($userId);

$view = [
    'title' => 'Assistant',
    'page' => 'chat',
    'viewer' => $user,
    'documentCount' => count($documents),
    'aiAvailable' => function_exists('chat_answer'),
    'question' => '',
    'questionError' => null,
    'result' => null,
    'chatError' => null,
    'credits' => null,
];

if (($_SERVER['REQUEST_METHOD'] ?? 'GET') === 'POST') {
    csrf_check();

    $question = validate_text(post_string('question'), CHAT_QUESTION_MAX);
    $view['question'] = $question['value'];
    if ($question['error'] !== null) {
        http_response_code(422);
        $view['questionError'] = $question['value'] === '' ? 'Écrivez votre question.' : $question['error'];
    } elseif ($documents !== [] && rate_limit_hit('chat', (string) $userId, CHAT_RATE_MAX, CHAT_RATE_WINDOW)) {
        http_response_code(429);
        header('Retry-After: ' . rate_limit_wait('chat', (string) $userId, CHAT_RATE_MAX, CHAT_RATE_WINDOW));
        $view['chatError'] = ['message' => human_error('trop_de_questions'), 'noCredits' => false];
    } elseif ($documents !== []) {
        $threshold = chatview_threshold();
        $types = doc_types_by_id($documents);
        try {
            if (function_exists('chat_answer')) {
                $view['result'] = chatview_from_answer(chat_answer($userId, $question['value']), $threshold, $types);
            } else {
                $rows = search_question($userId, $question['value'], chatview_top_k());
                $view['result'] = chatview_from_search($rows, $threshold, $types, $question['value']);
            }
        } catch (Throwable $error) {
            $code = $error instanceof RuntimeException && !$error instanceof PDOException ? $error->getMessage() : '';
            error_log('[tekkos] assistant (' . ($code !== '' ? $code : 'inconnu') . ') : ' . $error::class . ' ' . $error->getMessage());
            $view['chatError'] = ['message' => human_error($code), 'noCredits' => in_array($code, ['quota_epuise', 'credits_insuffisants'], true)];
            http_response_code(in_array($code, ['quota_epuise', 'credits_insuffisants'], true) ? 402 : 503);
        }
    }
}

// Crédits restants : seulement si C fournit get_credit_status() (C-02). Une panne ne bloque pas la page.
if (is_array($view['result']) && $view['result']['credits_left'] !== null) {
    $view['credits'] = $view['result']['credits_left'];
} elseif (function_exists('get_credit_status')) {
    try {
        $status = get_credit_status($userId);
        $view['credits'] = isset($status['credits']) ? (int) $status['credits'] : null;
    } catch (Throwable $error) {
        error_log('[tekkos] get_credit_status : ' . $error->getMessage());
    }
}

render('pages/chat', $view);
