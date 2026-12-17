<?php
/**
 * Confirmation d'un achat simulé (sans JS) : récapitulatif de l'offre, adresse de facturation
 * (nécessaire à la facture électronique de C), puis formulaire POST avec jeton CSRF.
 *
 * @var array{id: string, type: string, label: string, credits: ?int, price_ht: string, price_ttc: string} $offer
 * @var array<string, string> $billing valeurs saisies
 * @var array<string, string> $fieldErrors erreurs par champ
 * @var string|null $purchaseError message humain d'un refus de C
 */
?>
<section class="mx-auto grid w-full max-w-2xl grid-cols-1 gap-6">
    <p><a href="/credits.php" class="text-sm text-dim underline underline-offset-4 hover:text-ink">Retour aux offres</a></p>
    <div class="card">
        <header>
            <h1 class="text-4xl">Confirmer l'achat</h1>
            <p><?= $offer['type'] === 'subscription' ? 'Abonnement' : 'Pack de crédits' ?> « <span class="wrap-anywhere"><?= e($offer['label']) ?></span> »</p>
        </header>
        <section class="grid gap-6">
            <dl class="grid gap-3 sm:grid-cols-3">
                <?php if ($offer['credits'] !== null) : ?>
                    <div>
                        <dt class="text-sm text-dim">Crédits</dt>
                        <dd class="tabular text-xl text-ink"><?= e(format_number($offer['credits'])) ?></dd>
                    </div>
                <?php endif; ?>
                <div>
                    <dt class="text-sm text-dim">Prix HT</dt>
                    <dd class="tabular text-xl text-ink"><?= e($offer['price_ht']) ?></dd>
                </div>
                <div>
                    <dt class="text-sm text-dim">Prix TTC</dt>
                    <dd class="tabular text-xl text-ink"><?= e($offer['price_ttc']) ?></dd>
                </div>
            </dl>

            <div class="alert">
                <p>Paiement simulé : aucune somme ne sera débitée. Une facture PDF et XML sera disponible dans vos achats.</p>
            </div>

            <?php if ($purchaseError !== null) : ?>
                <div class="alert" data-variant="destructive" role="alert">
                    <p><?= e($purchaseError) ?></p>
                </div>
            <?php endif; ?>

            <form method="post" action="/credits.php" class="grid gap-6">
                <?= csrf_field() ?>
                <input type="hidden" name="action" value="purchase">
                <input type="hidden" name="offer" value="<?= e($offer['id']) ?>">
                <fieldset class="grid gap-4">
                    <legend class="mb-2 text-xl">Adresse de facturation</legend>
                    <?php foreach (BILLING_FIELDS as $key => $field) : ?>
                        <?= partial('form-field', [
                            'name' => $key,
                            'id' => 'billing-' . $key,
                            'label' => $field['label'],
                            'value' => $billing[$key] ?? '',
                            'error' => $fieldErrors[$key] ?? null,
                            'maxlength' => $field['max'],
                            'autocomplete' => $field['autocomplete'],
                        ]) ?>
                    <?php endforeach; ?>
                </fieldset>
                <div class="flex flex-col gap-3 sm:flex-row">
                    <button type="submit" class="btn" data-size="lg">Confirmer l'achat simulé</button>
                    <a href="/credits.php" class="btn" data-variant="outline" data-size="lg">Annuler</a>
                </div>
            </form>
        </section>
    </div>
</section>
