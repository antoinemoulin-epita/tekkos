<?php
/**
 * Administration : coûts IA (admin_costs de C). Tableau au-delà de 640 px, cartes empilées en dessous.
 *
 * @var array $filters filtres validés
 * @var array{rows: list<array>, total: ?int, has_next: bool, error: bool}|null $result null : fonction de C absente
 * @var array<int, string> $userOptions
 */

$th = 'px-3 py-2 text-left text-sm font-medium text-dim';
$td = 'flex justify-between gap-4 px-3 py-1 sm:table-cell sm:py-3 before:shrink-0 before:text-sm before:text-dim before:content-[attr(data-label)] sm:before:content-none';
$columns = [
    'day' => ['label' => 'Période', 'decimals' => 0],
    'email' => ['label' => 'Utilisateur', 'decimals' => 0],
    'model' => ['label' => 'Modèle', 'decimals' => 0],
    'requests' => ['label' => 'Requêtes', 'decimals' => 0],
    'tokens_in' => ['label' => 'Jetons entrée', 'decimals' => 0],
    'tokens_out' => ['label' => 'Jetons sortie', 'decimals' => 0],
    'cost' => ['label' => 'Coût (€)', 'decimals' => 4],
];
if ($result !== null && $result['rows'] !== []) {
    $present = array_merge(...array_map('array_keys', $result['rows']));
    $columns = array_filter($columns, static fn (string $key): bool => in_array($key, $present, true), ARRAY_FILTER_USE_KEY);
}
?>
<section class="grid gap-8">
    <header class="grid gap-2">
        <h1 class="text-4xl sm:text-5xl">Coûts IA</h1>
        <p class="text-dim">Coût des requêtes à l'IA par utilisateur, par modèle ou par jour.</p>
    </header>
    <?= partial('admin-nav', ['current' => 'costs']) ?>

    <?php if ($result === null) : ?>
        <div class="empty rounded-lg border border-dashed border-line px-6 py-12" data-soon>
            <header>
                <h2 class="text-xl font-medium">Bientôt disponible</h2>
                <p class="text-dim">Le suivi des coûts IA arrive bientôt.</p>
            </header>
        </div>
    <?php else : ?>
        <?= partial('admin-filters', ['path' => '/admin/costs.php', 'kind' => 'costs', 'filters' => $filters, 'userOptions' => $userOptions]) ?>

        <?php if ($result['error']) : ?>
            <div class="alert" data-variant="destructive" role="alert"><p>Les coûts ne peuvent pas être affichés pour le moment. Réessayez plus tard.</p></div>
        <?php elseif ($result['rows'] === []) : ?>
            <p class="text-dim" role="status">Aucune requête IA pour ces filtres.</p>
        <?php else : ?>
            <table class="block w-full sm:table">
                <caption class="sr-only">Coûts IA</caption>
                <thead class="hidden sm:table-header-group">
                    <tr class="border-b border-line">
                        <?php foreach ($columns as $column) : ?>
                            <th scope="col" class="<?= e($th) ?>"><?= e($column['label']) ?></th>
                        <?php endforeach; ?>
                    </tr>
                </thead>
                <tbody class="grid gap-3 sm:table-row-group">
                    <?php foreach ($result['rows'] as $row) : ?>
                        <tr class="block rounded-lg border border-line bg-surface py-2 sm:table-row sm:rounded-none sm:border-0 sm:border-b sm:bg-transparent">
                            <?php foreach ($columns as $key => $column) : ?>
                                <td class="<?= e($td) ?> tabular" data-label="<?= e($column['label']) ?>"><span class="min-w-0 text-right wrap-anywhere sm:text-left"><?= e(adminview_cell($row[$key] ?? null, $column['decimals'])) ?></span></td>
                            <?php endforeach; ?>
                        </tr>
                    <?php endforeach; ?>
                </tbody>
            </table>
        <?php endif; ?>

        <?= partial('admin-pager', [
            'path' => '/admin/costs.php',
            'query' => adminview_filter_query($filters),
            'pageNumber' => $filters['page'],
            'hasNext' => $result['has_next'],
            'pageCount' => $result['total'] !== null ? adminview_page_count($result['total']) : null,
        ]) ?>
    <?php endif; ?>
</section>
