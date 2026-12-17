<?php

declare(strict_types=1);

/**
 * Chiffres du RAG affichés par le récit de la page d'accueil (moment M2, P3-M2-01).
 *
 * Critère d'acceptation de M2 : les chiffres affichés viennent de la configuration réelle, jamais d'une
 * valeur recopiée dans le gabarit. Sources :
 * - taille et chevauchement des passages : valeurs par défaut des paramètres de chunk_text() d'Anna,
 *   lues par réflexion (ingest_document() l'appelle sans arguments : ce sont donc les valeurs utilisées) ;
 * - K et seuil « introuvable » : chatview_top_k() et chatview_threshold() (RAG_TOP_K, RAG_MAX_DISTANCE),
 *   les mêmes fonctions que la page Assistant ;
 * - dimension des vecteurs : EMBED_DIM (1 024 par défaut, colonne VECTOR(1024) de sql/schema.sql) ;
 * - taille maximale d'un fichier : DOC_MAX_BYTES, la limite vérifiée au dépôt.
 */

require_once __DIR__ . '/config.php';
require_once __DIR__ . '/documents_view.php';

/** Valeurs de repli si chunk_text() ne peut pas être lue (dépendances Composer absentes) : celles du contrat. */
const RAG_FACTS_CHUNK_FALLBACK = [1000, 150];

/**
 * Taille et chevauchement des passages, lus dans la signature de chunk_text(string $text, int $size, int $overlap).
 * Lecture par position (2e et 3e paramètres) pour résister à un renommage des paramètres.
 *
 * @return array{0: int, 1: int}
 */
function rag_chunk_defaults(): array
{
    $documents = __DIR__ . '/../documents.php';
    // documents.php charge extract.php, qui charge vendor/autoload.php : sans Composer, require_once serait fatal.
    if (!function_exists('chunk_text') && is_file($documents) && is_file(__DIR__ . '/../../vendor/autoload.php')) {
        require_once $documents;
    }
    if (!function_exists('chunk_text')) {
        error_log('rag_facts : chunk_text() indisponible, valeurs de repli affichées');

        return RAG_FACTS_CHUNK_FALLBACK;
    }

    $values = RAG_FACTS_CHUNK_FALLBACK;
    $parameters = (new ReflectionFunction('chunk_text'))->getParameters();
    foreach ([1, 2] as $slot => $position) {
        $parameter = $parameters[$position] ?? null;
        if ($parameter !== null && $parameter->isDefaultValueAvailable() && is_int($parameter->getDefaultValue())) {
            $values[$slot] = $parameter->getDefaultValue();
        }
    }

    return $values;
}

/**
 * Tous les chiffres du récit, bruts (pour les attributs data-* lus par la séquence m02) ;
 * le gabarit les met au format français à l'affichage.
 *
 * @return array{chunk_size: int, chunk_overlap: int, embed_dim: int, top_k: int, max_distance: float, max_upload: int}
 */
function rag_facts(): array
{
    [$size, $overlap] = rag_chunk_defaults();

    return [
        'chunk_size' => $size,
        'chunk_overlap' => $overlap,
        'embed_dim' => max(1, config_int('EMBED_DIM', 1024)),
        'top_k' => chatview_top_k(),
        'max_distance' => chatview_threshold(),
        'max_upload' => DOC_MAX_BYTES,
    ];
}
