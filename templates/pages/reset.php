<?php
/**
 * Choix d'un nouveau mot de passe à partir du lien reçu par e-mail.
 *
 * @var bool $valid lien encore valable
 * @var string $token jeton du lien, renvoyé dans le formulaire
 * @var array<string, string> $errors
 */
?>
<section class="mx-auto w-full max-w-md stage:ml-0">
    <div class="card">
        <?php if ($valid) : ?>
            <header>
                <h1 class="text-4xl">Nouveau mot de passe</h1>
                <p>Choisissez un nouveau mot de passe pour votre compte.</p>
            </header>
            <section>
                <?php if ($errors !== []) : ?>
                    <div class="alert mb-6" data-variant="destructive" role="alert">
                        <p>Le formulaire contient des erreurs. Corrigez les champs signalés.</p>
                    </div>
                <?php endif; ?>
                <form method="post" action="/reset.php" class="grid gap-6" novalidate>
                    <?= csrf_field() ?>
                    <input type="hidden" name="token" value="<?= e($token) ?>">
                    <?= partial('form-field', ['name' => 'password', 'label' => 'Nouveau mot de passe', 'type' => 'password', 'error' => $errors['password'] ?? null, 'autocomplete' => 'new-password', 'minlength' => PASSWORD_MIN, 'maxlength' => PASSWORD_MAX, 'hint' => 'Entre ' . PASSWORD_MIN . ' et ' . PASSWORD_MAX . ' caractères.']) ?>
                    <?= partial('form-field', ['name' => 'password_confirm', 'label' => 'Confirmez le mot de passe', 'type' => 'password', 'error' => $errors['password_confirm'] ?? null, 'autocomplete' => 'new-password', 'maxlength' => PASSWORD_MAX]) ?>
                    <button type="submit" class="btn w-full" data-size="lg">Enregistrer le mot de passe</button>
                </form>
            </section>
        <?php else : ?>
            <header>
                <h1 class="text-4xl">Lien invalide ou expiré</h1>
                <p>Ce lien a déjà été utilisé, a expiré (il est valable une heure), ou n'est pas complet.</p>
            </header>
            <footer>
                <a href="/forgot.php" class="btn">Demander un nouveau lien</a>
            </footer>
        <?php endif; ?>
    </div>
</section>
