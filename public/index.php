<?php

declare(strict_types=1);

/**
 * Accueil : un utilisateur connecté va au tableau de bord ; un visiteur voit le récit en cinq chapitres (M2).
 * Les chiffres du récit (taille des passages, K, seuil…) viennent de la configuration réelle : rag_facts().
 */

require_once __DIR__ . '/../src/web/bootstrap.php';
require_once __DIR__ . '/../src/web/rag_facts.php';

if (current_user() !== null) {
    redirect('/dashboard.php');
}

render('pages/home', ['title' => 'Tekkos', 'page' => 'home', 'stage' => 'none', 'facts' => rag_facts()]);
