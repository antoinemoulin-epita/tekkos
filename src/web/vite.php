<?php

declare(strict_types=1);

/**
 * Balises <script> et <link> produites par Vite (THE_PLAN §4.4).
 *
 * En local avec VITE_DEV_SERVER : client Vite et point d'entrée servis par le serveur de développement.
 * Sinon : lecture de public/build/.vite/manifest.json (sortie de npm run build, base /build/).
 * Manifest absent : aucune balise, le site reste utilisable sans JS ni styles construits.
 */

require_once __DIR__ . '/config.php';

const VITE_MANIFEST = __DIR__ . '/../../public/build/.vite/manifest.json';
const VITE_BASE = '/build/';

function vite_tags(string $entry): string
{
    $dev = vite_dev_server();
    if ($dev !== '') {
        return vite_dev_tags($dev, $entry);
    }

    $manifest = vite_manifest();
    if ($manifest === null) {
        return '<!-- Vite : manifest absent, lancer npm run build -->';
    }

    return vite_tags_from_manifest($manifest, $entry, VITE_BASE);
}

/** Balises du mode développement. */
function vite_dev_tags(string $devServer, string $entry): string
{
    $origin = rtrim($devServer, '/');

    return '<script type="module" src="' . vite_attr($origin . '/@vite/client') . '"></script>' . "\n"
        . '<script type="module" src="' . vite_attr($origin . '/' . ltrim($entry, '/')) . '"></script>';
}

/** Manifest décodé (lu une fois par requête), ou null s'il manque ou s'il est illisible. */
function vite_manifest(): ?array
{
    static $cache = false;
    if ($cache !== false) {
        return $cache;
    }
    $cache = null;
    if (is_file(VITE_MANIFEST)) {
        $json = file_get_contents(VITE_MANIFEST);
        $decoded = is_string($json) ? json_decode($json, true) : null;
        $cache = is_array($decoded) ? $decoded : null;
        if ($cache === null) {
            error_log('Vite : manifest illisible (' . VITE_MANIFEST . ')');
        }
    }

    return $cache;
}

/**
 * Balises d'un point d'entrée à partir du manifest, dans l'ordre conseillé par la doc de Vite :
 * feuilles de style (entrée puis imports), script de l'entrée, modulepreload des imports.
 */
function vite_tags_from_manifest(array $manifest, string $entry, string $base = VITE_BASE): string
{
    $chunk = $manifest[$entry] ?? null;
    if (!is_array($chunk) || !isset($chunk['file'])) {
        error_log('Vite : entrée absente du manifest : ' . $entry);

        return '<!-- Vite : entrée absente du manifest -->';
    }

    $imports = vite_collect_imports($manifest, $entry);
    $css = [];
    foreach (array_merge([$chunk], $imports) as $item) {
        foreach ($item['css'] ?? [] as $file) {
            $css[$file] = true;
        }
    }

    $tags = [];
    foreach (array_keys($css) as $file) {
        $tags[] = '<link rel="stylesheet" href="' . vite_attr($base . $file) . '">';
    }
    $tags[] = '<script type="module" src="' . vite_attr($base . $chunk['file']) . '"></script>';
    foreach ($imports as $item) {
        $tags[] = '<link rel="modulepreload" href="' . vite_attr($base . $item['file']) . '">';
    }

    return implode("\n", $tags);
}

/**
 * Morceaux importés statiquement par une entrée, récursivement, sans doublon.
 *
 * @return list<array>
 */
function vite_collect_imports(array $manifest, string $key, array &$seen = []): array
{
    $result = [];
    foreach ($manifest[$key]['imports'] ?? [] as $import) {
        if (isset($seen[$import]) || !is_array($manifest[$import] ?? null)) {
            continue;
        }
        $seen[$import] = true;
        $result[] = $manifest[$import];
        array_push($result, ...vite_collect_imports($manifest, $import, $seen));
    }

    return $result;
}

function vite_attr(string $value): string
{
    return htmlspecialchars($value, ENT_QUOTES | ENT_SUBSTITUTE | ENT_HTML5, 'UTF-8');
}
