<?php
/**
 * Pagination de l'administration : liens « précédente » et « suivante » qui gardent les filtres de la page.
 *
 * @var string $path chemin de la page (« /admin/users.php »)
 * @var array<string, scalar> $query filtres courants (sans la page)
 * @var int $pageNumber page courante
 * @var bool $hasNext une page suivante existe
 * @var int|null $pageCount nombre total de pages s'il est connu
 */

$link = static fn (int $n): string => $path . '?' . http_build_query(array_filter($query, static fn ($v): bool => $v !== null && $v !== '') + ['page' => $n]);
?>
<?php if ($pageNumber > 1 || $hasNext) : ?>
    <nav aria-label="Pagination" class="flex flex-wrap items-center justify-between gap-3">
        <?php if ($pageNumber > 1) : ?>
            <a href="<?= e($link($pageNumber - 1)) ?>" class="btn min-h-11" data-variant="outline" rel="prev">Page précédente</a>
        <?php else : ?>
            <span></span>
        <?php endif; ?>
        <p class="text-sm text-dim">Page <?= e($pageNumber) ?><?= $pageCount !== null ? ' sur ' . e($pageCount) : '' ?></p>
        <?php if ($hasNext) : ?>
            <a href="<?= e($link($pageNumber + 1)) ?>" class="btn min-h-11" data-variant="outline" rel="next">Page suivante</a>
        <?php else : ?>
            <span></span>
        <?php endif; ?>
    </nav>
<?php endif; ?>
