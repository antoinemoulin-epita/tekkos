<?php
/**
 * @var string $firstName
 * @var string $link
 * @var int $hours
 * @var bool $expires
 */
?>
<?= $firstName !== '' ? 'Bonjour ' . $firstName . ',' : 'Bonjour,' ?>


Vous avez demandé à utiliser cette adresse pour votre compte Tekkos. Pour la confirmer, ouvrez ce lien :

<?= $link ?>


Votre ancienne adresse reste active tant que vous n'avez pas confirmé.
Ce lien ne fonctionne qu'une fois<?= $expires ? ' et expire dans ' . $hours . ' heures' : '' ?>.
Vous n'avez rien demandé ? Ignorez cet e-mail.

Tekkos
