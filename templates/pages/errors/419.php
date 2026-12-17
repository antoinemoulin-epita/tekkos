<?php
/**
 * Jeton CSRF absent ou faux. L'action « recharger » renvoie vers la même adresse en GET (chemin seul, sans paramètres).
 */
$path = parse_url((string) ($_SERVER['REQUEST_URI'] ?? '/'), PHP_URL_PATH);
$reload = is_string($path) && is_safe_local_path($path) ? $path : '/';
echo partial('error', [
    'code' => 419,
    'heading' => 'Session expirée',
    'message' => 'Votre session a expiré. Rechargez la page, puis recommencez.',
    'actions' => [
        ['href' => $reload, 'label' => 'Recharger la page', 'primary' => true],
        ['href' => '/', 'label' => "Revenir à l'accueil"],
    ],
]);
