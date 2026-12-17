<?php

declare(strict_types=1);

require_once __DIR__ . '/../../src/web/vite.php';

$manifest = [
    'front/src/main.js' => [
        'file' => 'assets/main-abc.js',
        'src' => 'front/src/main.js',
        'isEntry' => true,
        'css' => ['assets/main-def.css'],
        'imports' => ['_shared-1.js'],
    ],
    '_shared-1.js' => ['file' => 'assets/shared-1.js', 'css' => ['assets/shared-1.css'], 'imports' => ['_deep-2.js']],
    '_deep-2.js' => ['file' => 'assets/deep-2.js', 'imports' => ['_shared-1.js']],
];

return [
    'balises du build : css, script de l\'entrée, modulepreload' => function () use ($manifest): void {
        $html = vite_tags_from_manifest($manifest, 'front/src/main.js', '/build/');
        $expected = implode("\n", [
            '<link rel="stylesheet" href="/build/assets/main-def.css">',
            '<link rel="stylesheet" href="/build/assets/shared-1.css">',
            '<script type="module" src="/build/assets/main-abc.js"></script>',
            '<link rel="modulepreload" href="/build/assets/shared-1.js">',
            '<link rel="modulepreload" href="/build/assets/deep-2.js">',
        ]);
        assert_same($expected, $html);
    },
    'entrée absente : commentaire, aucune balise' => function () use ($manifest): void {
        $html = vite_tags_from_manifest($manifest, 'front/src/absent.js');
        assert_not_contains('<script', $html);
        assert_contains('<!--', $html);
    },
    'mode développement : client Vite puis entrée' => function (): void {
        $html = vite_dev_tags('http://localhost:5173/', 'front/src/main.js');
        assert_contains('<script type="module" src="http://localhost:5173/@vite/client"></script>', $html);
        assert_contains('<script type="module" src="http://localhost:5173/front/src/main.js"></script>', $html);
    },
];
