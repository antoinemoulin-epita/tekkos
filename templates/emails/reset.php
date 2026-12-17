<?php
/**
 * Lien de réinitialisation du mot de passe.
 *
 * @var string $firstName
 * @var string $link
 * @var int $minutes
 */
$hello = $firstName !== '' ? 'Bonjour ' . $firstName . ',' : 'Bonjour,';
?>
<p style="margin:0 0 16px;"><?= e($hello) ?></p>
<p style="margin:0 0 16px;">Vous avez demandé à changer votre mot de passe. Choisissez-en un nouveau :</p>
<p style="margin:0 0 24px;">
    <a href="<?= e($link) ?>" style="display:inline-block;padding:12px 20px;background:#1a1d24;color:#ffffff;text-decoration:none;border-radius:6px;">Choisir un nouveau mot de passe</a>
</p>
<p style="margin:0 0 16px;font-size:14px;color:#5b6273;">
    Ce lien ne fonctionne qu'une fois et expire dans <?= e($minutes) ?> minutes.
    Si le bouton ne marche pas, copiez cette adresse dans votre navigateur :<br>
    <span style="word-break:break-all;"><?= e($link) ?></span>
</p>
<p style="margin:0;font-size:14px;color:#5b6273;">Vous n'avez rien demandé ? Ignorez cet e-mail : votre mot de passe reste le même.</p>
