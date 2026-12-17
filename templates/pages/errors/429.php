<?php
/** @var int|null $retryAfter secondes avant une nouvelle tentative */
$retryAfter ??= null;
$wait = is_int($retryAfter) ? ' Réessayez dans ' . format_wait($retryAfter) . '.' : ' Patientez quelques instants.';
echo partial('error', [
    'code' => 429,
    'heading' => 'Trop de tentatives',
    'message' => 'Vous avez fait trop de demandes en peu de temps.' . $wait,
    'actions' => [
        ['href' => '/', 'label' => "Revenir à l'accueil", 'primary' => true],
    ],
]);
