<?php
/** @var array|null $viewer */
echo partial('error', [
    'code' => 403,
    'heading' => 'Accès refusé',
    'message' => "Cette page est réservée. Votre compte n'a pas les droits nécessaires.",
    'actions' => [
        ['href' => $viewer === null ? '/' : '/dashboard.php', 'label' => 'Revenir au tableau de bord', 'primary' => true],
    ],
]);
