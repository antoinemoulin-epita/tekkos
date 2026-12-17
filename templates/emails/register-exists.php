<?php
/**
 * Avertissement au titulaire d'une adresse déjà inscrite (quelqu'un a tenté de créer un compte avec).
 *
 * @var string $firstName
 * @var string $loginUrl
 * @var string $forgotUrl
 */
$hello = $firstName !== '' ? 'Bonjour ' . $firstName . ',' : 'Bonjour,';
?>
<p style="margin:0 0 16px;"><?= e($hello) ?></p>
<p style="margin:0 0 16px;">Quelqu'un a essayé de créer un compte Tekkos avec votre adresse e-mail. Votre compte existe déjà : rien n'a été modifié.</p>
<p style="margin:0 0 16px;">
    Si c'était vous, <a href="<?= e($loginUrl) ?>">connectez-vous</a>.
    Si vous avez oublié votre mot de passe, <a href="<?= e($forgotUrl) ?>">choisissez-en un nouveau</a>.
</p>
<p style="margin:0;font-size:14px;color:#5b6273;">Si ce n'était pas vous, vous pouvez ignorer cet e-mail.</p>
