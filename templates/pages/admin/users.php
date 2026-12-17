<?php
/**
 * Administration : comptes. Tableau au-delà de 640 px, cartes empilées en dessous.
 *
 * @var list<array> $users comptes de la page (public_user : sans haché ni jetons)
 * @var int $total nombre de comptes correspondant à la recherche
 * @var string $search texte recherché dans l'e-mail
 * @var int $pageNumber
 * @var int $pageCount
 * @var int $adminId administrateur connecté (pas d'action sur lui-même)
 */

$th = 'px-3 py-2 text-left text-sm font-medium text-dim';
$td = 'flex justify-between gap-4 px-3 py-1 sm:table-cell sm:py-3 sm:align-middle before:shrink-0 before:text-sm before:text-dim before:content-[attr(data-label)] sm:before:content-none';
$listQuery = array_filter(['q' => $search, 'page' => $pageNumber > 1 ? $pageNumber : null]);
?>
<section class="grid gap-8">
    <header class="grid gap-2">
        <h1 class="text-4xl sm:text-5xl">Utilisateurs</h1>
        <p class="text-dim">Recherchez un compte, désactivez-le, réactivez-le ou supprimez-le.</p>
    </header>
    <?= partial('admin-nav', ['current' => 'users']) ?>

    <form method="get" action="/admin/users.php" role="search" class="flex flex-col gap-3 sm:flex-row sm:items-end">
        <div class="field grow">
            <label for="q" class="label">Rechercher par adresse e-mail</label>
            <input type="search" id="q" name="q" class="input" value="<?= e($search) ?>" maxlength="255" autocomplete="off">
        </div>
        <div class="flex gap-2">
            <button type="submit" class="btn min-h-11">Rechercher</button>
            <?php if ($search !== '') : ?>
                <a href="/admin/users.php" class="btn min-h-11" data-variant="outline">Effacer</a>
            <?php endif; ?>
        </div>
    </form>

    <p class="text-sm text-dim" role="status" data-user-total><?= e(format_number($total)) ?> <?= $total > 1 ? 'comptes' : 'compte' ?><?= $search !== '' ? ' pour « ' . e($search) . ' »' : '' ?></p>

    <?php if ($users === []) : ?>
        <div class="empty rounded-lg border border-dashed border-line px-6 py-12">
            <header>
                <h2 class="text-xl font-medium">Aucun compte trouvé</h2>
                <p class="text-dim">Essayez une autre partie de l'adresse e-mail.</p>
            </header>
        </div>
    <?php else : ?>
        <table class="block w-full sm:table">
            <caption class="sr-only">Comptes, du plus récent au plus ancien</caption>
            <thead class="hidden sm:table-header-group">
                <tr class="border-b border-line">
                    <th scope="col" class="<?= e($th) ?>">Adresse e-mail</th>
                    <th scope="col" class="<?= e($th) ?>">Nom</th>
                    <th scope="col" class="<?= e($th) ?>">Rôle</th>
                    <th scope="col" class="<?= e($th) ?>">État</th>
                    <th scope="col" class="<?= e($th) ?>">Créé le</th>
                    <th scope="col" class="<?= e($th) ?>"><span class="sr-only">Actions</span></th>
                </tr>
            </thead>
            <tbody class="grid gap-3 sm:table-row-group">
                <?php foreach ($users as $row) : ?>
                    <?php $name = trim(($row['first_name'] ?? '') . ' ' . ($row['last_name'] ?? '')); ?>
                    <tr class="block rounded-lg border border-line bg-surface py-2 sm:table-row sm:rounded-none sm:border-0 sm:border-b sm:bg-transparent" data-user-email="<?= e($row['email']) ?>">
                        <td class="<?= e($td) ?>" data-label="E-mail"><span class="min-w-0 text-right wrap-anywhere sm:text-left"><?= e($row['email']) ?></span></td>
                        <td class="<?= e($td) ?>" data-label="Nom"><span class="min-w-0 text-right wrap-anywhere sm:text-left"><?= e($name !== '' ? $name : '—') ?></span></td>
                        <td class="<?= e($td) ?>" data-label="Rôle"><?= $row['role'] === 'admin' ? 'Administrateur' : 'Utilisateur' ?></td>
                        <td class="<?= e($td) ?>" data-label="État">
                            <span class="flex flex-wrap justify-end gap-1 sm:justify-start">
                                <span class="badge" data-variant="<?= $row['is_active'] ? 'secondary' : 'destructive' ?>" data-user-state><?= $row['is_active'] ? 'Actif' : 'Désactivé' ?></span>
                                <?php if (!$row['is_verified']) : ?>
                                    <span class="badge" data-variant="outline">Non validé</span>
                                <?php endif; ?>
                            </span>
                        </td>
                        <td class="<?= e($td) ?>" data-label="Créé le"><time datetime="<?= e(format_iso($row['created_at'])) ?>"><?= e(format_date($row['created_at'])) ?></time></td>
                        <td class="flex flex-wrap justify-end gap-2 px-3 pt-3 pb-1 sm:table-cell sm:py-3 sm:text-right">
                            <?php if ($row['id'] === $adminId) : ?>
                                <span class="text-sm text-dim">Votre compte</span>
                            <?php else : ?>
                                <span class="inline-flex flex-wrap justify-end gap-2">
                                    <a href="/admin/documents.php?<?= e(http_build_query(['user' => $row['id']])) ?>" class="btn min-h-11" data-variant="ghost">
                                        Documents<span class="sr-only"> de <?= e($row['email']) ?></span>
                                    </a>
                                    <?php if ($row['is_active']) : ?>
                                        <a href="/admin/users.php?<?= e(http_build_query(['confirm' => 'disable', 'id' => $row['id']] + $listQuery)) ?>" class="btn min-h-11" data-variant="outline">
                                            Désactiver<span class="sr-only"> <?= e($row['email']) ?></span>
                                        </a>
                                    <?php else : ?>
                                        <form method="post" action="/admin/users.php" class="m-0">
                                            <?= csrf_field() ?>
                                            <input type="hidden" name="action" value="enable">
                                            <input type="hidden" name="id" value="<?= e($row['id']) ?>">
                                            <input type="hidden" name="q" value="<?= e($search) ?>">
                                            <input type="hidden" name="page" value="<?= e($pageNumber) ?>">
                                            <button type="submit" class="btn min-h-11" data-variant="outline">Réactiver<span class="sr-only"> <?= e($row['email']) ?></span></button>
                                        </form>
                                    <?php endif; ?>
                                    <a href="/admin/users.php?<?= e(http_build_query(['confirm' => 'delete', 'id' => $row['id']] + $listQuery)) ?>" class="btn min-h-11" data-variant="destructive">
                                        Supprimer<span class="sr-only"> <?= e($row['email']) ?></span>
                                    </a>
                                </span>
                            <?php endif; ?>
                        </td>
                    </tr>
                <?php endforeach; ?>
            </tbody>
        </table>
    <?php endif; ?>

    <?= partial('admin-pager', [
        'path' => '/admin/users.php',
        'query' => ['q' => $search],
        'pageNumber' => $pageNumber,
        'hasNext' => $pageNumber < $pageCount,
        'pageCount' => $pageCount,
    ]) ?>
</section>
