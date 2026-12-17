<?php
/**
 * @var string $firstName
 * @var string $link
 * @var int $hours
 * @var bool $expires
 */
?>
<?= $firstName !== '' ? 'Bonjour ' . $firstName . ',' : 'Bonjour,' ?>


Merci de votre inscription. Pour activer votre compte, ouvrez ce lien :

<?= $link ?>


Ce lien ne fonctionne qu'une fois<?= $expires ? ' et expire dans ' . $hours . ' heures' : '' ?>.
Vous n'avez pas créé de compte ? Ignorez cet e-mail.

Tekkos
