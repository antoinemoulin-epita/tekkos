<?php

declare(strict_types=1);

/**
 * Aides des pages Documents et Assistant (P0-06, P0-07) : type de document, erreurs de dépôt,
 * chargement des fonctions de B et C, mise en forme des passages et des réponses.
 *
 * Aucune logique de B ni de C ici : on lit et on met en forme ce que leurs fonctions renvoient.
 * Les noms commencent par doc_ ou chatview_ pour ne jamais entrer en collision avec une fonction de B ou C.
 */

require_once __DIR__ . '/config.php';
require_once __DIR__ . '/errors.php';
require_once __DIR__ . '/view.php';
require_once __DIR__ . '/format.php';

/** Types de documents acceptés : type court (aussi extension du fichier stocké), MIME, étiquette. */
const DOC_TYPES = [
    'pdf' => ['mime' => 'application/pdf', 'label' => 'PDF'],
    'docx' => ['mime' => 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', 'label' => 'DOCX'],
    'txt' => ['mime' => 'text/plain', 'label' => 'TXT'],
];

/** Taille maximale d'un fichier déposé (10 Mo, cahier §6). */
const DOC_MAX_BYTES = 10 * 1024 * 1024;

const DOC_TITLE_MAX = 255;
const DOC_DESCRIPTION_MAX = 2000;
const CHAT_QUESTION_MAX = 1000;
const CHAT_EXCERPT_MAX = 300;

/**
 * Limites par utilisateur (relecture sécurité, constat S6) : chaque question et chaque dépôt appellent le service
 * d'embeddings, dont le quota est partagé par tout le site. Un seul compte ne doit pas pouvoir l'épuiser.
 */
const CHAT_RATE_MAX = 20;
const CHAT_RATE_WINDOW = 300;
const UPLOAD_RATE_MAX = 30;
const UPLOAD_RATE_WINDOW = 3600;

/** Type court (pdf, docx, txt) d'un type MIME, ou null s'il n'est pas accepté. */
function doc_type(string $mime): ?string
{
    $mime = strtolower(trim($mime));
    foreach (DOC_TYPES as $type => $info) {
        if ($info['mime'] === $mime) {
            return $type;
        }
    }

    return null;
}

/** Étiquette affichée d'un type (« PDF ») ; type inconnu : « Fichier ». */
function doc_type_label(?string $type): string
{
    return $type !== null && isset(DOC_TYPES[$type]) ? DOC_TYPES[$type]['label'] : 'Fichier';
}

/** Message humain d'un code d'erreur de dépôt (CONTRACTS §7). */
function doc_error_message(string $code): string
{
    return human_error($code);
}

/**
 * Charge un fichier optionnel de B ou de C (src/upload.php, src/ai/*.php…) s'il existe.
 * Les motifs sont écrits dans le code, jamais reçus du navigateur. Un fichier absent n'est pas une erreur :
 * la page affiche alors un état « bientôt disponible ».
 */
function doc_require_optional(string ...$patterns): void
{
    foreach ($patterns as $pattern) {
        $files = glob(__DIR__ . '/../' . $pattern) ?: [];
        sort($files);
        foreach ($files as $file) {
            require_once $file;
        }
    }
}

/** Fonctions de C utilisées par l'assistant (C-01, C-02), si leurs fichiers existent. */
function chatview_load_c(): void
{
    if (!function_exists('chat_answer') || !function_exists('get_credit_status')) {
        doc_require_optional('ai/*.php', 'chat*.php', 'credits*.php');
    }
}

/**
 * Taille en octets d'une valeur de php.ini (« 14M », « 512K », « 1G ») ; 0 si elle est vide ou nulle.
 */
function doc_ini_bytes(string $value): int
{
    $value = trim($value);
    if ($value === '' || preg_match('/^(\d+)\s*([kmg]?)$/i', $value, $match) !== 1) {
        return 0;
    }
    $bytes = (int) $match[1];

    return match (strtolower($match[2])) {
        'g' => $bytes * 1024 ** 3,
        'm' => $bytes * 1024 ** 2,
        'k' => $bytes * 1024,
        default => $bytes,
    };
}

/**
 * Vrai si le corps du POST dépassait post_max_size : PHP a alors vidé $_POST et $_FILES, jeton CSRF compris.
 * Sans ce test, un fichier de 20 Mo afficherait « Votre session a expiré » au lieu de « Ce fichier dépasse 10 Mo ».
 */
function doc_post_too_large(): bool
{
    $length = (int) ($_SERVER['CONTENT_LENGTH'] ?? 0);
    $limit = doc_ini_bytes((string) ini_get('post_max_size'));

    return $limit > 0 && $length > $limit && $_POST === [] && $_FILES === [];
}

/** Titre par défaut : nom du fichier d'origine sans extension, nettoyé et limité à 255 caractères. */
function doc_default_title(string $originalName): string
{
    $name = basename(str_replace('\\', '/', $originalName));
    $name = pathinfo($name, PATHINFO_FILENAME);
    $name = trim((string) preg_replace('/[\x00-\x1F\x7F]+/u', ' ', $name));
    if (!mb_check_encoding($name, 'UTF-8') || $name === '') {
        return 'Document sans titre';
    }

    return mb_substr($name, 0, DOC_TITLE_MAX);
}

/**
 * Documents de l'utilisateur prêts à afficher : list_documents() de B, plus le type, l'étiquette et la date française.
 * chunk_count vaut null tant que list_documents() ne renvoie pas le nombre de passages (R-B-14) : jamais de nombre inventé.
 *
 * @return list<array{id: int, title: string, description: string, type: ?string, type_label: string, chunk_count: ?int, created_at: string, date: string, date_iso: string}>
 */
function doc_list_for_view(int $userId): array
{
    $rows = [];
    foreach (list_documents($userId) as $row) {
        $type = doc_type((string) ($row['mime_type'] ?? ''));
        $rows[] = [
            'id' => (int) $row['id'],
            'title' => (string) $row['title'],
            'description' => (string) ($row['description'] ?? ''),
            'type' => $type,
            'type_label' => doc_type_label($type),
            'chunk_count' => isset($row['chunk_count']) ? (int) $row['chunk_count'] : null,
            'created_at' => (string) $row['created_at'],
            'date' => format_date((string) $row['created_at']),
            'date_iso' => format_iso((string) $row['created_at']),
        ];
    }

    return $rows;
}

/**
 * Un document de l'utilisateur, ou null s'il n'existe pas ou appartient à quelqu'un d'autre.
 * B ne fournit pas de get_document() : on cherche dans list_documents(), filtrée par user_id côté B.
 */
function doc_find_for_user(int $userId, int $docId): ?array
{
    foreach (doc_list_for_view($userId) as $doc) {
        if ($doc['id'] === $docId) {
            return $doc;
        }
    }

    return null;
}

/** Seuil « introuvable » (RAG_MAX_DISTANCE, 0,50 par défaut). Valeur absurde : 0,50. */
function chatview_threshold(): float
{
    $value = filter_var(config_string('RAG_MAX_DISTANCE', '0.50'), FILTER_VALIDATE_FLOAT);

    return is_float($value) && $value > 0 && $value <= 2 ? $value : 0.50;
}

/** Nombre de passages cherchés (RAG_TOP_K, 5 par défaut, entre 1 et 20). */
function chatview_top_k(): int
{
    return max(1, min(20, config_int('RAG_TOP_K', 5)));
}

/** Extrait d'un passage : espaces regroupés, 300 caractères au plus, points de suspension si coupé. */
function chatview_excerpt(string $text, int $max = CHAT_EXCERPT_MAX): string
{
    $text = trim((string) preg_replace('/\s+/u', ' ', $text));
    if (mb_strlen($text) <= $max) {
        return $text;
    }

    return rtrim(mb_substr($text, 0, $max - 1)) . '…';
}

/**
 * Extrait de 300 caractères centré sur la partie du passage qui contient le plus de mots de la question.
 * Un passage fait environ 1 000 caractères : son début ne contient pas toujours la phrase utile.
 * Mots comparés sur leurs 6 premières lettres (« remboursé » et « remboursement »), sans les mots de moins de 4 lettres.
 * Mise en forme seulement : l'ordre et le choix des passages restent ceux de la recherche de B.
 */
function chatview_focused_excerpt(string $text, string $question, int $max = CHAT_EXCERPT_MAX): string
{
    $text = trim((string) preg_replace('/\s+/u', ' ', $text));
    $length = mb_strlen($text);
    if ($length <= $max) {
        return $text;
    }
    preg_match_all('/\p{L}{4,}/u', mb_strtolower($question), $matches);
    $stems = array_values(array_unique(array_map(static fn (string $w): string => mb_substr($w, 0, 6), $matches[0])));
    $lower = mb_strtolower($text);

    $bestStart = 0;
    $bestScore = 0;
    foreach ($stems as $stem) {
        $offset = 0;
        while (($pos = mb_strpos($lower, $stem, $offset)) !== false) {
            $start = max(0, min($pos - 40, $length - $max));
            $window = mb_substr($lower, $start, $max);
            $score = count(array_filter($stems, static fn (string $s): bool => str_contains($window, $s)));
            if ($score > $bestScore) {
                [$bestScore, $bestStart] = [$score, $start];
            }
            $offset = $pos + 1;
        }
    }
    if ($bestStart === 0) {
        return chatview_excerpt($text, $max);
    }
    // Début de l'extrait recalé sur le mot suivant, pour ne pas couper un mot en deux.
    $space = mb_strpos($text, ' ', $bestStart);
    $start = $space !== false && $space - $bestStart < 20 ? $space + 1 : $bestStart;

    return '…' . chatview_excerpt(mb_substr($text, $start), $max - 1);
}

/**
 * Résultat du repli (sans chat_answer de C) à partir des lignes de search_question() de B.
 * Seuls les passages sous le seuil sont montrés ; si aucun ne l'est, état « introuvable ».
 *
 * @param list<array> $rows lignes chunk_id, document_id, titre_document, position, texte, distance
 * @param array<int, ?string> $typesByDocument type court par id de document (search() ne renvoie pas le MIME)
 * @param string $question sert seulement à choisir la partie du passage montrée en extrait
 */
function chatview_from_search(array $rows, float $threshold, array $typesByDocument = [], string $question = ''): array
{
    $sources = [];
    $best = null;
    foreach ($rows as $row) {
        $distance = (float) $row['distance'];
        $best = $best === null ? $distance : min($best, $distance);
        if ($distance > $threshold) {
            continue;
        }
        $documentId = (int) $row['document_id'];
        $sources[] = [
            'n' => count($sources) + 1,
            'document_id' => $documentId,
            'title' => (string) $row['titre_document'],
            'type' => $typesByDocument[$documentId] ?? null,
            'position' => (int) $row['position'],
            'excerpt' => chatview_focused_excerpt((string) $row['texte'], $question),
            'distance' => $distance,
        ];
    }

    return [
        'mode' => 'passages',
        'status' => $sources === [] ? 'not_found' : 'passages',
        'answer_html' => null,
        'sources' => $sources,
        'best_distance' => $best,
        'threshold' => $threshold,
        'credits_left' => null,
    ];
}

/**
 * Résultat de chat_answer() de C (CONTRACTS C-01) mis au format de la page.
 *
 * @param array<int, ?string> $typesByDocument repli si C ne fournit pas encore mime_type
 */
function chatview_from_answer(array $result, float $threshold, array $typesByDocument = []): array
{
    $sources = [];
    foreach (($result['sources'] ?? []) as $index => $source) {
        $documentId = (int) ($source['document_id'] ?? 0);
        $type = isset($source['mime_type']) ? doc_type((string) $source['mime_type']) : null;
        $sources[] = [
            'n' => (int) ($source['n'] ?? $index + 1),
            'document_id' => $documentId,
            'title' => (string) ($source['title'] ?? ''),
            'type' => $type ?? ($typesByDocument[$documentId] ?? null),
            'position' => (int) ($source['position'] ?? 0),
            'excerpt' => chatview_excerpt((string) ($source['excerpt'] ?? '')),
            'distance' => (float) ($source['distance'] ?? 0),
        ];
    }
    $status = ($result['status'] ?? '') === 'not_found' ? 'not_found' : 'answered';

    return [
        'mode' => 'answer',
        'status' => $status,
        'answer_html' => $status === 'answered' ? chatview_cite_html((string) ($result['answer'] ?? ''), array_column($sources, 'n')) : null,
        'sources' => $status === 'answered' ? $sources : [],
        'best_distance' => isset($result['best_distance']) ? (float) $result['best_distance'] : null,
        'threshold' => isset($result['threshold']) ? (float) $result['threshold'] : $threshold,
        'credits_left' => isset($result['credits_left']) ? (int) $result['credits_left'] : null,
    ];
}

/**
 * Réponse du modèle en HTML sûr : tout le texte est échappé, puis chaque marqueur [n] qui désigne
 * une source existante devient un lien vers #source-n. Un marqueur sans source reste du texte.
 * L'échappement ne touche ni les crochets ni les chiffres : le remplacement après e() est sans risque.
 *
 * @param list<int> $sourceNumbers numéros des sources affichées
 */
function chatview_cite_html(string $answer, array $sourceNumbers): string
{
    $known = array_fill_keys($sourceNumbers, true);

    return (string) preg_replace_callback(
        '/\[(\d{1,2})\]/',
        static function (array $match) use ($known): string {
            $n = (int) $match[1];
            if (!isset($known[$n])) {
                return $match[0];
            }

            return '<a href="#source-' . $n . '" class="citation" aria-label="Source ' . $n . '">[' . $n . ']</a>';
        },
        e($answer)
    );
}

/** Type court de chaque document de l'utilisateur (id => pdf|docx|txt|null), pour l'icône des sources. */
function doc_types_by_id(array $documents): array
{
    return array_column($documents, 'type', 'id');
}
