<?php
/**
 * @var string $firstName
 * @var string $link
 * @var int $minutes
 */
?>
<?= $firstName !== '' ? 'Bonjour ' . $firstName . ',' : 'Bonjour,' ?>


Vous avez demandé à changer votre mot de passe. Ouvrez ce lien pour en choisir un nouveau :

<?= $link ?>


Ce lien ne fonctionne qu'une fois et expire dans <?= $minutes ?> minutes.
Vous n'avez rien demandé ? Ignorez cet e-mail : votre mot de passe reste le même.

Tekkos
