<?php
/**
 * Confirmation (sans JS) de la suppression d'un document par un administrateur.
 *
 * @var array{id: int, title: string, type: ?string, owner_email: string, date: string, date_iso: string} $doc
 * @var int|null $ownerFilter filtre de la liste d'origine (pour y revenir)
 */

$back = '/admin/documents.php' . ($ownerFilter !== null ? '?' . http_build_query(['user' => $ownerFilter]) : '');
?>
<section class="mx-auto grid w-full max-w-2xl grid-cols-1 gap-6">
    <p><a href="<?= e($back) ?>" class="text-sm text-dim underline underline-offset-4 hover:text-ink">Retour aux documents</a></p>
    <div class="card">
        <header>
            <h1 class="text-4xl">Supprimer ce document ?</h1>
            <p class="flex flex-wrap items-center gap-2">
                <?= partial('doc-type', ['type' => $doc['type']]) ?>
                <span class="min-w-0 wrap-anywhere"><?= e($doc['title']) ?></span>
            </p>
            <p class="text-dim">
                Déposé par <span class="wrap-anywhere"><?= e($doc['owner_email']) ?></span>
                le <time datetime="<?= e($doc['date_iso']) ?>"><?= e($doc['date']) ?></time>
            </p>
        </header>
        <section class="grid gap-6">
            <div class="alert" data-variant="destructive">
                <p>Le fichier et tous ses passages seront supprimés définitivement. Cette action est irréversible.</p>
            </div>
            <form method="post" action="/admin/documents.php" class="flex flex-col gap-3 sm:flex-row">
                <?= csrf_field() ?>
                <input type="hidden" name="action" value="delete">
                <input type="hidden" name="id" value="<?= e($doc['id']) ?>">
                <?php if ($ownerFilter !== null) : ?>
                    <input type="hidden" name="user" value="<?= e($ownerFilter) ?>">
                <?php endif; ?>
                <button type="submit" class="btn" data-variant="destructive" data-size="lg">Supprimer définitivement</button>
                <a href="<?= e($back) ?>" class="btn" data-variant="outline" data-size="lg">Annuler</a>
            </form>
        </section>
    </div>
</section>
