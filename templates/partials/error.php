<?php
/**
 * Bloc commun des pages d'erreur : code, titre, explication, actions proposées.
 * Aucun détail technique, sauf $debugDetail (local avec APP_DEBUG seulement), échappé dans un <pre>.
 *
 * @var int $code
 * @var string $heading
 * @var string $message
 * @var list<array{href: string, label: string, primary?: bool}> $actions
 * @var string|null $debugDetail
 */

$debugDetail ??= null;
?>
<section class="mx-auto grid max-w-xl gap-6 py-8 text-center sm:py-16">
    <p class="font-mono text-sm text-dim">Erreur <?= e($code) ?></p>
    <h1 class="text-4xl sm:text-5xl"><?= e($heading) ?></h1>
    <p class="text-dim"><?= e($message) ?></p>
    <p class="flex flex-wrap justify-center gap-3">
        <?php foreach ($actions as $action) : ?>
            <a href="<?= e($action['href']) ?>" class="btn"<?= empty($action['primary']) ? ' data-variant="outline"' : '' ?>><?= e($action['label']) ?></a>
        <?php endforeach; ?>
    </p>
    <?php if (is_string($debugDetail) && $debugDetail !== '') : ?>
        <div class="text-left">
            <p class="text-sm text-dim">Détail (mode débogage local, jamais en production) :</p>
            <pre class="mt-2 overflow-x-auto rounded-md border border-line bg-surface p-4 text-xs whitespace-pre-wrap"><?= e($debugDetail) ?></pre>
        </div>
    <?php endif; ?>
</section>
