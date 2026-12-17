<?php
require_once __DIR__ . '/db.php';

function embed(array $texts, string $inputType = 'search_document'): array {
    $all = [];
    foreach (array_chunk($texts, 96) as $batch) {
        $ch = curl_init(env('EMBED_API_URL'));
        curl_setopt_array($ch, [
            CURLOPT_POST => true,
            CURLOPT_RETURNTRANSFER => true,
            CURLOPT_TIMEOUT => 30,
            CURLOPT_HTTPHEADER => [
                'Authorization: Bearer ' . env('EMBED_API_KEY'),
                'Content-Type: application/json',
            ],
            CURLOPT_POSTFIELDS => json_encode([
                'model' => env('EMBED_MODEL'),
                'texts' => $batch,
                'input_type' => $inputType,
                'embedding_types' => ['float'],
            ]),
        ]);
        $raw = curl_exec($ch);
        $code = curl_getinfo($ch, CURLINFO_HTTP_CODE);
        curl_close($ch);
        $res = json_decode($raw, true);
        if ($code !== 200 || empty($res['embeddings']['float'])) {
            throw new RuntimeException('embed_failed_' . $code);
        }
        $all = array_merge($all, $res['embeddings']['float']);
    }
    return $all;
}
