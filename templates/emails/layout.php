<?php
/**
 * Enveloppe HTML commune des e-mails. Styles en ligne volontaires : les messageries ignorent les feuilles
 * de style externes, et la CSP du site ne s'applique pas aux e-mails.
 *
 * @var string $subject
 * @var string $body HTML déjà échappé du gabarit de l'e-mail
 * @var string $appUrl
 */
?>
<!doctype html>
<html lang="fr">
<head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <title><?= e($subject) ?></title>
</head>
<body style="margin:0;padding:24px;background:#f4f5f8;color:#1a1d24;font-family:Arial,Helvetica,sans-serif;font-size:16px;line-height:1.5;">
    <div style="max-width:560px;margin:0 auto;background:#ffffff;border-radius:8px;padding:32px;">
        <p style="margin:0 0 24px;font-size:22px;font-family:Georgia,serif;">Tekkos</p>
        <?= $body ?>
        <p style="margin:32px 0 0;font-size:13px;color:#5b6273;">
            Cet e-mail a été envoyé automatiquement par Tekkos (<?= e($appUrl) ?>). Merci de ne pas y répondre.
        </p>
    </div>
</body>
</html>
