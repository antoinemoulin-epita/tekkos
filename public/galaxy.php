<?php

declare(strict_types=1);

/**
 * Carte de vos documents (M10, palier 4) : la galaxie de l'utilisateur, et sa liste de documents en HTML.
 *
 * GET /galaxy.php?type[]=pdf&type[]=txt&q=texte   liste filtrée par type et par titre (côté serveur, marche sans JS)
 *
 * La carte 3D (front, data-page="map") lit ses étoiles dans /galaxy_data.php. Cette page reste complète sans elle :
 * la liste est le repli et le moyen de tout faire au clavier. Aucune modification ici : pas de POST.
 * Droits : list_documents() de B filtre sur l'utilisateur de la session ; aucun identifiant n'est lu dans l'URL.
 */

require_once __DIR__ . '/../src/web/bootstrap.php';
require_once __DIR__ . '/../src/documents.php';
require_once __DIR__ . '/../src/web/galaxy_view.php';

$user = require_login();

$documents = doc_list_for_view($user['id']);
$types = mapview_types($_GET['type'] ?? null);
$query = mapview_query($_GET['q'] ?? null);

render('pages/galaxy', [
    'title' => 'Carte de vos documents',
    'page' => 'map',
    'stage' => 'center',
    'viewer' => $user,
    'documents' => $documents,
    'shown' => mapview_filter($documents, $types, $query),
    'types' => $types,
    'query' => $query,
    'typeCounts' => mapview_type_counts($documents),
]);
