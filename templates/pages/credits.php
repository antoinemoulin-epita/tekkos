<?php
/**
 * Crédits : solde, requêtes gratuites, abonnement, offres (pack et abonnement).
 * Chaque bloc affiche « bientôt disponible » tant que la fonction de C correspondante manque (CONTRACTS C-02).
 *
 * @var array{credits: ?int, free_left: ?int, subscription: ?array{plan: string, until: string, until_iso: string}}|null $status
 * @var bool $statusAvailable get_credit_status() existe
 * @var array<string, array{id: string, type: string, label: string, credits: ?int, price_ht: string, price_ttc: string}>|null $offers
 * @var bool $canBuy list_offers() et purchase_offer() existent
 */
?>
<section class="grid gap-8">
    <header class="grid gap-2">
        <h1 class="text-4xl sm:text-5xl">Crédits</h1>
        <p class="text-dim">Chaque question posée à l'assistant consomme des crédits. Les achats sont simulés : aucun paiement réel.</p>
        <p><a href="/purchases.php" class="inline-flex min-h-11 items-center text-sm underline underline-offset-4 hover:text-ink">Voir mes achats et mes factures</a></p>
    </header>

    <section class="card" aria-labelledby="balance-title">
        <header>
            <h2 id="balance-title" class="text-2xl">Mon solde</h2>
        </header>
        <section>
            <?php if (!$statusAvailable) : ?>
                <p class="text-dim" data-soon>Le suivi des crédits est bientôt disponible.</p>
            <?php elseif ($status === null) : ?>
                <p class="text-dim" role="status">Le solde ne peut pas être affiché pour le moment. Réessayez plus tard.</p>
            <?php else : ?>
                <dl class="grid gap-4 sm:grid-cols-3">
                    <div class="rounded-md border border-line p-4">
                        <dt class="text-sm text-dim">Crédits</dt>
                        <dd class="tabular text-3xl text-ink" data-credits><?= e($status['credits'] !== null ? format_number($status['credits']) : '—') ?></dd>
                    </div>
                    <div class="rounded-md border border-line p-4">
                        <dt class="text-sm text-dim">Requêtes gratuites restantes</dt>
                        <dd class="tabular text-3xl text-ink" data-free-left><?= e($status['free_left'] !== null ? format_number($status['free_left']) : '—') ?></dd>
                    </div>
                    <div class="rounded-md border border-line p-4">
                        <dt class="text-sm text-dim">Abonnement</dt>
                        <dd class="text-ink" data-subscription>
                            <?php if ($status['subscription'] === null) : ?>
                                Aucun abonnement en cours
                            <?php else : ?>
                                <?= e($status['subscription']['plan']) ?>
                                <?php if ($status['subscription']['until'] !== '') : ?>
                                    <span class="block text-sm text-dim">jusqu'au <time datetime="<?= e($status['subscription']['until_iso']) ?>"><?= e($status['subscription']['until']) ?></time></span>
                                <?php endif; ?>
                            <?php endif; ?>
                        </dd>
                    </div>
                </dl>
            <?php endif; ?>
        </section>
    </section>

    <section class="grid gap-4" aria-labelledby="offers-title">
        <h2 id="offers-title" class="text-3xl">Offres</h2>
        <?php if ($offers === null) : ?>
            <div class="empty rounded-lg border border-dashed border-line px-6 py-12" data-soon>
                <header>
                    <h3 class="text-xl font-medium">Bientôt disponible</h3>
                    <p class="text-dim">L'achat de crédits et les abonnements arrivent bientôt.</p>
                </header>
            </div>
        <?php elseif ($offers === []) : ?>
            <p class="text-dim">Aucune offre n'est proposée pour le moment.</p>
        <?php else : ?>
            <ul class="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 stage:grid-cols-2">
                <?php foreach ($offers as $offer) : ?>
                    <li class="card" data-offer="<?= e($offer['id']) ?>">
                        <header>
                            <p class="text-sm text-dim"><?= $offer['type'] === 'subscription' ? 'Abonnement' : 'Pack de crédits' ?></p>
                            <h3 class="text-2xl"><?= e($offer['label']) ?></h3>
                            <?php if ($offer['credits'] !== null) : ?>
                                <p><span class="tabular text-ink"><?= e(format_number($offer['credits'])) ?></span> crédits</p>
                            <?php endif; ?>
                        </header>
                        <section>
                            <p class="tabular text-3xl text-ink"><?= e($offer['price_ttc']) ?> <span class="text-sm text-dim">TTC</span></p>
                            <p class="tabular text-sm text-dim"><?= e($offer['price_ht']) ?> HT</p>
                        </section>
                        <footer>
                            <?php if ($canBuy) : ?>
                                <a href="/credits.php?<?= e(http_build_query(['offer' => $offer['id']])) ?>" class="btn min-h-11 w-full">
                                    Choisir<span class="sr-only"> l'offre « <?= e($offer['label']) ?> »</span>
                                </a>
                            <?php else : ?>
                                <p class="text-sm text-dim">Achat bientôt disponible.</p>
                            <?php endif; ?>
                        </footer>
                    </li>
                <?php endforeach; ?>
            </ul>
        <?php endif; ?>
    </section>
</section>
