<?php

/**
 * Faux serveur d'embeddings, pour le développement local seulement (service fake-embed de
 * infra/dev/compose.yaml, lancé par « php -S 0.0.0.0:8000 index.php »).
 *
 * Pourquoi : le compte Cohere est limité à 1 000 appels par mois, et les tests de bout en bout
 * déposent et interrogent des documents à chaque lancement. Ce serveur répond au même format
 * que l'API Cohere v2 (POST /v2/embed), sans coût ni réseau. La production utilise Cohere
 * (embed-multilingual-v3.0) : ce fichier n'y est jamais servi.
 *
 * Requête : {"model", "texts": [...], "input_type", "embedding_types": ["float"]}
 * Réponse  : {"id", "texts", "embeddings": {"float": [[1024 nombres], ...]}, "meta"}
 *
 * Les vecteurs ne comprennent pas le sens. Ils sont calculés par hachage des mots : minuscules,
 * accents retirés, mots de moins de 3 lettres et mots vides ignorés, plus quelques bigrammes de
 * caractères (poids faible) pour rapprocher « facture » et « factures ». Deux textes qui
 * partagent des mots sont proches en distance cosinus ; deux textes sans mot commun sont à
 * environ 0,65. Cette distance de fond vient d'une composante commune à tous les vecteurs,
 * comme avec les vrais embeddings où deux textes quelconques ne sont jamais opposés ; elle
 * ramène les distances dans une plage proche de celle de Cohere sans changer l'ordre des
 * résultats. Les valeurs restent indicatives : le seuil « introuvable » (RAG_MAX_DISTANCE)
 * se règle avec Cohere, pas avec ce serveur.
 */

declare(strict_types=1);

const DIM = 1024;
const MAX_TEXTS = 96;          // limite de Cohere par appel
const WORD_WEIGHT = 1.0;
const BIGRAM_WEIGHT = 0.15;
const COMMON_WEIGHT = 0.735;   // composante commune : distance de fond 1 / (1 + 0,735²) ≈ 0,65

const ACCENTS = [
    'à' => 'a', 'â' => 'a', 'ä' => 'a', 'á' => 'a', 'ã' => 'a', 'å' => 'a',
    'ç' => 'c', 'é' => 'e', 'è' => 'e', 'ê' => 'e', 'ë' => 'e',
    'í' => 'i', 'ì' => 'i', 'î' => 'i', 'ï' => 'i', 'ñ' => 'n',
    'ó' => 'o', 'ò' => 'o', 'ô' => 'o', 'ö' => 'o', 'õ' => 'o',
    'ú' => 'u', 'ù' => 'u', 'û' => 'u', 'ü' => 'u', 'ý' => 'y', 'ÿ' => 'y',
    'œ' => 'oe', 'æ' => 'ae', 'ß' => 'ss',
];

// Mots vides de 3 lettres ou plus (français et anglais) : partagés par presque tous les textes,
// ils rapprocheraient des passages sans rapport.
const STOP_WORDS = [
    'les', 'des', 'une', 'est', 'sont', 'que', 'qui', 'quoi', 'dans', 'pour', 'par', 'sur', 'avec',
    'sans', 'pas', 'plus', 'moins', 'son', 'ses', 'leur', 'leurs', 'aux', 'ont', 'cet', 'cette',
    'ces', 'mais', 'donc', 'car', 'comme', 'tout', 'tous', 'toute', 'toutes', 'nous', 'vous', 'ils',
    'elle', 'elles', 'lui', 'eux', 'notre', 'votre', 'nos', 'vos', 'mon', 'ton', 'mes', 'tes', 'ete',
    'etre', 'avoir', 'fait', 'faire', 'peut', 'quel', 'quelle', 'quels', 'quelles', 'dont', 'entre',
    'aussi', 'tres', 'bien', 'encore', 'alors', 'ainsi', 'chez', 'vers', 'selon', 'apres', 'avant',
    'the', 'and', 'for', 'are', 'with', 'this', 'that', 'from', 'what', 'which', 'was', 'were', 'has',
    'have', 'not', 'but', 'you', 'your', 'our', 'its',
];

