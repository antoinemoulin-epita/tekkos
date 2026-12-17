<?php

declare(strict_types=1);

/**
 * Petit lanceur de tests PHP sans dépendance (pas de PHPUnit).
 *
 * Usage : php tests/web/run.php [filtre]
 * Chaque fichier tests/web/*Test.php renvoie un tableau ['nom du test' => function (): void { ... }].
 * Code de sortie : 0 si tout passe, 1 sinon.
 */

if (PHP_SAPI !== 'cli') {
    exit(1);
}

require_once __DIR__ . '/assert.php';
require_once __DIR__ . '/../../src/web/rate_limit.php';

/**
 * Le limiteur écrit dans un dossier temporaire propre à ce lancement, vidé avant chaque test :
 * les tests ne touchent jamais storage/ratelimit/ du site (et ne le créent pas avec les droits de root).
 */
$rateLimitDir = sys_get_temp_dir() . '/tekkos-ratelimit-' . getmypid();
rate_limit_dir($rateLimitDir);

function rate_limit_test_reset(string $dir): void
{
    foreach (glob($dir . '/*') ?: [] as $file) {
        unlink($file);
    }
}

$filter = $argv[1] ?? '';
$files = glob(__DIR__ . '/*Test.php') ?: [];
sort($files);

$passed = 0;
$failed = [];
foreach ($files as $file) {
    $suite = basename($file, '.php');
    $tests = require $file;
    foreach ($tests as $name => $test) {
        $label = $suite . ' > ' . $name;
        if ($filter !== '' && !str_contains(strtolower($label), strtolower($filter))) {
            continue;
        }
        $_SESSION = [];
        $_POST = [];
        unset($_SERVER['HTTP_X_CSRF_TOKEN']);
        $_SERVER['REMOTE_ADDR'] = '203.0.113.7';
        rate_limit_test_reset($rateLimitDir);
        try {
            $test();
            $passed++;
            echo "  ok    {$label}\n";
        } catch (Throwable $error) {
            $failed[] = $label;
            echo "  ÉCHEC {$label}\n        " . $error->getMessage() . "\n";
        }
    }
}

rate_limit_test_reset($rateLimitDir);
if (is_dir($rateLimitDir)) {
    rmdir($rateLimitDir);
}

echo "\n" . $passed . ' réussi(s), ' . count($failed) . " échec(s).\n";
exit($failed === [] ? 0 : 1);
