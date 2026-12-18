<?php

declare(strict_types=1);

/**
 * Administration des documents (P0-14) : documents de tous les utilisateurs, suppression.
 *
 * GET  /admin/documents.php?user=ID&page=N   liste (20 par page), filtrable par propriétaire
 * GET  /admin/documents.php?delete=ID        confirmation (sans JS)
 * POST action=delete, id (CSRF)              suppression, journal, redirection
 *
 * admin_list_documents() et admin_delete_document() de B (R-B-06) si elles existent ; sinon repli sans SQL
 * sur les tables de B : list_documents() de chaque compte, puis delete_document() avec le propriétaire retrouvé.
 */

require_once __DIR__ . '/../../src/web/bootstrap.php';
require_once __DIR__ . '/../../src/documents.php';
require_once __DIR__ . '/../../src/web/admin.php';

$admin = require_admin();

if (($_SERVER['REQUEST_METHOD'] ?? 'GET') === 'POST') {
    csrf_check();
    if (post_string('action') !== 'delete') {
        abort(404);
    }
    $docId = parse_id($_POST['id'] ?? null);
    $doc = $docId === null ? null : adminview_find_document($docId);
    if ($doc === null || !adminview_delete_document($doc)) {
        abort(404);
    }
    audit($admin['id'], 'admin_document_delete', ['document_id' => $doc['id'], 'owner_id' => $doc['owner_id']]);
    flash('success', 'Le document « ' . $doc['title'] . ' » de ' . $doc['owner_email'] . ' a été supprimé.');
    $owner = parse_id(post_string('user'));
    redirect('/admin/documents.php' . ($owner !== null ? '?' . http_build_query(['user' => $owner]) : ''));
}

$ownerFilter = parse_id($_GET['user'] ?? null);

if (array_key_exists('delete', $_GET)) {
    $docId = parse_id($_GET['delete']);
    $doc = $docId === null ? null : adminview_find_document($docId);
    if ($doc === null) {
        abort(404);
    }
    render('pages/admin/documents-confirm', [
        'title' => 'Supprimer un document',
        'page' => 'admin',
        // Administration : pleine largeur pour les tableaux et les filtres, sans colonne de lecture (data-stage).
        'stage' => 'center',
        'viewer' => $admin,
        'doc' => $doc,
        'ownerFilter' => $ownerFilter,
    ]);
    exit;
}

$pageNumber = adminview_page($_GET['page'] ?? null);
$ownerEmail = null;
if ($ownerFilter !== null) {
    $owner = find_user_by_id($ownerFilter);
    if ($owner === null) {
        abort(404);
    }
    $ownerEmail = (string) $owner['email'];
}
$result = adminview_documents_page($ownerFilter, $pageNumber);

render('pages/admin/documents', [
    'title' => 'Documents',
    'page' => 'admin',
    // Administration : pleine largeur pour les tableaux et les filtres, sans colonne de lecture (data-stage).
    'stage' => 'center',
    'viewer' => $admin,
    'documents' => $result['rows'],
    'total' => $result['total'],
    'hasNext' => $result['has_next'],
    'pageNumber' => $pageNumber,
    'pageCount' => $result['total'] !== null ? adminview_page_count($result['total']) : null,
    'ownerFilter' => $ownerFilter,
    'ownerEmail' => $ownerEmail,
]);
