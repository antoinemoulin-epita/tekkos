<?php
/**
 * @var string $firstName
 * @var string $loginUrl
 * @var string $forgotUrl
 */
?>
<?= $firstName !== '' ? 'Bonjour ' . $firstName . ',' : 'Bonjour,' ?>


Quelqu'un a essayé de créer un compte Tekkos avec votre adresse e-mail. Votre compte existe déjà : rien n'a été modifié.

Si c'était vous, connectez-vous : <?= $loginUrl ?>

Mot de passe oublié : <?= $forgotUrl ?>


Si ce n'était pas vous, vous pouvez ignorer cet e-mail.

Tekkos
