<?php
/**
 * Modification du titre et de la description d'un document.
 *
 * @var array{id: int, title: string, type: ?string, date: string, date_iso: string} $doc
 * @var array{title: string, description: string} $old
 * @var array<string, string> $fieldErrors
 */
?>
<section class="mx-auto grid w-full max-w-2xl grid-cols-1 gap-6">
    <p><a href="/documents.php" class="inline-flex min-h-11 items-center text-sm text-dim underline underline-offset-4 hover:text-ink">Retour à mes documents</a></p>
    <div class="card">
        <header>
            <h1 class="text-4xl">Modifier un document</h1>
            <p class="flex flex-wrap items-center gap-2">
                <?= partial('doc-type', ['type' => $doc['type']]) ?>
                <span class="min-w-0 wrap-anywhere"><?= e($doc['title']) ?></span>
                <span class="text-dim">· déposé le <time datetime="<?= e($doc['date_iso']) ?>"><?= e($doc['date']) ?></time></span>
            </p>
        </header>
        <section>
            <form method="post" action="/documents.php" class="grid gap-6">
                <?= csrf_field() ?>
                <input type="hidden" name="action" value="update">
                <input type="hidden" name="id" value="<?= e($doc['id']) ?>">
                <?= partial('doc-fields', ['old' => $old, 'fieldErrors' => $fieldErrors, 'idPrefix' => 'edit-', 'titleRequired' => true]) ?>
                <div class="flex flex-col gap-3 sm:flex-row">
                    <button type="submit" class="btn" data-size="lg">Enregistrer</button>
                    <a href="/documents.php" class="btn" data-variant="outline" data-size="lg">Annuler</a>
                </div>
            </form>
        </section>
    </div>
</section>
