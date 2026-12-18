<?php
/**
 * Profil : identité, mot de passe, adresse e-mail, lien vers les jetons API.
 *
 * @var array $viewer utilisateur connecté
 * @var array{first_name: string, last_name: string} $identity
 * @var string $newEmail
 * @var array{identity: array<string, string>, password: array<string, string>, email: array<string, string>} $errors
 * @var bool $emailChangeAvailable colonne pending_email présente (R-B-08)
 * @var string $pendingEmail adresse en attente de confirmation
 */
?>
<section class="grid gap-8">
    <header class="grid gap-2">
        <h1 class="text-4xl sm:text-5xl">Profil</h1>
        <p class="text-dim">Connecté avec <span class="break-all text-ink"><?= e($viewer['email']) ?></span>.</p>
    </header>

    <div class="grid gap-6 lg:grid-cols-2 stage:grid-cols-1">
        <section class="card" aria-labelledby="identity-title">
            <header>
                <h2 id="identity-title" class="text-2xl">Identité</h2>
                <p>Votre prénom s'affiche sur le tableau de bord.</p>
            </header>
            <section>
                <form method="post" action="/profile.php" class="grid gap-6" novalidate>
                    <?= csrf_field() ?>
                    <input type="hidden" name="action" value="identity">
                    <?= partial('form-field', ['name' => 'first_name', 'label' => 'Prénom', 'value' => $identity['first_name'], 'error' => $errors['identity']['first_name'] ?? null, 'autocomplete' => 'given-name', 'maxlength' => NAME_MAX]) ?>
                    <?= partial('form-field', ['name' => 'last_name', 'label' => 'Nom', 'value' => $identity['last_name'], 'error' => $errors['identity']['last_name'] ?? null, 'autocomplete' => 'family-name', 'maxlength' => NAME_MAX]) ?>
                    <button type="submit" class="btn">Enregistrer</button>
                </form>
            </section>
        </section>

        <section class="card" aria-labelledby="password-title">
            <header>
                <h2 id="password-title" class="text-2xl">Mot de passe</h2>
                <p>Votre mot de passe actuel est demandé pour confirmer.</p>
            </header>
            <section>
                <form method="post" action="/profile.php" class="grid gap-6" novalidate>
                    <?= csrf_field() ?>
                    <input type="hidden" name="action" value="password">
                    <?= partial('form-field', ['name' => 'current_password', 'label' => 'Mot de passe actuel', 'type' => 'password', 'error' => $errors['password']['current_password'] ?? null, 'autocomplete' => 'current-password', 'maxlength' => PASSWORD_MAX]) ?>
                    <?= partial('form-field', ['name' => 'new_password', 'label' => 'Nouveau mot de passe', 'type' => 'password', 'error' => $errors['password']['new_password'] ?? null, 'autocomplete' => 'new-password', 'minlength' => PASSWORD_MIN, 'maxlength' => PASSWORD_MAX, 'hint' => 'Entre ' . PASSWORD_MIN . ' et ' . PASSWORD_MAX . ' caractères.']) ?>
                    <?= partial('form-field', ['name' => 'new_password_confirm', 'label' => 'Confirmez le nouveau mot de passe', 'type' => 'password', 'error' => $errors['password']['new_password_confirm'] ?? null, 'autocomplete' => 'new-password', 'maxlength' => PASSWORD_MAX]) ?>
                    <button type="submit" class="btn">Changer le mot de passe</button>
                </form>
            </section>
        </section>

        <section class="card" aria-labelledby="email-title">
            <header>
                <h2 id="email-title" class="text-2xl">Adresse e-mail</h2>
                <p>La nouvelle adresse ne remplace l'actuelle qu'après un clic sur le lien qui lui est envoyé.</p>
            </header>
            <section>
                <?php if (!$emailChangeAvailable) : ?>
                    <p class="text-dim">Le changement d'adresse e-mail sera bientôt disponible.</p>
                <?php else : ?>
                    <?php if ($pendingEmail !== '') : ?>
                        <p class="mb-6 text-dim">En attente de confirmation : <span class="break-all text-ink"><?= e($pendingEmail) ?></span>.</p>
                    <?php endif; ?>
                    <form method="post" action="/profile.php" class="grid gap-6" novalidate>
                        <?= csrf_field() ?>
                        <input type="hidden" name="action" value="email">
                        <?= partial('form-field', ['name' => 'new_email', 'label' => 'Nouvelle adresse e-mail', 'type' => 'email', 'value' => $newEmail, 'error' => $errors['email']['new_email'] ?? null, 'autocomplete' => 'email', 'inputmode' => 'email', 'maxlength' => EMAIL_MAX]) ?>
                        <?= partial('form-field', ['id' => 'email_password', 'name' => 'email_password', 'label' => 'Mot de passe actuel', 'type' => 'password', 'error' => $errors['email']['email_password'] ?? null, 'autocomplete' => 'current-password', 'maxlength' => PASSWORD_MAX]) ?>
                        <button type="submit" class="btn">Changer d'adresse</button>
                    </form>
                <?php endif; ?>
            </section>
        </section>

        <section class="card" aria-labelledby="api-title">
            <header>
                <h2 id="api-title" class="text-2xl">Accès par l'API</h2>
                <p>Créez un jeton pour interroger vos documents depuis un autre programme.</p>
            </header>
            <footer>
                <a href="/tokens.php" class="btn" data-variant="secondary">Gérer mes jetons API</a>
            </footer>
        </section>
    </div>
</section>
