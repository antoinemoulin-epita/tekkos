<?php

declare(strict_types=1);

/**
 * Limiteur de débit de A, sans base de données : un petit fichier par couple « seau:clé ».
 *
 * Pourquoi des fichiers : les compteurs en session se contournent en jetant le cookie, et la table users
 * n'a pas (encore) de colonne pour compter par adresse IP ou par adresse inconnue. Un fichier par clé dans
 * storage/ratelimit/ (hors de public/, jamais servi par Apache) suffit pour un seul serveur.
 *
 * - Nom du fichier : sha256 de « seau:clé ». Ni l'adresse e-mail ni l'IP n'apparaissent en clair sur le disque.
 * - Contenu : la liste JSON des instants (secondes) des coups encore dans la fenêtre glissante.
 * - Verrou flock exclusif pendant la lecture et l'écriture : deux requêtes simultanées ne perdent pas de coup.
 * - Un coup refusé n'est pas enregistré : le fichier contient au plus $max instants.
 * - Date de modification du fichier = instant où le dernier coup sort de la fenêtre ; le nettoyage paresseux
 *   (une fois sur RATE_LIMIT_GC_CHANCE) supprime les fichiers dont cette date est passée.
 * - Si le dossier n'est pas accessible en écriture, le limiteur laisse passer (ouverture en cas de panne)
 *   et le signale dans error_log : une erreur de droits ne doit pas empêcher tout le monde de se connecter.
 */

const RATE_LIMIT_DEFAULT_DIR = __DIR__ . '/../../storage/ratelimit';
const RATE_LIMIT_GC_CHANCE = 50;

/**
 * Dossier des compteurs. Les tests passent un dossier temporaire ; les pages gardent celui par défaut.
 */
function rate_limit_dir(?string $override = null): string
{
    static $dir = null;
    if ($override !== null) {
        $dir = rtrim($override, '/');
    }

    return $dir ?? RATE_LIMIT_DEFAULT_DIR;
}

/** Chemin du fichier d'un couple seau et clé. */
function rate_limit_path(string $bucket, string $key): string
{
    return rate_limit_dir() . '/' . hash('sha256', $bucket . ':' . $key) . '.json';
}

/** Crée le dossier des compteurs au besoin (droits 0770 : lisible par le seul serveur web). */
function rate_limit_ensure_dir(): bool
{
    $dir = rate_limit_dir();
    if (is_dir($dir)) {
        return true;
    }
    if (!mkdir($dir, 0770, true) && !is_dir($dir)) {
        error_log('[tekkos] limiteur : dossier ' . basename($dir) . ' impossible à créer');

        return false;
    }
    chmod($dir, 0770);

    return true;
}

function rate_limit_check_args(int $max, int $windowSeconds): void
{
    if ($max < 1 || $windowSeconds < 1) {
        throw new InvalidArgumentException('limite ou fenêtre invalide');
    }
}

/**
 * Instants encore dans la fenêtre, lus dans un fichier déjà ouvert et verrouillé.
 *
 * @param resource $handle
 * @return list<int>
 */
function rate_limit_read($handle, int $windowSeconds, int $now): array
{
    rewind($handle);
    $raw = stream_get_contents($handle);
    $hits = is_string($raw) && $raw !== '' ? json_decode($raw, true) : [];
    if (!is_array($hits)) {
        return [];
    }
    $since = $now - $windowSeconds;
    $kept = [];
    foreach ($hits as $hit) {
        if (is_int($hit) && $hit > $since && $hit <= $now + 1) {
            $kept[] = $hit;
        }
    }
    sort($kept);

    return $kept;
}

/**
 * Instants encore dans la fenêtre pour ce couple, en lecture seule (aucun fichier créé).
 *
 * @return list<int>
 */
function rate_limit_hits(string $bucket, string $key, int $windowSeconds, int $now): array
{
    $path = rate_limit_path($bucket, $key);
    if (!is_file($path)) {
        return [];
    }
    $handle = fopen($path, 'rb');
    if ($handle === false) {
        error_log('[tekkos] limiteur : lecture impossible');

        return [];
    }
    try {
        flock($handle, LOCK_SH);

        return rate_limit_read($handle, $windowSeconds, $now);
    } finally {
        flock($handle, LOCK_UN);
        fclose($handle);
    }
}

/**
 * Enregistre un coup pour ce couple seau et clé.
 * Renvoie true si la limite est dépassée : $max coups déjà comptés dans les $windowSeconds dernières secondes.
 * Dans ce cas le coup est refusé et n'est pas enregistré.
 */
function rate_limit_hit(string $bucket, string $key, int $max, int $windowSeconds, ?int $now = null): bool
{
    rate_limit_check_args($max, $windowSeconds);
    $now ??= time();
    if (!rate_limit_ensure_dir()) {
        return false;
    }
    if (random_int(1, RATE_LIMIT_GC_CHANCE) === 1) {
        rate_limit_gc($now);
    }

    $path = rate_limit_path($bucket, $key);
    $handle = fopen($path, 'c+b');
    if ($handle === false) {
        error_log('[tekkos] limiteur : écriture impossible');

        return false;
    }
    try {
        flock($handle, LOCK_EX);
        $hits = rate_limit_read($handle, $windowSeconds, $now);
        if (count($hits) >= $max) {
            return true;
        }
        $hits[] = $now;
        ftruncate($handle, 0);
        rewind($handle);
        fwrite($handle, json_encode($hits, JSON_THROW_ON_ERROR));
        fflush($handle);
        // Date de modification = fin de validité du dernier coup : sert au nettoyage paresseux.
        touch($path, $now + $windowSeconds);

        return false;
    } finally {
        flock($handle, LOCK_UN);
        fclose($handle);
    }
}

