<?php
/**
 * Confirmation d'une nouvelle adresse e-mail (changement demandé depuis le profil).
 *
 * @var string $firstName
 * @var string $link
 * @var int $hours
 * @var bool $expires
 */
$hello = $firstName !== '' ? 'Bonjour ' . $firstName . ',' : 'Bonjour,';
?>
<p style="margin:0 0 16px;"><?= e($hello) ?></p>
<p style="margin:0 0 16px;">Vous avez demandé à utiliser cette adresse pour votre compte Tekkos. Confirmez-la :</p>
<p style="margin:0 0 24px;">
    <a href="<?= e($link) ?>" style="display:inline-block;padding:12px 20px;background:#1a1d24;color:#ffffff;text-decoration:none;border-radius:6px;">Confirmer ma nouvelle adresse</a>
</p>
<p style="margin:0 0 16px;font-size:14px;color:#5b6273;">
    Votre ancienne adresse reste active tant que vous n'avez pas confirmé.
    Ce lien ne fonctionne qu'une fois<?= $expires ? ' et expire dans ' . e($hours) . ' heures' : '' ?>.<br>
    <span style="word-break:break-all;"><?= e($link) ?></span>
</p>
<p style="margin:0;font-size:14px;color:#5b6273;">Vous n'avez rien demandé ? Ignorez cet e-mail.</p>
