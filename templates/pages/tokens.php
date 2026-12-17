<?php
/**
 * Jetons API : création (jeton affiché une seule fois, bouton copier), liste et révocation si disponibles.
 *
 * @var string|null $newToken jeton créé à l'instant, en clair (affiché une seule fois)
 * @var list<array{id: int|string, created_at: string}>|null $tokens null tant que list_api_tokens() manque (R-B-06)
 * @var bool $canRevoke
 * @var string|null $passwordError erreur du mot de passe actuel exigé pour créer un jeton
 * @var string $apiUrl adresse de l'exemple d'appel
 */
?>
<section class="grid gap-8">
    <header class="grid gap-2">
        <h1 class="text-4xl sm:text-5xl">Jetons API</h1>
        <p class="text-dim">Un jeton permet à un programme d'accéder à vos documents par l'API REST, sans votre mot de passe. Gardez-le secret.</p>
    </header>

    <?php if ($newToken !== null) : ?>
        <section class="card" aria-labelledby="new-token-title">
            <header>
                <h2 id="new-token-title" class="text-2xl">Votre nouveau jeton</h2>
            </header>
            <section class="grid gap-4">
                <div class="alert" role="alert">
                    <p>Copiez ce jeton maintenant : il ne sera plus jamais affiché. Si vous le perdez, créez-en un autre.</p>
                </div>
                <code id="new-token" class="block rounded-md border border-line bg-surface-2 p-4 text-sm break-all select-all"><?= e($newToken) ?></code>
                <div class="flex flex-wrap items-center gap-3">
                    <button type="button" class="btn hidden [.js_&]:inline-flex" data-copy-target="new-token">Copier le jeton</button>
                    <p class="text-sm text-dim" data-copy-status role="status" aria-live="polite"></p>
                </div>
            </section>
        </section>
    <?php endif; ?>

    <section class="card" aria-labelledby="create-title">
        <header>
            <h2 id="create-title" class="text-2xl">Créer un jeton</h2>
            <p>Le jeton s'affiche une seule fois, juste après sa création. Confirmez avec votre mot de passe.</p>
        </header>
        <section class="grid gap-6">
            <?php if (!$canRevoke) : ?>
                <div class="alert" data-variant="destructive">
                    <p>Un jeton créé ne peut pas encore être révoqué depuis cette page. Ne le partagez pas.</p>
                </div>
            <?php endif; ?>
            <form method="post" action="/tokens.php" class="grid max-w-md gap-6">
                <?= csrf_field() ?>
                <input type="hidden" name="action" value="create">
                <?= partial('form-field', ['name' => 'current_password', 'label' => 'Mot de passe actuel', 'type' => 'password', 'error' => $passwordError, 'autocomplete' => 'current-password', 'maxlength' => PASSWORD_MAX]) ?>
                <div><button type="submit" class="btn">Créer un jeton</button></div>
            </form>
        </section>
    </section>

    <section class="card" aria-labelledby="list-title">
        <header>
            <h2 id="list-title" class="text-2xl">Mes jetons</h2>
        </header>
        <section>
            <?php if ($tokens === null) : ?>
                <p class="text-dim">La liste et la révocation des jetons arrivent bientôt.</p>
            <?php elseif ($tokens === []) : ?>
                <p class="text-dim">Vous n'avez encore aucun jeton.</p>
            <?php else : ?>
                <ul class="grid gap-3">
                    <?php foreach ($tokens as $token) : ?>
                        <li class="flex flex-wrap items-center justify-between gap-3 rounded-md border border-line p-4">
                            <p>
                                Jeton n° <?= e($token['id']) ?>, créé le
                                <time datetime="<?= e(format_iso($token['created_at'] ?? null)) ?>"><?= e(format_date($token['created_at'] ?? null, true)) ?></time>
                            </p>
                            <?php if ($canRevoke) : ?>
                                <form method="post" action="/tokens.php">
                                    <?= csrf_field() ?>
                                    <input type="hidden" name="action" value="revoke">
                                    <input type="hidden" name="token_id" value="<?= e($token['id']) ?>">
                                    <button type="submit" class="btn" data-variant="destructive">Révoquer</button>
                                </form>
                            <?php endif; ?>
                        </li>
                    <?php endforeach; ?>
                </ul>
            <?php endif; ?>
        </section>
    </section>

    <section class="card" aria-labelledby="usage-title">
        <header>
            <h2 id="usage-title" class="text-2xl">Exemple d'appel</h2>
            <p>Liste de vos documents, en remplaçant VOTRE_JETON par le jeton créé :</p>
        </header>
        <section>
            <pre class="rounded-md border border-line bg-surface-2 p-4 text-sm overflow-x-auto whitespace-pre"><code>curl -H "Authorization: Bearer VOTRE_JETON" <?= e($apiUrl) ?></code></pre>
        </section>
    </section>
</section>