/** Réponse JSON et fin du script. */
function respond(int $status, array $body): never
{
    http_response_code($status);
    header('Content-Type: application/json');
    echo json_encode($body, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    exit;
}

/** Caractéristiques pondérées d'un texte : mots et bigrammes de caractères. */
function text_features(string $text): array
{
    static $stopWords = null;
    $stopWords ??= array_flip(STOP_WORDS);

    $normalized = strtr(mb_strtolower($text, 'UTF-8'), ACCENTS);
    $words = preg_split('/[^a-z0-9]+/', $normalized, -1, PREG_SPLIT_NO_EMPTY) ?: [];

    $counts = [];
    $bigrams = [];
    foreach ($words as $word) {
        if (strlen($word) < 3 || isset($stopWords[$word])) {
            continue;
        }
        $counts['w:' . $word] = ($counts['w:' . $word] ?? 0) + 1;
        $padded = '_' . $word . '_';
        for ($i = 0, $n = strlen($padded) - 1; $i < $n; $i++) {
            $bigrams['b:' . substr($padded, $i, 2)] = true;
        }
    }

    // Poids sous-linéaire : un mot répété dix fois ne compte pas dix fois plus
    $features = [];
    foreach ($counts as $key => $count) {
        $features[$key] = WORD_WEIGHT * (1.0 + log($count));
    }
    foreach ($bigrams as $key => $_) {
        $features[$key] = BIGRAM_WEIGHT;
    }

    // Texte sans mot utile : on hache le texte entier, pour garder un vecteur déterministe
    if ($features === []) {
        $features['t:' . trim($normalized)] = WORD_WEIGHT;
    }

    return $features;
}

/** Vecteur normalisé de DIM nombres. La dimension 0 porte la composante commune. */
function embed_text(string $text): array
{
    $bag = array_fill(0, DIM, 0.0);
    foreach (text_features($text) as $feature => $weight) {
        $hash = crc32($feature);
        $index = 1 + ($hash % (DIM - 1));
        $sign = (($hash >> 16) & 1) === 1 ? 1.0 : -1.0;
        $bag[$index] += $sign * $weight;
    }

    // Sac de mots ramené à la longueur 1, puis composante commune, puis normalisation finale
    $bagNorm = sqrt(array_sum(array_map(fn (float $x): float => $x * $x, $bag)));
    $vector = array_map(fn (float $x): float => $bagNorm > 0 ? $x / $bagNorm : 0.0, $bag);
    $vector[0] = COMMON_WEIGHT;
    $norm = sqrt(array_sum(array_map(fn (float $x): float => $x * $x, $vector)));

    return array_map(fn (float $x): float => round($x / $norm, 7), $vector);
}

// --- Routage ---

$path = parse_url($_SERVER['REQUEST_URI'] ?? '/', PHP_URL_PATH) ?: '/';
$method = $_SERVER['REQUEST_METHOD'] ?? 'GET';

if ($method === 'GET' && ($path === '/' || $path === '/health')) {
    respond(200, ['status' => 'ok', 'service' => 'tekkos-fake-embed', 'dimension' => DIM]);
}
if ($path !== '/v2/embed') {
    respond(404, ['message' => 'route inconnue du faux serveur : POST /v2/embed']);
}
if ($method !== 'POST') {
    respond(405, ['message' => 'méthode attendue : POST']);
}

// Comme Cohere : une clé est exigée (n'importe laquelle), pour révéler un EMBED_API_KEY vide
$authorization = $_SERVER['HTTP_AUTHORIZATION'] ?? '';
if (!preg_match('/^Bearer\s+\S+/i', $authorization)) {
    respond(401, ['message' => 'no api key supplied']);
}

$request = json_decode((string) file_get_contents('php://input'), true);
if (!is_array($request)) {
    respond(400, ['message' => 'invalid request: body must be JSON']);
}
$texts = $request['texts'] ?? null;
if (!is_array($texts) || $texts === [] || !array_is_list($texts)) {
    respond(400, ['message' => 'invalid request: texts must be a non-empty list']);
}
if (count($texts) > MAX_TEXTS) {
    respond(400, ['message' => 'invalid request: texts must contain at most ' . MAX_TEXTS . ' items']);
}
foreach ($texts as $text) {
    if (!is_string($text)) {
        respond(400, ['message' => 'invalid request: texts must be strings']);
    }
}
if (!isset($request['input_type']) || !is_string($request['input_type'])) {
    respond(400, ['message' => 'invalid request: input_type is required']);
}

$tokens = 0;
foreach ($texts as $text) {
    $tokens += count(preg_split('/\s+/u', trim($text), -1, PREG_SPLIT_NO_EMPTY) ?: []);
}

respond(200, [
    'id' => bin2hex(random_bytes(8)),
    'texts' => $texts,
    'embeddings' => ['float' => array_map('embed_text', $texts)],
    'meta' => [
        'api_version' => ['version' => '2'],
        'billed_units' => ['input_tokens' => $tokens],
        'warnings' => ['tekkos fake-embed : vecteurs factices, développement local seulement'],
    ],
]);
