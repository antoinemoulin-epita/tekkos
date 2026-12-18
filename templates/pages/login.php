<?php
/**
 * Formulaire de connexion.
 *
 * @var string $email valeur saisie (réaffichée après une erreur)
 * @var string|null $formError message général (identifiants, compte désactivé, attente)
 * @var bool $showResend lien de renvoi du message de validation (compte non validé)
 */

$hasError = $formError !== null;
?>
<section class="mx-auto w-full max-w-md stage:ml-0">
    <div class="card">
        <header>
            <h1 class="text-4xl">Connexion</h1>
            <p>Accédez à vos documents et à votre assistant.</p>
        </header>
        <section>
            <?php if ($hasError) : ?>
                <div class="alert mb-6" data-variant="destructive" role="alert" id="login-error">
                    <p><?= e($formError) ?></p>
                    <?php if ($showResend) : ?>
                        <p><a href="/verify.php?resend=1" class="inline-flex min-h-11 items-center">Renvoyer le lien de validation</a></p>
                    <?php endif; ?>
                </div>
            <?php endif; ?>

            <form method="post" action="/login.php" class="grid gap-6"<?= $hasError ? ' aria-describedby="login-error"' : '' ?>>
                <?= csrf_field() ?>
                <div class="field">
                    <label for="email" class="label">Adresse e-mail</label>
                    <input type="email" id="email" name="email" class="input" required maxlength="255"
                        autocomplete="username" inputmode="email" value="<?= e($email) ?>"<?= $hasError ? ' aria-invalid="true" aria-describedby="login-error"' : '' ?>>
                </div>
                <div class="field">
                    <label for="password" class="label">Mot de passe</label>
                    <input type="password" id="password" name="password" class="input" required maxlength="128"
                        autocomplete="current-password"<?= $hasError ? ' aria-invalid="true" aria-describedby="login-error"' : '' ?>>
                </div>
                <button type="submit" class="btn w-full" data-size="lg">Se connecter</button>
            </form>
        </section>
        <footer class="flex flex-col items-start gap-2 text-sm">
            <a href="/forgot.php" class="inline-flex min-h-11 items-center underline underline-offset-4">Mot de passe oublié ?</a>
            <p class="text-dim">Pas encore de compte ? <a href="/register.php" class="inline-flex min-h-11 items-center underline underline-offset-4">Créer un compte</a></p>
        </footer>
    </div>
</section>
