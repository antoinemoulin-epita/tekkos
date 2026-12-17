<?php

declare(strict_types=1);

/**
 * En-têtes de sécurité de chaque page HTML (THE_PLAN §4.4 et §4.7). HSTS est posé par Apache.
 */

require_once __DIR__ . '/config.php';

/**
 * Origines du serveur Vite (http et websocket) à partir de VITE_DEV_SERVER, ou null si la valeur est invalide.
 * Seules une origine http(s) avec un hôte et un port éventuel sont acceptées (aucun chemin glissé dans la CSP).
 *
 * @return array{http: string, ws: string}|null
 */
function vite_origins(string $url): ?array
{
    $parts = parse_url($url);
    if (!is_array($parts) || !in_array($parts['scheme'] ?? '', ['http', 'https'], true)) {
        return null;
    }
    $host = $parts['host'] ?? '';
    if (preg_match('/^[a-z0-9.-]+$/i', $host) !== 1) {
        return null;
    }
    $port = isset($parts['port']) ? ':' . $parts['port'] : '';
    $scheme = $parts['scheme'];

    return [
        'http' => $scheme . '://' . $host . $port,
        'ws' => ($scheme === 'https' ? 'wss' : 'ws') . '://' . $host . $port,
    ];
}

/**
 * Content-Security-Policy.
 * Sans serveur Vite : exactement celle de THE_PLAN §4.7 (upgrade-insecure-requests seulement en production).
 * Avec serveur Vite (local) : son origine est ajoutée aux scripts, styles, polices, images et connexions,
 * et 'unsafe-inline' est toléré pour les styles injectés par Vite. Jamais pour les scripts.
 */
function build_csp(bool $production, string $viteDevServer = ''): string
{
    $vite = $viteDevServer !== '' ? vite_origins($viteDevServer) : null;
    $add = static fn (string $base, string ...$extra): string => $vite === null ? $base : trim($base . ' ' . implode(' ', $extra));

    $directives = [
        "default-src 'self'",
        'script-src ' . $add("'self'", $vite['http'] ?? ''),
        'style-src ' . $add("'self'", "'unsafe-inline'", $vite['http'] ?? ''),
        'img-src ' . $add("'self' data: blob:", $vite['http'] ?? ''),
        'font-src ' . $add("'self'", $vite['http'] ?? ''),
        'connect-src ' . $add("'self'", $vite['http'] ?? '', $vite['ws'] ?? ''),
        "media-src 'self' blob:",
        "worker-src 'self' blob:",
        "object-src 'none'",
        "base-uri 'self'",
        "form-action 'self'",
        "frame-ancestors 'none'",
    ];
    if ($production) {
        $directives[] = 'upgrade-insecure-requests';
    }

    return implode('; ', $directives);
}

/** Envoie les en-têtes de sécurité (une fois, avant toute sortie). */
function send_security_headers(): void
{
    if (headers_sent()) {
        return;
    }
    header('Content-Security-Policy: ' . build_csp(app_is_production(), vite_dev_server()));
    header('X-Content-Type-Options: nosniff');
    header('X-Frame-Options: DENY');
    header('Referrer-Policy: strict-origin-when-cross-origin');
    header('Permissions-Policy: camera=(), microphone=(), geolocation=()');
    header_remove('X-Powered-By');
}
