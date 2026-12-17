<?php
/**
 * Confirmation (sans JS) de la panne simulée, puis formulaire POST avec jeton CSRF (state=on).
 */
?>
<section class="mx-auto grid w-full max-w-2xl grid-cols-1 gap-6">
    <p><a href="/admin/status.php" class="text-sm text-dim underline underline-offset-4 hover:text-ink">Retour au statut IA</a></p>
    <div class="card">
        <header>
            <h1 class="text-4xl">Simuler une panne ?</h1>
            <p>Le fournisseur principal va échouer volontairement pour tous les utilisateurs.</p>
        </header>
        <section class="grid gap-6">
            <div class="alert" data-variant="destructive">
                <p>
                    Toutes les réponses passeront par le fournisseur de secours. La panne se coupe seule après
                    <?= e(STATUS_CHAOS_MINUTES) ?> minutes ; vous pouvez aussi l'arrêter avant depuis la page Statut IA.
                </p>
            </div>
            <form method="post" action="/admin/status.php" class="flex flex-col gap-3 sm:flex-row">
                <?= csrf_field() ?>
                <input type="hidden" name="state" value="on">
                <button type="submit" class="btn" data-variant="destructive" data-size="lg">Lancer la panne simulée</button>
                <a href="/admin/status.php" class="btn" data-variant="outline" data-size="lg">Annuler</a>
            </form>
        </section>
    </div>
</section>
