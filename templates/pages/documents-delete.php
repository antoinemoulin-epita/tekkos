<?php
/**
 * Confirmation de suppression (sans JS) : la page explique ce qui sera supprimé,
 * puis un formulaire POST avec jeton CSRF supprime vraiment.
 *
 * @var array{id: int, title: string, type: ?string, date: string, date_iso: string} $doc
 */
?>
<section class="mx-auto grid w-full max-w-2xl grid-cols-1 gap-6">
    <p><a href="/documents.php" class="inline-flex min-h-11 items-center text-sm text-dim underline underline-offset-4 hover:text-ink">Retour à mes documents</a></p>
    <div class="card">
        <header>
            <h1 class="text-4xl">Supprimer ce document ?</h1>
            <p class="flex flex-wrap items-center gap-2">
                <?= partial('doc-type', ['type' => $doc['type']]) ?>
                <span class="min-w-0 wrap-anywhere"><?= e($doc['title']) ?></span>
                <span class="text-dim">· déposé le <time datetime="<?= e($doc['date_iso']) ?>"><?= e($doc['date']) ?></time></span>
            </p>
        </header>
        <section class="grid gap-6">
            <div class="alert" data-variant="destructive">
                <p>Le fichier et tous ses passages seront supprimés définitivement. L'assistant ne pourra plus s'en servir. Cette action est irréversible.</p>
            </div>
            <form method="post" action="/documents.php" class="flex flex-col gap-3 sm:flex-row">
                <?= csrf_field() ?>
                <input type="hidden" name="action" value="delete">
                <input type="hidden" name="id" value="<?= e($doc['id']) ?>">
                <button type="submit" class="btn" data-variant="destructive" data-size="lg">Supprimer définitivement</button>
                <a href="/documents.php" class="btn" data-variant="outline" data-size="lg">Annuler</a>
            </form>
        </section>
    </div>
</section>
