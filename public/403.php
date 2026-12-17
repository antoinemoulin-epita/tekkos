<?php

declare(strict_types=1);

/**
 * Page 403 servie par Apache (ErrorDocument 403 /403.php dans le vhost), par exemple pour un fichier caché refusé.
 */

require_once __DIR__ . '/../src/web/bootstrap.php';

abort(403);
