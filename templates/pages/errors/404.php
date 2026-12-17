<?php
/** @var array|null $viewer */
echo partial('error', [
    'code' => 404,
    'heading' => 'Page introuvable',
    'message' => "Cette page n'existe pas, ou elle n'est pas accessible avec votre compte.",
    'actions' => [
        ['href' => $viewer === null ? '/' : '/dashboard.php', 'label' => $viewer === null ? "Revenir à l'accueil" : 'Revenir au tableau de bord', 'primary' => true],
    ],
]);
