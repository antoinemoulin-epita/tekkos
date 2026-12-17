<?php
require_once __DIR__ . '/embed.php';

function search(int $userId, array $queryVector, ?int $k = null): array {
    $k = $k ?? (int) env('RAG_TOP_K');
    $stmt = db()->prepare(
        'SELECT c.id AS chunk_id, c.document_id, d.title AS titre_document, c.position, c.text AS texte,
                VEC_DISTANCE_COSINE(c.embedding, VEC_FromText(:vec)) AS distance
         FROM chunks c
         JOIN documents d ON d.id = c.document_id
         WHERE c.user_id = :uid
         ORDER BY distance ASC
         LIMIT :k'
    );
    $stmt->bindValue(':vec', json_encode($queryVector));
    $stmt->bindValue(':uid', $userId, PDO::PARAM_INT);
    $stmt->bindValue(':k', $k, PDO::PARAM_INT);
    $stmt->execute();
    return $stmt->fetchAll();
}

function search_question(int $userId, string $question, ?int $k = null): array {
    $vector = embed([$question], 'search_query')[0];
    return search($userId, $vector, $k);
}
