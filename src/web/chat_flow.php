<?php

declare(strict_types=1);

/**
 * Question à l'assistant, commune au formulaire classique (public/chat.php) et au flux SSE (public/chat_stream.php) :
 * validation de la question, limite par utilisateur, et mise en forme des événements du flux (CONTRACTS §5).
 *
 * Le flux appelle chat_answer() de C (C-01) si elle existe, sinon le repli de A (chat_provisoire.php).
 * Rien de la logique de C ici : on relaie ses hooks en événements SSE et on ajoute le type court des documents.
 */

require_once __DIR__ . '/documents_view.php';
require_once __DIR__ . '/validation.php';
require_once __DIR__ . '/rate_limit.php';
require_once __DIR__ . '/sse.php';
require_once __DIR__ . '/chat_provisoire.php';

/** Taille maximale du corps JSON accepté par chat_stream.php (une question de 1 000 caractères tient largement). */
const CHAT_JSON_BODY_MAX = 16384;

/**
 * Question validée : 1 à 1 000 caractères après trim.
 *
 * @return array{value: string, error: ?string}
 */
function chat_validate_question(string $raw): array
{
    $question = validate_text($raw, CHAT_QUESTION_MAX);
    if ($question['error'] !== null && $question['value'] === '') {
        $question['error'] = 'Écrivez votre question.';
    }

    return $question;
}

/**
 * Question envoyée par le navigateur : champ question (formulaire ou multipart), ou {"question": "…"} en JSON.
 * Le corps JSON est lu avec une limite de taille ; tout autre type de valeur donne une chaîne vide.
 */
function chat_question_from_request(): string
{
    $field = post_string('question');
    if ($field !== '') {
        return $field;
    }
    $type = strtolower((string) ($_SERVER['CONTENT_TYPE'] ?? ''));
    if (!str_starts_with($type, 'application/json')) {
        return '';
    }
    $body = file_get_contents('php://input', false, null, 0, CHAT_JSON_BODY_MAX + 1);
    if (!is_string($body) || $body === '' || strlen($body) > CHAT_JSON_BODY_MAX) {
        return '';
    }
    try {
        $data = json_decode($body, true, 4, JSON_THROW_ON_ERROR);
    } catch (JsonException) {
        return '';
    }

    return is_array($data) && is_string($data['question'] ?? null) ? $data['question'] : '';
}

/**
 * Secondes à attendre avant la prochaine question de cet utilisateur, 0 s'il peut la poser (elle est comptée).
 * Même seau pour chat.php et chat_stream.php.
 */
function chat_throttle(int $userId): int
{
    if (!rate_limit_hit('chat', (string) $userId, CHAT_RATE_MAX, CHAT_RATE_WINDOW)) {
        return 0;
    }

    return max(1, rate_limit_wait('chat', (string) $userId, CHAT_RATE_MAX, CHAT_RATE_WINDOW));
}

/**
 * Type MIME de chaque document de l'utilisateur (id => mime), à partir des lignes de list_documents().
 *
 * @return array<int, string>
 */
function chat_mime_by_document(array $documents): array
{
    $map = [];
    foreach ($documents as $doc) {
        $map[(int) $doc['id']] = (string) ($doc['mime_type'] ?? '');
    }

    return $map;
}

/**
 * Ajoute type (pdf, docx, txt) et, s'il manque, mime_type à chaque passage d'une liste top ou sources.
 * Le type vient de mime_type si C le fournit, sinon du document (search() de B ne renvoie pas le MIME, R-B-11).
 *
 * @param array<int, string> $mimeByDocument
 */
/**
 * Champs relayés au navigateur (CONTRACTS §5) : liste blanche, pour qu'un champ de mise au point ajouté par C
 * (prompt, erreur brute du fournisseur) ne parte jamais dans le flux (relecture sécurité, constat S16).
 */
const CHAT_SOURCE_FIELDS = ['n', 'chunk_id', 'document_id', 'title', 'mime_type', 'type', 'position', 'excerpt', 'distance'];
const CHAT_RETRIEVAL_FIELDS = ['k', 'threshold', 'best_distance', 'top', 'field'];
const CHAT_DONE_FIELDS = [
    'status', 'question_id', 'answer', 'ai_available', 'sources', 'best_distance', 'threshold',
    'model', 'provider', 'tokens_in', 'tokens_out', 'cost', 'credits_left', 'latency_ms',
];

/** Garde seulement les clés listées de $data. */
function chat_pick(array $data, array $keys): array
{
    return array_intersect_key($data, array_flip($keys));
}

