<?php
/**
 * Administration : statut des fournisseurs IA et interrupteur de panne simulée (M9).
 * Tableau au-delà de 640 px, cartes empilées en dessous. L'état « ok » est écrit en toutes lettres (jamais la couleur seule).
 *
 * Avec JS, le front peut lire le même état en JSON (GET avec Accept: application/json) et poster state=on|off
 * avec l'en-tête X-CSRF-Token. Points d'accroche : [data-ai-status], [data-provider], [data-chaos],
 * [data-chaos-state] (on, off ou unknown).
 *
 * @var array{rows: list<array{provider: string, model: string, ok: bool, latency_ms: ?int}>, error: bool}|null $providers null : ai_status() absente
 * @var array{on: ?bool, until: ?string, available: bool} $chaos
 */

$th = 'px-3 py-2 text-left text-sm font-medium text-dim';
$td = 'flex justify-between gap-4 px-3 py-1 sm:table-cell sm:py-3 before:shrink-0 before:text-sm before:text-dim before:content-[attr(data-label)] sm:before:content-none';
$chaosState = match ($chaos['on']) {
    true => 'on',
    false => 'off',
    null => 'unknown',
};
?>
<section class="grid gap-8">
    <header class="grid gap-2">
        <h1 class="text-4xl sm:text-5xl">Statut IA</h1>
        <p class="text-dim">État des fournisseurs d'IA et simulation d'une panne pour la démonstration.</p>
    </header>
    <?= partial('admin-nav', ['current' => 'status']) ?>

    <section class="grid gap-4" aria-labelledby="providers-heading" data-ai-status>
        <h2 id="providers-heading" class="text-2xl">Fournisseurs</h2>
        <?php if ($providers === null) : ?>
            <div class="empty rounded-lg border border-dashed border-line px-6 py-10" data-soon>
                <header>
                    <h3 class="text-xl font-medium">Bientôt disponible</h3>
                    <p class="text-dim">Le statut des fournisseurs (modèle, état, latence) arrive bientôt.</p>
                </header>
            </div>
        <?php elseif ($providers['error']) : ?>
            <div class="alert" data-variant="destructive" role="alert"><p>Le statut des fournisseurs ne peut pas être affiché pour le moment. Réessayez plus tard.</p></div>
        <?php elseif ($providers['rows'] === []) : ?>
            <p class="text-dim" role="status">Aucun fournisseur configuré.</p>
        <?php else : ?>
            <table class="block w-full sm:table">
                <caption class="sr-only">Fournisseurs d'IA</caption>
                <thead class="hidden sm:table-header-group">
                    <tr class="border-b border-line">
                        <th scope="col" class="<?= e($th) ?>">Fournisseur</th>
                        <th scope="col" class="<?= e($th) ?>">Modèle</th>
                        <th scope="col" class="<?= e($th) ?>">État</th>
                        <th scope="col" class="<?= e($th) ?>">Latence</th>
                    </tr>
                </thead>
                <tbody class="grid gap-3 sm:table-row-group">
                    <?php foreach ($providers['rows'] as $row) : ?>
                        <tr class="block rounded-lg border border-line bg-surface py-2 sm:table-row sm:rounded-none sm:border-0 sm:border-b sm:bg-transparent"
                            data-provider="<?= e($row['provider']) ?>" data-provider-ok="<?= $row['ok'] ? '1' : '0' ?>">
                            <td class="<?= e($td) ?>" data-label="Fournisseur"><span class="min-w-0 text-right wrap-anywhere sm:text-left"><?= e($row['provider']) ?></span></td>
                            <td class="<?= e($td) ?>" data-label="Modèle"><span class="min-w-0 text-right font-mono text-sm wrap-anywhere sm:text-left"><?= e($row['model']) ?></span></td>
                            <td class="<?= e($td) ?>" data-label="État">
                                <span class="badge rounded-md border px-2 py-0.5 text-xs <?= $row['ok'] ? 'border-line text-ink' : 'border-alert/60 text-alert' ?>">
                                    <?= $row['ok'] ? 'Disponible' : 'Indisponible' ?>
                                </span>
                            </td>
                            <td class="<?= e($td) ?> tabular" data-label="Latence"><span class="min-w-0 text-right sm:text-left"><?= e(statusview_latency_label($row['latency_ms'])) ?></span></td>
                        </tr>
                    <?php endforeach; ?>
                </tbody>
            </table>
        <?php endif; ?>
    </section>

    <section class="card" aria-labelledby="chaos-heading" data-chaos data-chaos-state="<?= e($chaosState) ?>">
        <header>
            <h2 id="chaos-heading" class="text-2xl">Simuler une panne du fournisseur principal</h2>
            <p>
                Pour la démonstration : le fournisseur principal échoue volontairement et les réponses arrivent par le fournisseur de secours.
                La panne se coupe seule après <?= e(STATUS_CHAOS_MINUTES) ?> minutes. Chaque lancement et chaque arrêt sont journalisés.
            </p>
        </header>
        <section class="grid gap-4">
            <?php if (!$chaos['available']) : ?>
                <div class="alert" data-soon>
                    <p>Bientôt disponible : la simulation de panne attend la fonction prévue côté IA. L'interrupteur est désactivé en attendant.</p>
                </div>
                <div class="flex flex-col gap-3 sm:flex-row">
                    <button type="button" class="btn min-h-11" data-variant="destructive" disabled aria-describedby="chaos-heading">Simuler une panne</button>
                </div>
            <?php else : ?>
                <p role="status" data-chaos-label>
                    <?php if ($chaos['on'] === true) : ?>
                        <strong>Panne simulée en cours.</strong>
                        <?php if ($chaos['until'] !== null) : ?>
                            Elle se coupe seule à <time datetime="<?= e($chaos['until']) ?>"><?= e(format_date($chaos['until'], true)) ?></time>.
                        <?php endif; ?>
                    <?php elseif ($chaos['on'] === false) : ?>
                        Aucune panne simulée : le fournisseur principal répond normalement.
                    <?php else : ?>
                        État de la panne simulée inconnu : il n'est pas encore lisible. Vous pouvez la lancer ou l'arrêter.
                    <?php endif; ?>
                </p>
                <div class="flex flex-col gap-3 sm:flex-row">
                    <?php if ($chaos['on'] !== true) : ?>
                        <a href="/admin/status.php?confirm=on" class="btn min-h-11" data-variant="destructive">Simuler une panne</a>
                    <?php endif; ?>
                    <?php if ($chaos['on'] !== false) : ?>
                        <form method="post" action="/admin/status.php" class="m-0">
                            <?= csrf_field() ?>
                            <input type="hidden" name="state" value="off">
                            <button type="submit" class="btn min-h-11 w-full sm:w-auto" data-variant="outline">Rétablir le fournisseur principal</button>
                        </form>
                    <?php endif; ?>
                </div>
            <?php endif; ?>
        </section>
    </section>
</section>
