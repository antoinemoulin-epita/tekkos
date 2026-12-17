<?php

// Code provisoire de A : à remplacer par get_document_file() de B (R-B-04)

declare(strict_types=1);

/**
 * Fichier original d'un document, en attendant get_document_file() d'Anna (CONTRACTS R-B-04).
 *
 * Même retour que R-B-04, pour que public/file.php passe de l'un à l'autre sans changement.
 * Le document est cherché parmi ceux de l'utilisateur (list_documents() de B filtre sur user_id) ; le chemin est
 * construit à partir du nom stocké en base (jamais d'une donnée du navigateur), après contrôle du nom et
 * vérification que le chemin réel reste dans storage/.
 */

require_once __DIR__ . '/documents_view.php';
require_once __DIR__ . '/files.php';
require_once __DIR__ . '/upload_provisoire.php';

/**
 * Nom stocké acceptable, ou null : pas de séparateur de dossier, pas de « .. », pas de nom caché, pas de caractère
 * de contrôle. Les noms rangés par A ou B sont aléatoires (hexadécimal + extension) : tout autre forme est suspecte.
 */
function file_safe_stored_name(string $filename): ?string
{
    if ($filename === '' || strlen($filename) > 255) {
        return null;
    }
    if (str_contains($filename, '/') || str_contains($filename, '\\') || str_contains($filename, '..') || str_starts_with($filename, '.')) {
        return null;
    }
    if (preg_match('/[\x00-\x1F\x7F]/', $filename) === 1) {
        return null;
    }

    return $filename;
}

/** Nom de téléchargement : titre nettoyé et extension tirée du type MIME (pdf, docx, txt). */
function file_download_name(string $title, string $mime): string
{
    $type = doc_type($mime);
    $name = file_clean_name($title);

    return $type !== null ? $name . '.' . $type : $name;
}

/**
 * Chemin absolu d'un nom stocké dans $dir, ou null s'il sort du dossier ou si le fichier n'existe pas.
 */
function file_storage_path(string $dir, string $filename): ?string
{
    $safe = file_safe_stored_name($filename);
    $root = realpath($dir);
    if ($safe === null || $root === false) {
        return null;
    }
    $path = realpath($root . '/' . $safe);
    if ($path === false || !str_starts_with($path, $root . DIRECTORY_SEPARATOR) || !is_file($path)) {
        return null;
    }

    return $path;
}

/**
 * Fichier d'un document de l'utilisateur, ou null s'il n'existe pas, n'est pas à lui, ou manque sur le disque.
 *
 * @return array{path: string, mime_type: string, download_name: string}|null
 */
function file_provisoire(int $userId, int $docId): ?array
{
    foreach (list_documents($userId) as $row) {
        if ((int) $row['id'] !== $docId) {
            continue;
        }
        $path = file_storage_path(UPLOAD_STORAGE_DIR, (string) $row['filename']);
        if ($path === null) {
            error_log('[tekkos] fichier : nom stocké refusé ou fichier absent (document ' . $docId . ')');

            return null;
        }

        return [
            'path' => $path,
            'mime_type' => (string) $row['mime_type'],
            'download_name' => file_download_name((string) $row['title'], (string) $row['mime_type']),
        ];
    }

    return null;
}
