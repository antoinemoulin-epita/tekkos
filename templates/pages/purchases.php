<?php
/**
 * Historique des achats et factures. Sous 640 px, chaque achat est une carte empilée ; au-delà, une ligne de tableau.
 *
 * @var bool $available list_purchases() existe
 * @var list<array{id: ?int, label: string, credits: ?int, amount: string, number: ?string, date: string, date_iso: string}>|null $purchases
 * @var bool $invoicesAvailable get_invoice_file() existe
 */

$th = 'px-3 py-2 text-left text-sm font-medium text-dim';
$td = 'flex justify-between gap-4 px-3 py-1 sm:table-cell sm:py-3 before:text-sm before:text-dim before:content-[attr(data-label)] sm:before:content-none';
?>
<section class="grid gap-8">
    <header class="grid gap-2">
        <h1 class="text-4xl sm:text-5xl">Mes achats</h1>
        <p class="text-dim">Historique de vos achats simulés et de leurs factures.</p>
        <p><a href="/credits.php" class="inline-flex min-h-11 items-center text-sm underline underline-offset-4 hover:text-ink">Acheter des crédits</a></p>
    </header>

    <?php if (!$available) : ?>
        <div class="empty rounded-lg border border-dashed border-line px-6 py-12" data-soon>
            <header>
                <h2 class="text-xl font-medium">Bientôt disponible</h2>
                <p class="text-dim">L'historique des achats et le téléchargement des factures arrivent bientôt.</p>
            </header>
        </div>
    <?php elseif ($purchases === null) : ?>
        <div class="alert" data-variant="destructive" role="alert">
            <p>L'historique ne peut pas être affiché pour le moment. Réessayez plus tard.</p>
        </div>
    <?php elseif ($purchases === []) : ?>
        <div class="empty rounded-lg border border-dashed border-line px-6 py-12">
            <header>
                <h2 class="text-xl font-medium">Aucun achat pour l'instant</h2>
                <p class="text-dim">Vos achats et leurs factures apparaîtront ici.</p>
            </header>
            <footer class="mt-4">
                <a href="/credits.php" class="btn">Voir les offres</a>
            </footer>
        </div>
    <?php else : ?>
        <table class="block w-full sm:table">
            <caption class="sr-only">Achats, du plus récent au plus ancien</caption>
            <thead class="hidden sm:table-header-group">
                <tr class="border-b border-line">
                    <th scope="col" class="<?= e($th) ?>">Date</th>
                    <th scope="col" class="<?= e($th) ?>">Offre</th>
                    <th scope="col" class="<?= e($th) ?>">Crédits</th>
                    <th scope="col" class="<?= e($th) ?>">Montant TTC</th>
                    <th scope="col" class="<?= e($th) ?>">Facture</th>
                </tr>
            </thead>
            <tbody class="grid gap-3 sm:table-row-group">
                <?php foreach ($purchases as $purchase) : ?>
                    <tr class="block rounded-lg border border-line bg-surface py-2 sm:table-row sm:rounded-none sm:border-0 sm:border-b sm:bg-transparent" data-purchase-id="<?= e($purchase['id']) ?>">
                        <td class="<?= e($td) ?>" data-label="Date"><time datetime="<?= e($purchase['date_iso']) ?>"><?= e($purchase['date']) ?></time></td>
                        <td class="<?= e($td) ?>" data-label="Offre"><span class="min-w-0 wrap-anywhere"><?= e($purchase['label']) ?></span></td>
                        <td class="<?= e($td) ?> tabular" data-label="Crédits"><?= e($purchase['credits'] !== null ? format_number($purchase['credits']) : '—') ?></td>
                        <td class="<?= e($td) ?> tabular" data-label="Montant TTC"><?= e($purchase['amount']) ?></td>
                        <td class="<?= e($td) ?>" data-label="Facture">
                            <?php if ($invoicesAvailable && $purchase['id'] !== null) : ?>
                                <span class="flex flex-wrap gap-2">
                                    <?php foreach (INVOICE_FORMATS as $format) : ?>
                                        <a class="btn min-h-11" data-variant="outline" href="/invoice.php?<?= e(http_build_query(['purchase' => $purchase['id'], 'format' => $format])) ?>">
                                            <?= e(strtoupper($format)) ?><span class="sr-only"> : facture de l'achat du <?= e($purchase['date']) ?></span>
                                        </a>
                                    <?php endforeach; ?>
                                </span>
                            <?php else : ?>
                                <span class="text-sm text-dim">Bientôt disponible</span>
                            <?php endif; ?>
                        </td>
                    </tr>
                <?php endforeach; ?>
            </tbody>
        </table>
    <?php endif; ?>
</section>
