<?php
/**
 * Validation de l'adresse e-mail : confirmation du lien, lien invalide, « vérifiez vos e-mails », renvoi du lien.
 *
 * @var string $state confirm | invalid | sent | resend
 * @var string $token jeton du lien (état confirm), renvoyé tel quel dans le formulaire POST
 * @var string $kind register | email_change
 * @var string $email adresse saisie pour le renvoi
 * @var string|null $formError
 * @var string|null $emailError
 * @var string|null $passwordError erreur du mot de passe demandé à la confirmation
 */

$headings = [
    'confirm' => $kind === 'email_change' ? 'Confirmer votre nouvelle adresse' : 'Valider votre adresse e-mail',
    'invalid' => 'Lien invalide ou expiré',
    'sent' => 'Vérifiez vos e-mails',
    'resend' => 'Recevoir un nouveau lien',
];
?>
<section class="mx-auto w-full max-w-md stage:ml-0">
    <div class="card">
        <header>
            <h1 class="text-4xl"><?= e($headings[$state] ?? $headings['resend']) ?></h1>
            <?php if ($state === 'confirm') : ?>
                <?php if ($kind === 'email_change') : ?>
                    <p>Dernière étape : saisissez le mot de passe de votre compte pour confirmer cette adresse.</p>
                <?php else : ?>
                    <p>Dernière étape : saisissez le mot de passe choisi à l'inscription. Si vous n'avez pas créé ce compte, ignorez ce lien.</p>
                <?php endif; ?>
            <?php elseif ($state === 'invalid') : ?>
                <p>Ce lien a déjà été utilisé, a expiré, ou n'est pas complet. Demandez-en un nouveau ci-dessous.</p>
            <?php elseif ($state === 'sent') : ?>
                <p>Si l'adresse saisie peut être utilisée, un e-mail vient d'y être envoyé. Ouvrez le lien qu'il contient pour activer votre compte. Pensez à regarder dans les indésirables.</p>
            <?php else : ?>
                <p>Votre compte n'est pas encore validé ? Saisissez votre adresse pour recevoir un nouveau lien.</p>
            <?php endif; ?>
        </header>
        <section>
            <?php if ($state === 'confirm') : ?>
                <form method="post" action="/verify.php" class="grid gap-6">
                    <?= csrf_field() ?>
                    <input type="hidden" name="action" value="confirm">
                    <input type="hidden" name="token" value="<?= e($token) ?>">
                    <?= partial('form-field', ['name' => 'password', 'label' => $kind === 'email_change' ? 'Mot de passe de votre compte' : 'Mot de passe choisi à l\'inscription', 'type' => 'password', 'error' => $passwordError, 'autocomplete' => 'current-password', 'maxlength' => PASSWORD_MAX]) ?>
                    <button type="submit" class="btn w-full" data-size="lg">
                        <?= $kind === 'email_change' ? 'Confirmer ma nouvelle adresse' : 'Valider mon adresse' ?>
                    </button>
                </form>
            <?php else : ?>
                <?php if ($formError !== null) : ?>
                    <div class="alert mb-6" data-variant="destructive" role="alert">
                        <p><?= e($formError) ?></p>
                    </div>
                <?php endif; ?>
                <?php if ($state === 'sent') : ?>
                    <h2 class="mb-4 text-2xl">Rien reçu ?</h2>
                <?php endif; ?>
                <form method="post" action="/verify.php" class="grid gap-6">
                    <?= csrf_field() ?>
                    <input type="hidden" name="action" value="resend">
                    <?= partial('form-field', ['name' => 'email', 'label' => 'Adresse e-mail', 'type' => 'email', 'value' => $email, 'error' => $emailError, 'autocomplete' => 'email', 'inputmode' => 'email', 'maxlength' => EMAIL_MAX]) ?>
                    <button type="submit" class="btn w-full" data-variant="secondary">Renvoyer le lien de validation</button>
                </form>
            <?php endif; ?>
        </section>
        <footer>
            <p class="text-sm text-dim"><a href="/login.php" class="inline-flex min-h-11 items-center underline underline-offset-4">Retour à la connexion</a></p>
        </footer>
    </div>
</section>
