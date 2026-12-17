<?php

declare(strict_types=1);

/**
 * Accueil : un utilisateur connecté va au tableau de bord ; un visiteur voit la page d'accueil provisoire.
 */

require_once __DIR__ . '/../src/web/bootstrap.php';

if (current_user() !== null) {
    redirect('/dashboard.php');
}

render('pages/home', ['title' => 'Tekkos', 'page' => 'home']);
