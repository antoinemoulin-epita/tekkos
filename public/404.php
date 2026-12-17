<?php

declare(strict_types=1);

/**
 * Page 404 servie par Apache pour toute adresse inexistante (ErrorDocument 404 /404.php dans le vhost).
 * Sans elle, Apache renvoie sa page par défaut, sans #page : en navigation htmx, l'écran deviendrait vide.
 */

require_once __DIR__ . '/../src/web/bootstrap.php';

abort(404);
