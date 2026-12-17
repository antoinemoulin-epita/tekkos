<?php

// Code provisoire de A : à remplacer par handle_upload() de B (R-B-02)

declare(strict_types=1);

/**
 * Réception d'un fichier déposé, en attendant handle_upload() d'Anna (CONTRACTS R-B-02).
 *
 * Même entrée et même retour que R-B-02, pour que le contrôleur passe de l'une à l'autre sans changement :
 * le jour où handle_upload() existe, public/documents.php l'appelle et ce fichier peut être supprimé.
 *
 * Contrôles : code d'erreur PHP, taille (10 Mo), fichier bien reçu par HTTP (is_uploaded_file),
 * type détecté sur le contenu par detect_mime() de B (jamais l'extension seule), nom stocké aléatoire
 * avec une extension tirée du type MIME, dossier storage/ hors de public/, retour de move_uploaded_file vérifié.
 */

require_once __DIR__ . '/documents_view.php';

const UPLOAD_STORAGE_DIR = __DIR__ . '/../../storage';

/**
 * Valide et range un fichier de $_FILES.
 *
 * @param array $file une entrée de $_FILES (name, type, tmp_name, error, size)
 * @return array{path: string, filename: string, mime: string, original_name: string}
 * @throws RuntimeException fichier_manquant | fichier_trop_gros | format_non_supporte | stockage_impossible | document_vide
 */
function upload_provisoire(array $file): array
{
    $tmp = upload_provisoire_check($file);

    if (!function_exists('detect_mime')) {
        require_once __DIR__ . '/../extract.php';
    }
    $originalName = doc_clean_original_name((string) ($file['name'] ?? ''));
    $mime = detect_mime($tmp, $originalName);
    $type = doc_type($mime);
    if ($type === null) {
        throw new RuntimeException('format_non_supporte');
    }

    $dir = UPLOAD_STORAGE_DIR;
    if (!is_dir($dir) || !is_writable($dir)) {
        error_log('[tekkos] dépôt : dossier de stockage absent ou non inscriptible');
        throw new RuntimeException('stockage_impossible');
    }
    $filename = bin2hex(random_bytes(16)) . '.' . $type;
    $path = $dir . '/' . $filename;
    if (!move_uploaded_file($tmp, $path)) {
        error_log('[tekkos] dépôt : move_uploaded_file a échoué');
        throw new RuntimeException('stockage_impossible');
    }

    return [
        'path' => (string) (realpath($path) ?: $path),
        'filename' => $filename,
        'mime' => $mime,
        'original_name' => $originalName,
    ];
}

/**
 * Contrôles qui ne dépendent pas du contenu : code d'erreur, taille, fichier reçu par HTTP.
 * Séparés pour être testés sans vrai envoi de fichier.
 *
 * @return string chemin du fichier temporaire
 * @throws RuntimeException
 */
function upload_provisoire_check(array $file): string
{
    $error = $file['error'] ?? UPLOAD_ERR_NO_FILE;
    if (!is_int($error)) {
        // Plusieurs fichiers envoyés sous le même nom (file[]) : refusé.
        throw new RuntimeException('fichier_manquant');
    }
    switch ($error) {
        case UPLOAD_ERR_OK:
            break;
        case UPLOAD_ERR_NO_FILE:
        case UPLOAD_ERR_PARTIAL:
            throw new RuntimeException('fichier_manquant');
        case UPLOAD_ERR_INI_SIZE:
        case UPLOAD_ERR_FORM_SIZE:
            throw new RuntimeException('fichier_trop_gros');
        default:
            error_log('[tekkos] dépôt : erreur PHP de réception ' . $error);
            throw new RuntimeException('stockage_impossible');
    }

    $size = $file['size'] ?? 0;
    if (!is_int($size)) {
        throw new RuntimeException('fichier_manquant');
    }
    if ($size > DOC_MAX_BYTES) {
        throw new RuntimeException('fichier_trop_gros');
    }
    if ($size === 0) {
        throw new RuntimeException('document_vide');
    }

    $tmp = $file['tmp_name'] ?? '';
    if (!is_string($tmp) || $tmp === '' || !is_uploaded_file($tmp)) {
        throw new RuntimeException('fichier_manquant');
    }

    return $tmp;
}

/** Nom d'origine sans chemin ni caractère de contrôle, 255 caractères au plus (sert au titre par défaut). */
function doc_clean_original_name(string $name): string
{
    $name = basename(str_replace('\\', '/', $name));
    $name = (string) preg_replace('/[\x00-\x1F\x7F]+/', '', $name);
    if (!mb_check_encoding($name, 'UTF-8')) {
        $name = mb_convert_encoding($name, 'UTF-8', 'UTF-8');
    }

    return mb_substr(trim($name), 0, 255);
}
