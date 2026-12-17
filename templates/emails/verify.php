<?php
/**
 * Lien de validation d'une nouvelle inscription. Pas de prénom : il a été saisi par la personne qui s'inscrit,
 * qui n'est peut-être pas la titulaire de l'adresse.
 *
 * @var string $link
 * @var int $hours
 * @var bool $expires
 */
?>
<p style="margin:0 0 16px;">Bonjour,</p>
<p style="margin:0 0 16px;">Merci de votre inscription. Pour activer votre compte, validez votre adresse e-mail :</p>
<p style="margin:0 0 24px;">
    <a href="<?= e($link) ?>" style="display:inline-block;padding:12px 20px;background:#1a1d24;color:#ffffff;text-decoration:none;border-radius:6px;">Valider mon adresse</a>
</p>
<p style="margin:0 0 16px;font-size:14px;color:#5b6273;">
    Ce lien ne fonctionne qu'une fois<?= $expires ? ' et expire dans ' . e($hours) . ' heures' : '' ?>.
    Si le bouton ne marche pas, copiez cette adresse dans votre navigateur :<br>
    <span style="word-break:break-all;"><?= e($link) ?></span>
</p>
<p style="margin:0;font-size:14px;color:#5b6273;">Vous n'avez pas créé de compte ? Ignorez cet e-mail.</p>
