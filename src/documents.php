<?php
require_once __DIR__ . '/embed.php';
require_once __DIR__ . '/extract.php';


function chunk_text(string $text, int $size = 1000, int $overlap = 150): array {
    $text = trim(preg_replace("/[ \t]+/", ' ', str_replace("\r", '', $text)));
    $len = mb_strlen($text);
    $chunks = [];
    $start = 0;
    while ($start < $len) {
        $piece = mb_substr($text, $start, $size);
        if ($start + $size < $len) {
            $cut = max((int) mb_strrpos($piece, "\n"), (int) mb_strrpos($piece, '. '));
            if ($cut > $size * 0.5) {
                $piece = mb_substr($piece, 0, $cut + 1);
            }
        }
        $chunks[] = trim($piece);
        if ($start + mb_strlen($piece) >= $len) {
            break;
        }
        $start += max(1, mb_strlen($piece) - $overlap);
    }
    return array_values(array_filter($chunks, fn($c) => $c !== ''));
}

function ingest_document(int $userId, string $path, string $filename, string $mime, string $title, string $description = ''): int {
    $text = extract_text($path, $mime);
    if (trim($text) === '') {
        throw new RuntimeException('document_vide');
    }
    $chunks = chunk_text($text);
    $vectors = embed($chunks, 'search_document');

    $pdo = db();
    $pdo->beginTransaction();
    try {
        $stmt = $pdo->prepare('INSERT INTO documents (user_id, title, description, filename, mime_type, content) VALUES (?, ?, ?, ?, ?, ?)');
        $stmt->execute([$userId, $title, $description, $filename, $mime, $text]);
        $docId = (int) $pdo->lastInsertId();
        $stmt = $pdo->prepare('INSERT INTO chunks (document_id, user_id, position, text, embedding) VALUES (?, ?, ?, ?, VEC_FromText(?))');
        foreach ($chunks as $i => $chunk) {
            $stmt->execute([$docId, $userId, $i + 1, $chunk, json_encode($vectors[$i])]);
        }
        $pdo->commit();
        return $docId;
    } catch (Throwable $e) {
        $pdo->rollBack();
        throw $e;
    }
}

function list_documents(int $userId): array {
    $stmt = db()->prepare('SELECT id, title, description, filename, mime_type, created_at FROM documents WHERE user_id = ? ORDER BY created_at DESC');
    $stmt->execute([$userId]);
    return $stmt->fetchAll();
}

function update_document(int $userId, int $docId, string $title, string $description): bool {
    $stmt = db()->prepare('UPDATE documents SET title = ?, description = ? WHERE id = ? AND user_id = ?');
    $stmt->execute([$title, $description, $docId, $userId]);
    return $stmt->rowCount() > 0;
}

function delete_document(int $userId, int $docId): bool {
    $stmt = db()->prepare('SELECT filename FROM documents WHERE id = ? AND user_id = ?');
    $stmt->execute([$docId, $userId]);
    $doc = $stmt->fetch();
    if (!$doc) {
        return false;
    }
    db()->prepare('DELETE FROM documents WHERE id = ? AND user_id = ?')->execute([$docId, $userId]);
    @unlink(__DIR__ . '/../storage/' . basename($doc['filename']));
    return true;
}
