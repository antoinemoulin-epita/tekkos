<?php

// Code provisoire de A : à remplacer par delete_user_files() de B (R-B-07)

declare(strict_types=1);

/**
 * Suppression des fichiers stockés d'un compte supprimé par l'administration, en attendant delete_user_files()
 * d'Anna (CONTRACTS R-B-07). Le jour où elle existe, public/admin/users.php l'appelle et ce fichier peut partir.
 *
 * Pas de SQL sur les tables de B : les noms de fichiers viennent de list_documents() de B.
 * Le chemin est toujours storage/<nom>, et le nom est refusé s'il pourrait sortir de ce dossier.
 */

require_once __DIR__ . '/../documents.php';

const ADMIN_STORAGE_DIR = __DIR__ . '/../../storage';

/**
 * Vrai si $name est un simple nom de fichier de storage/ : lettres, chiffres, point, tiret, soulignement ;
 * ni « / », ni « \ », ni « .. », ni nom caché. Les noms produits par upload_provisoire() (hex.ext) et par
 * l'API de B (hex_nom-nettoyé.ext) passent ; tout le reste est refusé.
 */
function adminview_storage_name_ok(string $name): bool
{
    return preg_match('/^[A-Za-z0-9._-]{1,255}$/', $name) === 1
        && !str_contains($name, '..')
        && $name[0] !== '.';
}

/**
 * Supprime du disque les fichiers des documents d'un utilisateur. Renvoie le nombre de fichiers supprimés.
 * Un nom refusé ou un fichier déjà absent est noté dans error_log, sans bloquer la suppression du compte.
 */
function admin_provisoire_delete_user_files(int $userId): int
{
    $deleted = 0;
    foreach (list_documents($userId) as $doc) {
        $name = (string) ($doc['filename'] ?? '');
        if (!adminview_storage_name_ok($name)) {
            error_log('[tekkos] suppression de compte : nom de fichier refusé pour le document ' . (int) $doc['id']);
            continue;
        }
        $path = ADMIN_STORAGE_DIR . '/' . $name;
        if (!is_file($path)) {
            continue;
        }
        // @unlink documenté : une course avec une autre suppression (fichier disparu entre is_file et unlink)
        // ne doit pas produire d'avertissement ; l'échec réel est vérifié juste après.
        if (@unlink($path)) {
            $deleted++;
        } else {
            error_log('[tekkos] suppression de compte : fichier non supprimé pour le document ' . (int) $doc['id']);
        }
    }

    return $deleted;
}
