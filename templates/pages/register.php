<?php
/**
 * Formulaire d'inscription.
 *
 * @var array{first_name: string, last_name: string, email: string} $values valeurs réaffichées (jamais les mots de passe)
 * @var array<string, string> $errors message par champ
 * @var string|null $formError message général (envoi trop rapproché)
 */
?>
<section class="mx-auto w-full max-w-md stage:ml-0">
    <div class="card">
        <header>
            <h1 class="text-4xl">Créer un compte</h1>
            <p>Déposez vos documents et interrogez-les. Un e-mail vous permettra de valider votre adresse.</p>
        </header>
        <section>
            <?php if ($formError !== null) : ?>
                <div class="alert mb-6" data-variant="destructive" role="alert">
                    <p><?= e($formError) ?></p>
                </div>
            <?php elseif ($errors !== []) : ?>
                <div class="alert mb-6" data-variant="destructive" role="alert">
                    <p>Le formulaire contient des erreurs. Corrigez les champs signalés.</p>
                </div>
            <?php endif; ?>

            <form method="post" action="/register.php" class="grid gap-6" novalidate>
                <?= csrf_field() ?>
                <div class="grid gap-6 sm:grid-cols-2">
                    <?= partial('form-field', ['name' => 'first_name', 'label' => 'Prénom', 'value' => $values['first_name'], 'error' => $errors['first_name'] ?? null, 'autocomplete' => 'given-name', 'maxlength' => NAME_MAX]) ?>
                    <?= partial('form-field', ['name' => 'last_name', 'label' => 'Nom', 'value' => $values['last_name'], 'error' => $errors['last_name'] ?? null, 'autocomplete' => 'family-name', 'maxlength' => NAME_MAX]) ?>
                </div>
                <?= partial('form-field', ['name' => 'email', 'label' => 'Adresse e-mail', 'type' => 'email', 'value' => $values['email'], 'error' => $errors['email'] ?? null, 'autocomplete' => 'email', 'inputmode' => 'email', 'maxlength' => EMAIL_MAX]) ?>
                <?= partial('form-field', ['name' => 'password', 'label' => 'Mot de passe', 'type' => 'password', 'error' => $errors['password'] ?? null, 'autocomplete' => 'new-password', 'minlength' => PASSWORD_MIN, 'maxlength' => PASSWORD_MAX, 'hint' => 'Entre ' . PASSWORD_MIN . ' et ' . PASSWORD_MAX . ' caractères. Une phrase facile à retenir convient très bien.']) ?>
                <?= partial('form-field', ['name' => 'password_confirm', 'label' => 'Confirmez le mot de passe', 'type' => 'password', 'error' => $errors['password_confirm'] ?? null, 'autocomplete' => 'new-password', 'maxlength' => PASSWORD_MAX]) ?>
                <button type="submit" class="btn w-full" data-size="lg">Créer mon compte</button>
            </form>
        </section>
        <footer>
            <p class="text-sm text-dim">Déjà inscrit ? <a href="/login.php" class="underline underline-offset-4">Connectez-vous</a>.</p>
        </footer>
    </div>
</section>
