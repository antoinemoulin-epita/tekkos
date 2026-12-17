<?php
/**
 * Administration : journaux (admin_logs de C). Tableau au-delà de 640 px, cartes empilées en dessous.
 *
 * @var array $filters filtres validés
 * @var array{rows: list<array>, total: ?int, has_next: bool, error: bool}|null $result null : fonction de C absente
 * @var array<int, string> $userOptions
 */

$th = 'px-3 py-2 text-left text-sm font-medium text-dim';
$td = 'flex justify-between gap-4 px-3 py-1 sm:table-cell sm:py-3 before:shrink-0 before:text-sm before:text-dim before:content-[attr(data-label)] sm:before:content-none';
?>
<section class="grid gap-8">
    <header class="grid gap-2">
        <h1 class="text-4xl sm:text-5xl">Journaux</h1>
        <p class="text-dim">Actions enregistrées sur la plateforme, des plus récentes aux plus anciennes.</p>
    </header>
    <?= partial('admin-nav', ['current' => 'logs']) ?>

    <?php if ($result === null) : ?>
        <div class="empty rounded-lg border border-dashed border-line px-6 py-12" data-soon>
            <header>
                <h2 class="text-xl font-medium">Bientôt disponible</h2>
                <p class="text-dim">La consultation des journaux arrive bientôt.</p>
            </header>
        </div>
    <?php else : ?>
        <?= partial('admin-filters', ['path' => '/admin/logs.php', 'kind' => 'logs', 'filters' => $filters, 'userOptions' => $userOptions]) ?>

        <?php if ($result['error']) : ?>
            <div class="alert" data-variant="destructive" role="alert"><p>Les journaux ne peuvent pas être affichés pour le moment. Réessayez plus tard.</p></div>
        <?php elseif ($result['rows'] === []) : ?>
            <p class="text-dim" role="status">Aucune entrée pour ces filtres.</p>
        <?php else : ?>
            <table class="block w-full sm:table">
                <caption class="sr-only">Journal des actions</caption>
                <thead class="hidden sm:table-header-group">
                    <tr class="border-b border-line">
                        <th scope="col" class="<?= e($th) ?>">Date</th>
                        <th scope="col" class="<?= e($th) ?>">Utilisateur</th>
                        <th scope="col" class="<?= e($th) ?>">Action</th>
                        <th scope="col" class="<?= e($th) ?>">Adresse IP</th>
                    </tr>
                </thead>
                <tbody class="grid gap-3 sm:table-row-group">
                    <?php foreach ($result['rows'] as $row) : ?>
                        <?php $who = $row['email'] ?? (isset($row['user_id']) ? 'Compte n° ' . $row['user_id'] : 'Anonyme'); ?>
                        <tr class="block rounded-lg border border-line bg-surface py-2 sm:table-row sm:rounded-none sm:border-0 sm:border-b sm:bg-transparent">
                            <td class="<?= e($td) ?>" data-label="Date"><time datetime="<?= e(format_iso($row['created_at'] ?? null)) ?>"><?= e(format_date($row['created_at'] ?? null, true)) ?></time></td>
                            <td class="<?= e($td) ?>" data-label="Utilisateur"><span class="min-w-0 text-right wrap-anywhere sm:text-left"><?= e(adminview_cell($who)) ?></span></td>
                            <td class="<?= e($td) ?> font-mono text-sm" data-label="Action"><?= e(adminview_cell($row['action'] ?? null)) ?></td>
                            <td class="<?= e($td) ?> font-mono text-sm" data-label="Adresse IP"><?= e(adminview_cell($row['ip'] ?? null)) ?></td>
                        </tr>
                    <?php endforeach; ?>
                </tbody>
            </table>
        <?php endif; ?>

        <?= partial('admin-pager', [
            'path' => '/admin/logs.php',
            'query' => adminview_filter_query($filters),
            'pageNumber' => $filters['page'],
            'hasNext' => $result['has_next'],
            'pageCount' => $result['total'] !== null ? adminview_page_count($result['total']) : null,
        ]) ?>
    <?php endif; ?>
</section>
