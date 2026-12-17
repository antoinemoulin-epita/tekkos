<?php

declare(strict_types=1);

require_once __DIR__ . '/../../src/web/view.php';

return [
    'e() échappe les caractères HTML, guillemets compris' => function (): void {
        assert_same('&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt;', e('<script>alert("x")</script>'));
        assert_same('l&apos;été &amp; co', e("l'été & co"));
    },
    'e() accepte null, entiers et booléens' => function (): void {
        assert_same('', e(null));
        assert_same('42', e(42));
        assert_same('0,5', e('0,5'));
        assert_same('1', e(true));
    },
    'e() remplace une séquence UTF-8 invalide au lieu de renvoyer une chaîne vide' => function (): void {
        assert_true(e("a\xC3(b") !== '', 'ENT_SUBSTITUTE');
    },
    'json_script ne peut pas fermer la balise script' => function (): void {
        $html = json_script('data', ['texte' => '</script><script>alert(1)</script>', 'q' => "l'\"&"]);
        assert_same(1, substr_count(strtolower($html), '</script>'), 'une seule balise fermante');
        assert_contains('type="application/json"', $html);
        assert_contains('id="data"', $html);
        assert_not_contains("'", substr($html, strpos($html, '>') + 1), 'apostrophe encodée');
        $json = substr($html, strpos($html, '>') + 1, -strlen('</script>'));
        assert_same(['texte' => '</script><script>alert(1)</script>', 'q' => "l'\"&"], json_decode($json, true));
    },
    'json_script échappe l\'identifiant' => function (): void {
        assert_contains('id="a&quot;b"', json_script('a"b', []));
    },
    'is_safe_local_path refuse les redirections vers un autre site' => function (): void {
        assert_true(is_safe_local_path('/dashboard.php'));
        assert_true(is_safe_local_path('/documents.php?page=2'));
        assert_false(is_safe_local_path('//evil.example'));
        assert_false(is_safe_local_path('https://evil.example'));
        assert_false(is_safe_local_path('/\\evil.example'));
        assert_false(is_safe_local_path("/ok\r\nSet-Cookie: x"));
        assert_false(is_safe_local_path(''));
        assert_false(is_safe_local_path('dashboard.php'));
    },
    'template_file refuse les noms dangereux' => function (): void {
        assert_throws(InvalidArgumentException::class, fn () => template_file('../src/db'));
        assert_throws(InvalidArgumentException::class, fn () => template_file('/etc/passwd'));
        assert_throws(InvalidArgumentException::class, fn () => template_file('pages/login.php'));
        assert_throws(RuntimeException::class, fn () => template_file('pages/nexistepas'));
        assert_true(is_file(template_file('pages/login')));
    },
    'flash puis flash_take vide la file' => function (): void {
        flash('success', 'Bravo');
        flash('bizarre', 'Info');
        $messages = flash_take();
        assert_same([['type' => 'success', 'message' => 'Bravo'], ['type' => 'info', 'message' => 'Info']], $messages);
        assert_same([], flash_take());
    },
];
