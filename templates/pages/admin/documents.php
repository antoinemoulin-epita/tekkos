<?php
/**
 * Administration : documents de tous les utilisateurs. Tableau au-delà de 640 px, cartes empilées en dessous.
 *
 * @var list<array{id: int, title: string, type: ?string, owner_id: int, owner_email: string, chunk_count: ?int, date: string, date_iso: string}> $documents
 * @var int|null $total nombre total (null si B ne le donne pas)
 * @var bool $hasNext
 * @var int $pageNumber
 * @var int|null $pageCount
 * @var int|null $ownerFilter
 * @var string|null $ownerEmail
 */

$th = 'px-3 py-2 text-left text-sm font-medium text-dim';
$td = 'flex justify-between gap-4 px-3 py-1 sm:table-cell sm:py-3 sm:align-middle before:shrink-0 before:text-sm before:text-dim before:content-[attr(data-label)] sm:before:content-none';
$showChunks = $documents !== [] && $documents[0]['chunk_count'] !== null;
?>
<section class="grid gap-8">
    <header class="grid gap-2">
        <h1 class="text-4xl sm:text-5xl">Documents</h1>
        <p class="text-dim">
            <?php if ($ownerEmail !== null) : ?>
                Documents de <span class="wrap-anywhere text-ink"><?= e($ownerEmail) ?></span>.
                <a href="/admin/documents.php" class="underline underline-offset-4 hover:text-ink">Voir tous les documents</a>
            <?php else : ?>
                Documents de tous les utilisateurs, du plus récent au plus ancien.
            <?php endif; ?>
        </p>
    </header>
    <?= partial('admin-nav', ['current' => 'documents']) ?>

    <?php if ($total !== null) : ?>
        <p class="text-sm text-dim" data-document-total><?= e(format_number($total)) ?> document<?= $total > 1 ? 's' : '' ?></p>
    <?php endif; ?>

    <?php if ($documents === []) : ?>
        <div class="empty rounded-lg border border-dashed border-line px-6 py-12">
            <header>
                <h2 class="text-xl font-medium">Aucun document</h2>
                <p class="text-dim">Aucun document n'a été déposé<?= $ownerEmail !== null ? ' par ce compte' : '' ?>.</p>
            </header>
        </div>
    <?php else : ?>
        <table class="block w-full sm:table">
            <caption class="sr-only">Documents, du plus récent au plus ancien</caption>
            <thead class="hidden sm:table-header-group">
                <tr class="border-b border-line">
                    <th scope="col" class="<?= e($th) ?>">Titre</th>
                    <th scope="col" class="<?= e($th) ?>">Type</th>
                    <th scope="col" class="<?= e($th) ?>">Propriétaire</th>
                    <?php if ($showChunks) : ?>
                        <th scope="col" class="<?= e($th) ?>">Passages</th>
                    <?php endif; ?>
                    <th scope="col" class="<?= e($th) ?>">Déposé le</th>
                    <th scope="col" class="<?= e($th) ?>"><span class="sr-only">Actions</span></th>
                </tr>
            </thead>
            <tbody class="grid gap-3 sm:table-row-group">
                <?php foreach ($documents as $doc) : ?>
                    <tr class="block rounded-lg border border-line bg-surface py-2 sm:table-row sm:rounded-none sm:border-0 sm:border-b sm:bg-transparent" data-document-id="<?= e($doc['id']) ?>">
                        <td class="<?= e($td) ?>" data-label="Titre"><span class="min-w-0 text-right wrap-anywhere sm:text-left"><?= e($doc['title']) ?></span></td>
                        <td class="<?= e($td) ?>" data-label="Type"><?= partial('doc-type', ['type' => $doc['type']]) ?></td>
                        <td class="<?= e($td) ?>" data-label="Propriétaire">
                            <a href="/admin/documents.php?<?= e(http_build_query(['user' => $doc['owner_id']])) ?>" class="min-w-0 text-right underline underline-offset-4 wrap-anywhere hover:text-ink sm:text-left"><?= e($doc['owner_email']) ?></a>
                        </td>
                        <?php if ($showChunks) : ?>
                            <td class="<?= e($td) ?> tabular" data-label="Passages"><?= e(format_number((int) $doc['chunk_count'])) ?></td>
                        <?php endif; ?>
                        <td class="<?= e($td) ?>" data-label="Déposé le"><time datetime="<?= e($doc['date_iso']) ?>"><?= e($doc['date']) ?></time></td>
                        <td class="flex justify-end px-3 pt-3 pb-1 sm:table-cell sm:py-3 sm:text-right">
                            <a href="/admin/documents.php?<?= e(http_build_query(array_filter(['delete' => $doc['id'], 'user' => $ownerFilter]))) ?>" class="btn min-h-11" data-variant="destructive">
                                Supprimer<span class="sr-only"> « <?= e($doc['title']) ?> »</span>
                            </a>
                        </td>
                    </tr>
                <?php endforeach; ?>
            </tbody>
        </table>
    <?php endif; ?>

    <?= partial('admin-pager', [
        'path' => '/admin/documents.php',
        'query' => ['user' => $ownerFilter],
        'pageNumber' => $pageNumber,
        'hasNext' => $hasNext,
        'pageCount' => $pageCount,
    ]) ?>
</section>
