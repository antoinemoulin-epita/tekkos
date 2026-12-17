<?php

declare(strict_types=1);

/**
 * Démarrage commun à toutes les pages web de A (première ligne de chaque public/x.php).
 *
 * Ordre : configuration (env() d'Anna), fuseau horaire, gestion des erreurs (page 500 humaine,
 * détail dans error_log), tampon de sortie, session, en-têtes de sécurité, fonctions de A.
 * Les fonctions de B et C sont chargées par les pages qui en ont besoin (require_once conditionnel
 * pour C : un fichier absent donne un état « bientôt disponible », jamais une erreur fatale).
 */

require_once __DIR__ . '/../db.php';
require_once __DIR__ . '/config.php';
require_once __DIR__ . '/view.php';
require_once __DIR__ . '/errors.php';
require_once __DIR__ . '/session.php';
require_once __DIR__ . '/csrf.php';
require_once __DIR__ . '/headers.php';
require_once __DIR__ . '/vite.php';
require_once __DIR__ . '/format.php';
require_once __DIR__ . '/validation.php';
require_once __DIR__ . '/audit.php';
require_once __DIR__ . '/users.php';
require_once __DIR__ . '/throttle.php';
require_once __DIR__ . '/auth.php';

date_default_timezone_set('Europe/Paris');
mb_internal_encoding('UTF-8');

// Aucune erreur PHP à l'écran, jamais (même en local : le détail passe par la page 500 en mode débogage).
ini_set('display_errors', '0');
ini_set('log_errors', '1');
error_reporting(E_ALL);
set_exception_handler('handle_uncaught');
register_shutdown_function('handle_shutdown');

// Tout passe par un tampon : une exception en cours de page remplace la sortie partielle par la page 500.
ob_start();

session_boot();
send_security_headers();
