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

echo "\n" . $passed . ' réussi(s), ' . count($failed) . " échec(s).\n";
exit($failed === [] ? 0 : 1);
