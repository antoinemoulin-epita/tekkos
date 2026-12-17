<?php
/** @var string|null $debugDetail détail technique, seulement en local avec APP_DEBUG */
echo partial('error', [
    'code' => 500,
    'heading' => 'Une erreur est survenue',
    'message' => "Le problème vient de notre côté et il a été noté. Réessayez dans quelques instants.",
    'actions' => [
        ['href' => '/', 'label' => "Revenir à l'accueil", 'primary' => true],
    ],
    'debugDetail' => $debugDetail ?? null,
]);
