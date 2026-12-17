<?php
require_once __DIR__ . '/db.php';

function create_api_token(int $userId): string {
    $token = bin2hex(random_bytes(32));
    db()->prepare('INSERT INTO api_tokens (user_id, token_hash) VALUES (?, ?)')->execute([$userId, hash('sha256', $token)]);
    return $token;
}

function bearer_token(): ?string {
    $h = $_SERVER['HTTP_AUTHORIZATION'] ?? $_SERVER['REDIRECT_HTTP_AUTHORIZATION'] ?? '';
    return preg_match('/^Bearer\s+(\S+)$/i', $h, $m) ? $m[1] : null;
}

function api_user(): ?int {
    $token = bearer_token();
    if (!$token) {
        return null;
    }
    $stmt = db()->prepare('SELECT t.user_id FROM api_tokens t JOIN users u ON u.id = t.user_id WHERE t.token_hash = ? AND u.is_active = 1');
    $stmt->execute([hash('sha256', $token)]);
    $id = $stmt->fetchColumn();
    return $id ? (int) $id : null;
}
