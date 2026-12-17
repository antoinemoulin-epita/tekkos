<?php
require_once __DIR__ . '/../src/documents.php';
require_once __DIR__ . '/../src/api_auth.php';

header('Content-Type: application/json; charset=utf-8');

function json_out($data, int $code = 200): never {
    http_response_code($code);
    echo json_encode($data, JSON_UNESCAPED_UNICODE);
    exit;
}

$userId = api_user();
if (!$userId) {
    json_out(['error' => 'non_autorise'], 401);
}
$method = $_SERVER['REQUEST_METHOD'];
$parts = explode('/', trim($_SERVER['PATH_INFO'] ?? '', '/'));

try {
    if ($method === 'GET' && $parts === ['documents']) {
        json_out(list_documents($userId));
    }
    if ($method === 'DELETE' && $parts[0] === 'documents' && ctype_digit($parts[1] ?? '')) {
        delete_document($userId, (int) $parts[1])
            ? json_out(['ok' => true])
            : json_out(['error' => 'introuvable'], 404);
    }
    if ($method === 'GET' && $parts === ['history']) {
        $stmt = db()->prepare('SELECT id, question, answer, model, tokens_in, tokens_out, cost, created_at FROM ai_requests WHERE user_id = ? ORDER BY created_at DESC');
        $stmt->execute([$userId]);
        json_out($stmt->fetchAll());
    }
    if ($method === 'POST' && $parts === ['documents']) {
        $file = $_FILES['file'] ?? null;
        if (!$file || $file['error'] !== UPLOAD_ERR_OK) {
            json_out(['error' => 'fichier_manquant'], 422);
        }
        if ($file['size'] > 10 * 1024 * 1024) {
            json_out(['error' => 'fichier_trop_gros'], 422);
        }
        $mime = detect_mime($file['tmp_name'], $file['name']);
        if (!in_array($mime, ['text/plain', 'application/pdf', MIME_DOCX], true)) {
            json_out(['error' => 'format_non_supporte'], 422);
        }
        $stored = bin2hex(random_bytes(8)) . '_' . preg_replace('/[^A-Za-z0-9._-]/', '_', basename($file['name']));
        $dest = __DIR__ . '/../storage/' . $stored;
        move_uploaded_file($file['tmp_name'], $dest);
        $title = trim($_POST['title'] ?? '') ?: pathinfo($file['name'], PATHINFO_FILENAME);
        try {
            $id = ingest_document($userId, $dest, $stored, $mime, $title, trim($_POST['description'] ?? ''));
        } catch (Throwable $e) {
            @unlink($dest);
            throw $e;
        }
        json_out(['id' => $id, 'title' => $title], 201);
    }
    json_out(['error' => 'route_inconnue'], 404);
} catch (Throwable $e) {
    error_log('[api] ' . $e->getMessage());
    $known = ['document_vide' => 422, 'format_non_supporte' => 422, 'docx_illisible' => 422];
    $msg = $e->getMessage();
    json_out(['error' => isset($known[$msg]) ? $msg : 'erreur_serveur'], $known[$msg] ?? 500);
}
