<?php

// Code provisoire de A : à remplacer par chat_answer() de C (C-01)

declare(strict_types=1);

/**
 * Repli du flux de l'assistant tant que chat_answer() d'Isa (CONTRACTS C-01) n'existe pas.
 *
 * Même signature et même forme de résultat que chat_answer(), pour que public/chat_stream.php passe de l'un
 * à l'autre sans changement. Ce repli fait seulement la recherche, avec les fonctions de B :
 * - embed([$question], 'search_query') une seule fois, puis search($userId, $vecteur, 500) ;
 * - top : les K premiers (RAG_TOP_K) ; field : les 500, pour colorer la galaxie ;
 * - aucun appel au LLM, donc aucun texte de réponse : answer vaut '' et ai_available false. Rien n'est inventé.
 * Pas de journal ni de crédit : c'est le travail de C.
 */

require_once __DIR__ . '/documents_view.php';

/** Nombre de passages renvoyés dans field (C-01). */
const CHAT_FIELD_SIZE = 500;

/**
 * Charge utile de on_retrieval (C-01) à partir des lignes de search() de B, triées par distance croissante.
 * Fonction pure : testée sans base ni service d'embeddings.
 * Distances arrondies à 4 décimales partout (top, field, best_distance) : la valeur comparée au seuil est celle
 * qui est affichée.
 *
 * @param list<array> $rows lignes chunk_id, document_id, titre_document, position, texte, distance
 * @param array<int, string> $mimeByDocument type MIME par id de document (search() ne le renvoie pas)
 * @return array{k: int, threshold: float, best_distance: ?float, top: list<array>, field: list<array{0: int, 1: float}>}
 */
function chat_provisoire_retrieval(array $rows, int $k, float $threshold, array $mimeByDocument, string $question): array
{
    $top = [];
    $field = [];
    foreach (array_values($rows) as $index => $row) {
        $chunkId = (int) $row['chunk_id'];
        $distance = round((float) $row['distance'], 4);
        $field[] = [$chunkId, $distance];
        if ($index >= $k) {
            continue;
        }
        $documentId = (int) $row['document_id'];
        $mime = (string) ($mimeByDocument[$documentId] ?? '');
        $top[] = [
            'n' => $index + 1,
            'chunk_id' => $chunkId,
            'document_id' => $documentId,
            'title' => (string) $row['titre_document'],
            'mime_type' => $mime !== '' ? $mime : null,
            'type' => doc_type($mime),
            'position' => (int) $row['position'],
            'excerpt' => chatview_focused_excerpt((string) $row['texte'], $question),
            'distance' => $distance,
        ];
    }

    return [
        'k' => $k,
        'threshold' => $threshold,
        'best_distance' => $field[0][1] ?? null,
        'top' => $top,
        'field' => $field,
    ];
}

/**
 * Résultat final au format de C-01 (plus ai_available) à partir de la charge utile de retrieval.
 * not_found si aucun passage, ou si le meilleur est au-delà du seuil (même règle que celle proposée à C).
 */
function chat_provisoire_result(array $retrieval, int $latencyMs): array
{
    $best = $retrieval['best_distance'];
    $found = $best !== null && $best <= $retrieval['threshold'];

    return [
        'status' => $found ? 'answered' : 'not_found',
        'question_id' => null,
        'answer' => '',
        'ai_available' => false,
        'sources' => $found ? $retrieval['top'] : [],
        'best_distance' => $best,
        'threshold' => $retrieval['threshold'],
        'model' => null,
        'provider' => null,
        'tokens_in' => 0,
        'tokens_out' => 0,
        'cost' => 0,
        'credits_left' => null,
        'latency_ms' => $latencyMs,
    ];
}

/**
 * Remplaçant provisoire de chat_answer() : recherche seule, hooks de C-01 (seul on_retrieval est appelé).
 *
 * @param array{on_retrieval?: callable} $hooks
 * @throws RuntimeException embed_failed_* (embedding de la question)
 */
function chat_provisoire_answer(int $userId, string $question, array $hooks = []): array
{
    $start = microtime(true);
    $vector = embed([$question], 'search_query')[0] ?? null;
    if (!is_array($vector)) {
        throw new RuntimeException('embed_failed_vide');
    }
    $rows = search($userId, $vector, CHAT_FIELD_SIZE);

    $mimeByDocument = [];
    foreach (list_documents($userId) as $doc) {
        $mimeByDocument[(int) $doc['id']] = (string) $doc['mime_type'];
    }
    $retrieval = chat_provisoire_retrieval($rows, chatview_top_k(), chatview_threshold(), $mimeByDocument, $question);
    if (isset($hooks['on_retrieval']) && is_callable($hooks['on_retrieval'])) {
        ($hooks['on_retrieval'])($retrieval);
    }

    return chat_provisoire_result($retrieval, (int) round((microtime(true) - $start) * 1000));
}