/** Comme rate_limit_hit, sans rien enregistrer : true si le prochain coup serait refusé. */
function rate_limit_peek(string $bucket, string $key, int $max, int $windowSeconds, ?int $now = null): bool
{
    rate_limit_check_args($max, $windowSeconds);

    return count(rate_limit_hits($bucket, $key, $windowSeconds, $now ?? time())) >= $max;
}

/** Secondes à attendre avant qu'un nouveau coup soit accepté (0 : accepté tout de suite). */
function rate_limit_wait(string $bucket, string $key, int $max, int $windowSeconds, ?int $now = null): int
{
    rate_limit_check_args($max, $windowSeconds);
    $now ??= time();
    $hits = rate_limit_hits($bucket, $key, $windowSeconds, $now);
    $count = count($hits);
    if ($count < $max) {
        return 0;
    }

    // Il faut que $count - $max + 1 coups sortent de la fenêtre : on attend la sortie du plus récent d'entre eux.
    return max(1, $hits[$count - $max] + $windowSeconds - $now);
}

/** Oublie tous les coups d'un couple (connexion réussie, par exemple). */
function rate_limit_clear(string $bucket, string $key): void
{
    $path = rate_limit_path($bucket, $key);
    if (is_file($path)) {
        unlink($path);
    }
}

/**
 * Supprime les fichiers dont tous les coups sont sortis de leur fenêtre. Renvoie le nombre supprimé.
 * Le fichier est verrouillé sans attente avant suppression : un fichier en cours d'écriture est laissé.
 */
function rate_limit_gc(?int $now = null): int
{
    $now ??= time();
    $removed = 0;
    foreach (glob(rate_limit_dir() . '/*.json') ?: [] as $path) {
        clearstatcache(true, $path);
        $mtime = filemtime($path);
        if ($mtime === false || $mtime >= $now) {
            continue;
        }
        $handle = fopen($path, 'rb');
        if ($handle === false) {
            continue;
        }
        if (flock($handle, LOCK_EX | LOCK_NB)) {
            clearstatcache(true, $path);
            $mtime = filemtime($path);
            if ($mtime !== false && $mtime < $now && unlink($path)) {
                $removed++;
            }
            flock($handle, LOCK_UN);
        }
        fclose($handle);
    }

    return $removed;
}

/**
 * Adresse IP du client : REMOTE_ADDR seulement. X-Forwarded-For n'est jamais lu, car n'importe quel client
 * peut l'écrire et changerait ainsi de compteur à chaque requête.
 */
function client_ip(): string
{
    $ip = $_SERVER['REMOTE_ADDR'] ?? '';
    if (!is_string($ip) || filter_var($ip, FILTER_VALIDATE_IP) === false) {
        return 'inconnue';
    }

    return $ip;
}

/** Début de la requête (en secondes, avec décimales), fourni par PHP. */
function request_start_time(): float
{
    $start = $_SERVER['REQUEST_TIME_FLOAT'] ?? null;

    return is_float($start) || is_int($start) ? (float) $start : microtime(true);
}

/**
 * Attend que la réponse ait duré au moins $minMs millisecondes depuis $start.
 * Les pages de comptes ont ainsi le même temps de réponse, qu'un e-mail parte ou non :
 * la durée ne révèle pas si l'adresse existe.
 */
function pad_response_time(float $start, int $minMs): void
{
    $remaining = (int) round(($start + $minMs / 1000 - microtime(true)) * 1_000_000);
    if ($remaining > 0) {
        usleep($remaining);
    }
}

/**
 * Place parmi $slots requêtes simultanées d'un utilisateur pour une action longue (question, dépôt).
 * Sans cette borne, quelques comptes pourraient occuper tous les processus Apache avec des requêtes
 * qui attendent le fournisseur d'IA (relecture sécurité, constat S13). Deux places laissent passer
 * une nouvelle question pendant que le serveur termine celle que l'utilisateur vient d'annuler.
 * Le verrou (flock non bloquant) est gardé jusqu'à la fin de la requête ; si le dossier n'est pas
 * accessible en écriture, on laisse passer (même choix que le limiteur).
 */
function concurrency_slot(string $name, int $userId, int $slots = 2): bool
{
    static $held = [];
    $dir = dirname(rate_limit_dir()) . '/locks';
    if (!is_dir($dir) && !@mkdir($dir, 0770, true) && !is_dir($dir)) { // @ : course possible entre deux requêtes
        error_log('[tekkos] dossier des verrous inaccessible : ' . $dir);
        return true;
    }
    for ($slot = 0; $slot < $slots; $slot++) {
        $handle = fopen($dir . '/' . $name . '-' . $userId . '-' . $slot . '.lock', 'c');
        if ($handle === false) {
            return true;
        }
        if (flock($handle, LOCK_EX | LOCK_NB)) {
            $held[] = $handle; // libéré par PHP à la fin de la requête
            return true;
        }
        fclose($handle);
    }

    return false;
}