function chat_with_types(array $items, array $mimeByDocument): array
{
    $out = [];
    foreach ($items as $item) {
        if (!is_array($item)) {
            continue;
        }
        $mime = is_string($item['mime_type'] ?? null) && $item['mime_type'] !== ''
            ? $item['mime_type']
            : ($mimeByDocument[(int) ($item['document_id'] ?? 0)] ?? '');
        $item['mime_type'] = $mime !== '' ? $mime : null;
        $item['type'] = doc_type($mime);
        $out[] = chat_pick($item, CHAT_SOURCE_FIELDS);
    }

    return $out;
}

/** Événement retrieval : charge utile de on_retrieval, avec top[].type. */
function chat_retrieval_event(array $retrieval, array $mimeByDocument): array
{
    $retrieval['top'] = chat_with_types(is_array($retrieval['top'] ?? null) ? $retrieval['top'] : [], $mimeByDocument);

    return chat_pick($retrieval, CHAT_RETRIEVAL_FIELDS);
}

/**
 * Événement retrieval reconstruit à partir du résultat final, si C n'a pas appelé on_retrieval :
 * le client reçoit toujours retrieval avant done ou notfound.
 */
function chat_retrieval_from_result(array $result, array $mimeByDocument): array
{
    $sources = is_array($result['sources'] ?? null) ? $result['sources'] : [];

    return chat_retrieval_event([
        'k' => count($sources),
        'threshold' => $result['threshold'] ?? chatview_threshold(),
        'best_distance' => $result['best_distance'] ?? null,
        'top' => $sources,
    ], $mimeByDocument);
}

/** Événement notfound (CONTRACTS §5) : le top vient de retrieval (les sources du résultat sont vides). */
function chat_notfound_event(array $result, array $retrieval): array
{
    return [
        'question_id' => $result['question_id'] ?? null,
        'best_distance' => $result['best_distance'] ?? ($retrieval['best_distance'] ?? null),
        'threshold' => $result['threshold'] ?? ($retrieval['threshold'] ?? null),
        'top' => $retrieval['top'] ?? [],
    ];
}

/** Événement done : résultat final de chat_answer(), sources typées, et ai_available (false pour le repli). */
function chat_done_event(array $result, array $mimeByDocument, bool $aiAvailable): array
{
    $result['sources'] = chat_with_types(is_array($result['sources'] ?? null) ? $result['sources'] : [], $mimeByDocument);
    $result['ai_available'] = $aiAvailable && ($result['ai_available'] ?? true) !== false;

    return chat_pick($result, CHAT_DONE_FIELDS);
}

/** Données de l'événement incident (bascule de fournisseur), limitées aux trois champs du contrat. */
function chat_incident_event(array $incident): array
{
    $text = static fn (mixed $value): string => is_scalar($value) ? (string) $value : '';

    return ['from' => $text($incident['from'] ?? ''), 'to' => $text($incident['to'] ?? ''), 'reason' => $text($incident['reason'] ?? '')];
}

/**
 * Déroule une question dans le flux SSE déjà ouvert : retrieval, token*, incident*, puis done, notfound ou error.
 * Les exceptions de C (ou de B dans le repli) deviennent un événement error avec un message humain.
 */
function chat_stream_run(int $userId, string $question, array $mimeByDocument): void
{
    $aiAvailable = function_exists('chat_answer');
    $answer = $aiAvailable ? 'chat_answer' : 'chat_provisoire_answer';
    $retrieval = null;

    $hooks = [
        'on_retrieval' => static function (array $payload) use (&$retrieval, $mimeByDocument): void {
            $retrieval = chat_retrieval_event($payload, $mimeByDocument);
            sse_event('retrieval', $retrieval);
        },
        'on_token' => static function (string $text): void {
            if (sse_expired()) {
                // Plus de 90 s : on arrête la génération (C reçoit l'exception) et le client reçoit delai_depasse.
                throw new RuntimeException('delai_depasse');
            }
            if ($text !== '') {
                sse_event('token', ['t' => $text]);
            }
        },
        'on_incident' => static function (array $incident): void {
            sse_event('incident', chat_incident_event($incident));
        },
    ];

    sse_ping_if_due();
    try {
        $result = $answer($userId, $question, $hooks);
    } catch (Throwable $error) {
        $code = exception_code($error);
        error_log('[tekkos] flux de l\'assistant (' . ($code !== '' ? $code : 'inconnu') . ') : ' . $error::class . ' ' . $error->getMessage());
        sse_error($code);

        return;
    }
    if (!is_array($result)) {
        error_log('[tekkos] flux de l\'assistant : résultat inattendu');
        sse_error('reponse_invalide');

        return;
    }

    sse_ping_if_due();
    if ($retrieval === null) {
        $retrieval = chat_retrieval_from_result($result, $mimeByDocument);
        sse_event('retrieval', $retrieval);
    }
    if (($result['status'] ?? '') === 'not_found') {
        sse_event('notfound', chat_notfound_event($result, $retrieval));

        return;
    }
    sse_event('done', chat_done_event($result, $mimeByDocument, $aiAvailable));
}
