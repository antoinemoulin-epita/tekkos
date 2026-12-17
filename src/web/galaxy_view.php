<?php

declare(strict_types=1);

/**
 * Aides de la page « Carte de vos documents » (M10, galaxy.php) : filtres par type et recherche par titre.
 *
 * Le filtrage se fait aussi côté serveur, pour que la liste marche sans JavaScript (repli de la carte 3D).
 * Fonctions pures : elles ne lisent ni la session ni la base. Préfixe mapview_ pour ne jamais entrer
 * en collision avec une fonction de B ou de C.
 */

require_once __DIR__ . '/documents_view.php';

/** Longueur maximale de la recherche (celle d'un titre). */
const MAP_QUERY_MAX = DOC_TITLE_MAX;

/**
 * Types cochés lus dans l'URL (type[]=pdf&type[]=txt, ou type=pdf), filtrés en liste blanche (DOC_TYPES).
 * Ordre de DOC_TYPES, sans doublon. Liste vide, ou tous les types cochés : aucun filtre (tout est montré).
 *
 * @return list<string>
 */
function mapview_types(mixed $raw): array
{
    $values = is_array($raw) ? $raw : [$raw];
    $selected = [];
    foreach (array_keys(DOC_TYPES) as $type) {
        if (in_array($type, $values, true)) {
            $selected[] = $type;
        }
    }

    return count($selected) === count(DOC_TYPES) ? [] : $selected;
}

/** Recherche par titre lue dans l'URL : nettoyée, 255 caractères au plus, UTF-8 valide, sans caractère de contrôle ; sinon chaîne vide. */
function mapview_query(mixed $raw): string
{
    if (!is_string($raw)) {
        return '';
    }
    $value = trim($raw);
    if (!mb_check_encoding($value, 'UTF-8') || preg_match('/[\x00-\x1F\x7F]/', $value) === 1) {
        return '';
    }

    return mb_substr($value, 0, MAP_QUERY_MAX);
}

/**
 * Texte comparable : minuscules, sans accents (« Règlement » et « reglement » se trouvent l'un l'autre).
 * Sans l'extension intl (Normalizer), seulement les minuscules.
 */
function mapview_fold(string $text): string
{
    $text = mb_strtolower($text);
    if (class_exists(Normalizer::class)) {
        $decomposed = Normalizer::normalize($text, Normalizer::FORM_D);
        if (is_string($decomposed)) {
            $text = (string) preg_replace('/\p{Mn}+/u', '', $decomposed);
        }
    }

    return $text;
}

/**
 * Documents qui passent les filtres : type parmi $types (liste vide : tous) et titre qui contient $query.
 * Un document de type inconnu n'est montré que sans filtre de type.
 *
 * @param list<array{title: string, type: ?string}> $documents
 * @param list<string> $types
 * @return list<array>
 */
function mapview_filter(array $documents, array $types, string $query): array
{
    $needle = $query === '' ? '' : mapview_fold($query);
    $shown = [];
    foreach ($documents as $doc) {
        if ($types !== [] && !in_array($doc['type'], $types, true)) {
            continue;
        }
        if ($needle !== '' && !str_contains(mapview_fold((string) $doc['title']), $needle)) {
            continue;
        }
        $shown[] = $doc;
    }

    return $shown;
}

/**
 * Nombre de documents par type (pdf, docx, txt), pour les étiquettes des cases à cocher.
 *
 * @param list<array{type: ?string}> $documents
 * @return array<string, int>
 */
function mapview_type_counts(array $documents): array
{
    $counts = array_fill_keys(array_keys(DOC_TYPES), 0);
    foreach ($documents as $doc) {
        if ($doc['type'] !== null && isset($counts[$doc['type']])) {
            $counts[$doc['type']]++;
        }
    }

    return $counts;
}

/** Texte « 1 passage » ou « 12 passages » (nombre au format français). */
function mapview_chunk_label(int $count): string
{
    return format_number($count) . ' passage' . ($count > 1 ? 's' : '');
}
