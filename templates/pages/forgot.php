<?php
/**
 * Formulaire « mot de passe oublié ».
 *
 * @var string $email
 * @var string|null $emailError
 * @var string|null $formError
 */
?>
<section class="mx-auto w-full max-w-md stage:ml-0">
    <div class="card">
        <header>
            <h1 class="text-4xl">Mot de passe oublié</h1>
            <p>Saisissez l'adresse de votre compte : vous recevrez un lien pour choisir un nouveau mot de passe.</p>
        </header>
        <section>
            <?php if ($formError !== null) : ?>
                <div class="alert mb-6" data-variant="destructive" role="alert">
                    <p><?= e($formError) ?></p>
                </div>
            <?php endif; ?>
            <form method="post" action="/forgot.php" class="grid gap-6">
                <?= csrf_field() ?>
                <?= partial('form-field', ['name' => 'email', 'label' => 'Adresse e-mail', 'type' => 'email', 'value' => $email, 'error' => $emailError, 'autocomplete' => 'email', 'inputmode' => 'email', 'maxlength' => EMAIL_MAX]) ?>
                <button type="submit" class="btn w-full" data-size="lg">Recevoir le lien</button>
            </form>
        </section>
        <footer>
            <p class="text-sm text-dim"><a href="/login.php" class="inline-flex min-h-11 items-center underline underline-offset-4">Retour à la connexion</a></p>
        </footer>
    </div>
</section>
