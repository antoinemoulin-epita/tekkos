<?php

declare(strict_types=1);

/**
 * Déconnexion : POST avec jeton CSRF uniquement (un lien GET permettrait de déconnecter quelqu'un à son insu).
 */

require_once __DIR__ . '/../src/web/bootstrap.php';

if (($_SERVER['REQUEST_METHOD'] ?? 'GET') !== 'POST') {
    // Aucune action en GET : on renvoie vers une page utile.
    redirect(current_user() !== null ? '/dashboard.php' : '/login.php');
}

csrf_check();

$user = current_user();
if ($user !== null) {
    audit($user['id'], 'logout');
}
logout();
flash('success', 'Vous êtes déconnecté.');
redirect('/login.php');
