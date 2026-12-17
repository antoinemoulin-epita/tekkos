<?php

declare(strict_types=1);

/**
 * Dépôt d'un document, commun au formulaire classique (public/documents.php) et au dépôt XHR (public/upload.php).
 *
 * Une seule suite d'appels pour les deux points d'entrée : réception du fichier (handle_upload() de B, ou repli
 * upload_provisoire() de A tant que R-B-02 manque), indexation (ingest_document() de B), journal, et nettoyage
 * du fichier rangé si l'indexation échoue. Aucune logique de B ici : on enchaîne ses fonctions.
 */

require_once __DIR__ . '/documents_view.php';
require_once __DIR__ . '/upload_provisoire.php';
require_once __DIR__ . '/rate_limit.php';
require_once __DIR__ . '/audit.php';

/**
 * Secondes à attendre avant le prochain dépôt de cet utilisateur, 0 s'il peut déposer (et le dépôt est compté).
 * Même seau pour le formulaire et l'XHR : on ne contourne pas la limite en changeant de point d'entrée.
 */
function doc_upload_throttle(int $userId): int
{
    if (!rate_limit_hit('upload', (string) $userId, UPLOAD_RATE_MAX, UPLOAD_RATE_WINDOW)) {
        return 0;
    }

    return max(1, rate_limit_wait('upload', (string) $userId, UPLOAD_RATE_MAX, UPLOAD_RATE_WINDOW));
}

/**
 * Range et indexe le fichier déposé, puis journalise document_upload.
 *
 * @param mixed $file entrée de $_FILES['file'] (tout autre type donne fichier_manquant)
 * @param string $title titre validé (vide : nom du fichier d'origine)
 * @param string $description description validée
 * @return array{id: int, title: string, mime: string}
 * @throws RuntimeException dont le message est un code court de CONTRACTS §7 (depot_impossible si inconnu)
 */
function doc_ingest_upload(int $userId, mixed $file, string $title, string $description): array
{
    $stored = null;
    try {
        if (!is_array($file)) {
            throw new RuntimeException('fichier_manquant');
        }
        $stored = function_exists('handle_upload') ? handle_upload($file) : upload_provisoire($file);
        $docTitle = $title !== '' ? $title : doc_default_title((string) $stored['original_name']);
        $docId = ingest_document($userId, $stored['path'], $stored['filename'], $stored['mime'], $docTitle, $description);
    } catch (Throwable $error) {
        // Le fichier déjà rangé ne doit pas rester sans document (CONTRACTS R-B-13 point 2).
        if (is_array($stored) && is_string($stored['path'] ?? null) && is_file($stored['path'])) {
            unlink($stored['path']);
        }
        $code = exception_code($error);
        if ($code === '' && is_array($stored) && doc_type((string) $stored['mime']) === 'pdf') {
            // smalot/pdfparser lève une Exception en anglais (PDF chiffré ou corrompu) : jamais affichée.
            $code = 'pdf_illisible';
        }
        error_log('[tekkos] dépôt refusé (' . ($code !== '' ? $code : 'inconnu') . ') : ' . $error::class . ' ' . $error->getMessage());

        throw new RuntimeException($code !== '' ? $code : 'depot_impossible', 0, $error);
    }

    audit($userId, 'document_upload', ['document_id' => $docId, 'mime' => $stored['mime']]);

    return ['id' => $docId, 'title' => $docTitle, 'mime' => (string) $stored['mime']];
}

/**
 * Code HTTP d'un échec de dépôt : 413 pour la taille, 503 quand le service (embeddings, disque) est en cause,
 * 422 pour un fichier refusé.
 */
function doc_upload_status(string $code): int
{
    return match (true) {
        $code === 'fichier_trop_gros' => 413,
        str_starts_with($code, 'embed_failed'), $code === 'stockage_impossible', $code === 'depot_impossible' => 503,
        default => 422,
    };
}
