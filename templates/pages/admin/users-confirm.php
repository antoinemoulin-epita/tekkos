<?php
/**
 * Confirmation (sans JS) d'une désactivation ou d'une suppression de compte, puis formulaire POST avec jeton CSRF.
 *
 * @var string $mode disable | delete
 * @var array $target compte visé (public_user)
 * @var int $documentCount nombre de ses documents (suppression seulement)
 * @var string $search recherche de la liste d'origine (pour y revenir)
 * @var int $pageNumber page de la liste d'origine
 */

$isDelete = $mode === 'delete';
$back = '/admin/users.php' . (($q = http_build_query(array_filter(['q' => $search, 'page' => $pageNumber > 1 ? $pageNumber : null]))) !== '' ? '?' . $q : '');
?>
<section class="mx-auto grid w-full max-w-2xl grid-cols-1 gap-6">
    <p><a href="<?= e($back) ?>" class="text-sm text-dim underline underline-offset-4 hover:text-ink">Retour aux utilisateurs</a></p>
    <div class="card">
        <header>
            <h1 class="text-4xl"><?= $isDelete ? 'Supprimer ce compte ?' : 'Désactiver ce compte ?' ?></h1>
            <p class="wrap-anywhere"><?= e($target['email']) ?></p>
        </header>
        <section class="grid gap-6">
            <div class="alert" data-variant="destructive">
                <?php if ($isDelete) : ?>
                    <p>
                        Le compte, ses <?= e(format_number($documentCount)) ?> document<?= $documentCount > 1 ? 's' : '' ?> (fichiers compris),
                        ses passages, ses jetons API, ses requêtes et ses achats seront supprimés définitivement. Cette action est irréversible.
                    </p>
                <?php else : ?>
                    <p>La personne sera déconnectée à sa prochaine action et ne pourra plus se connecter. Vous pourrez réactiver le compte à tout moment.</p>
                <?php endif; ?>
            </div>
            <form method="post" action="/admin/users.php" class="flex flex-col gap-3 sm:flex-row">
                <?= csrf_field() ?>
                <input type="hidden" name="action" value="<?= e($mode) ?>">
                <input type="hidden" name="id" value="<?= e($target['id']) ?>">
                <input type="hidden" name="q" value="<?= e($search) ?>">
                <input type="hidden" name="page" value="<?= e($pageNumber) ?>">
                <button type="submit" class="btn" data-variant="destructive" data-size="lg"><?= $isDelete ? 'Supprimer définitivement' : 'Désactiver le compte' ?></button>
                <a href="<?= e($back) ?>" class="btn" data-variant="outline" data-size="lg">Annuler</a>
            </form>
        </section>
    </div>
</section>
