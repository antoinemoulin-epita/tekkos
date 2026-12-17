<?php

declare(strict_types=1);

/**
 * Envoi d'un fichier privé au navigateur (public/file.php, plus tard invoice.php), règles de .claude/rules/php-web.md :
 * propriétaire déjà contrôlé par l'appelant, type MIME venu de la base (liste blanche), nosniff, Content-Disposition
 * avec filename*=UTF-8'', Cache-Control private, puis readfile.
 */

require_once __DIR__ . '/documents_view.php';

/**
 * Nom de téléchargement sûr : caractères de contrôle, guillemets, barres et deux-points retirés, espaces regroupés,
 * 150 caractères au plus. Vide : « document ».
 */
function file_clean_name(string $name): string
{
    if (!mb_check_encoding($name, 'UTF-8')) {
        $name = mb_convert_encoding($name, 'UTF-8', 'UTF-8');
    }
    $name = (string) preg_replace('/[\x00-\x1F\x7F"\\\\\/:*?<>|;]+/u', ' ', $name);
    $name = trim((string) preg_replace('/\s+/u', ' ', $name), " .\t");
    $name = mb_substr($name, 0, 150);

    return $name !== '' ? $name : 'document';
}

/**
 * En-tête Content-Disposition : nom ASCII de secours (accents retirés) et nom UTF-8 exact (RFC 6266 et 8187).
 * rawurlencode encode tout sauf les caractères non réservés : rien ne peut sortir de la valeur.
 */
function file_content_disposition(string $name, bool $inline = true): string
{
    $name = file_clean_name($name);
    $ascii = (string) preg_replace('/[^A-Za-z0-9 ._()-]+/', '_', (string) iconv('UTF-8', 'ASCII//TRANSLIT//IGNORE', $name));
    $ascii = trim($ascii) !== '' ? $ascii : 'document';

    return ($inline ? 'inline' : 'attachment') . '; filename="' . $ascii . '"; filename*=UTF-8\'\'' . rawurlencode($name);
}

/**
 * Content-Security-Policy du fichier servi. TXT et DOCX : sandbox (le navigateur ne doit rien y exécuter).
 * PDF : pas de sandbox, car la visionneuse PDF de Chrome refuse de s'afficher dans un document sandboxé ; le type
 * application/pdf avec nosniff empêche déjà toute interprétation en HTML.
 */
function file_csp(?string $type): string
{
    return $type === 'pdf' ? "frame-ancestors 'none'" : "sandbox; default-src 'none'; frame-ancestors 'none'";
}

/**
 * Envoie le fichier et termine. Le type doit être l'un des trois types acceptés (DOC_TYPES) : sinon 404,
 * on ne sert jamais un fichier sous un type que l'application n'a pas validé.
 *
 * @param array{path: string, mime_type: string, download_name: string} $file
 */
function file_send(array $file): never
{
    $type = doc_type((string) $file['mime_type']);
    $path = (string) $file['path'];
    if ($type === null || !is_file($path) || !is_readable($path)) {
        error_log('[tekkos] fichier : type refusé ou fichier absent sur le disque');
        abort(404);
    }
    // Pas de tampon : un fichier de 10 Mo part directement, sans passer par la mémoire de PHP.
    while (ob_get_level() > 0) {
        ob_end_clean();
    }
    $mime = DOC_TYPES[$type]['mime'] . ($type === 'txt' ? '; charset=utf-8' : '');
    header('Content-Type: ' . $mime);
    header('Content-Length: ' . (string) filesize($path));
    header('Content-Disposition: ' . file_content_disposition((string) $file['download_name']));
    header('X-Content-Type-Options: nosniff');
    // no-store : aucune copie du document sur le disque d'un poste partagé (constat S17).
    header('Cache-Control: private, no-store');
    header('Content-Security-Policy: ' . file_csp($type), true);
    header('Accept-Ranges: none');
    readfile($path);
    exit;
}
