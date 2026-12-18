<?php

declare(strict_types=1);

/**
 * Administration des comptes (P0-14) : liste paginée, recherche par e-mail, désactivation, réactivation, suppression.
 *
 * GET  /admin/users.php?q=texte&page=N           liste (20 par page)
 * GET  /admin/users.php?confirm=disable|delete&id=ID   confirmation (sans JS)
 * POST action=disable|enable|delete, id (CSRF)   action, journal, redirection
 *
 * SQL de A sur users seulement. Un administrateur ne peut ni se désactiver ni se supprimer.
 * Suppression : fichiers stockés d'abord (delete_user_files() de B, R-B-07, sinon repli provisoire de A),
 * puis la ligne users ; documents, passages, jetons, requêtes IA et achats partent en cascade (schéma de B).
 */

require_once __DIR__ . '/../../src/web/bootstrap.php';
require_once __DIR__ . '/../../src/documents.php';
require_once __DIR__ . '/../../src/web/admin.php';
require_once __DIR__ . '/../../src/web/admin_provisoire.php';

$admin = require_admin();
$adminId = $admin['id'];

/** Retour à la liste en gardant la recherche et la page d'où vient l'action. */
function users_back(): never
{
    $query = array_filter([
        'q' => adminview_search(post_string('q')),
        'page' => adminview_page(post_string('page')) > 1 ? adminview_page(post_string('page')) : null,
    ]);
    redirect('/admin/users.php' . ($query !== [] ? '?' . http_build_query($query) : ''));
}

if (($_SERVER['REQUEST_METHOD'] ?? 'GET') === 'POST') {
    csrf_check();
    $action = post_string('action');
    if (!in_array($action, ['disable', 'enable', 'delete'], true)) {
        abort(404);
    }
    $targetId = parse_id($_POST['id'] ?? null);
    $target = $targetId === null ? null : find_user_by_id($targetId);
    if ($target === null) {
        abort(404);
    }
    if ($targetId === $adminId) {
        flash('error', $action === 'delete'
            ? 'Vous ne pouvez pas supprimer votre propre compte.'
            : 'Vous ne pouvez pas désactiver votre propre compte.');
        users_back();
    }
    $email = (string) $target['email'];

    if ($action === 'delete') {
        if (function_exists('delete_user_files')) {
            delete_user_files($targetId);
        } else {
            admin_provisoire_delete_user_files($targetId);
        }
        if (!adminview_delete_user_row($targetId, $adminId)) {
            abort(404);
        }
        audit($adminId, 'admin_user_delete', ['target_user_id' => $targetId]);
        flash('success', 'Le compte ' . $email . ' a été supprimé, avec ses documents.');
        users_back();
    }

    $active = $action === 'enable';
    if ((bool) $target['is_active'] !== $active) {
        adminview_set_active($targetId, $active, $adminId);
        audit($adminId, $active ? 'admin_user_enable' : 'admin_user_disable', ['target_user_id' => $targetId]);
    }
    flash('success', $active ? 'Le compte ' . $email . ' est réactivé.' : 'Le compte ' . $email . ' est désactivé : sa session est fermée.');
    users_back();
}

$search = adminview_search($_GET['q'] ?? null);
$pageNumber = adminview_page($_GET['page'] ?? null);

// Confirmation d'une désactivation ou d'une suppression (GET, aucune modification).
if (array_key_exists('confirm', $_GET)) {
    $mode = adminview_allowed($_GET['confirm'], ['disable', 'delete']);
    $targetId = parse_id($_GET['id'] ?? null);
    $target = ($mode === null || $targetId === null) ? null : find_user_by_id($targetId);
    if ($target === null) {
        abort(404);
    }
    if ($targetId === $adminId) {
        flash('error', $mode === 'delete'
            ? 'Vous ne pouvez pas supprimer votre propre compte.'
            : 'Vous ne pouvez pas désactiver votre propre compte.');
        redirect('/admin/users.php');
    }
    render('pages/admin/users-confirm', [
        'title' => $mode === 'delete' ? 'Supprimer un compte' : 'Désactiver un compte',
        'page' => 'admin',
        // Administration : pleine largeur pour les tableaux et les filtres, sans colonne de lecture (data-stage).
        'stage' => 'center',
        'viewer' => $admin,
        'mode' => $mode,
        'target' => public_user($target),
        'documentCount' => $mode === 'delete' ? count(list_documents($targetId)) : 0,
        'search' => $search,
        'pageNumber' => $pageNumber,
    ]);
    exit;
}

$list = adminview_list_users($search, $pageNumber);

render('pages/admin/users', [
    'title' => 'Utilisateurs',
    'page' => 'admin',
    // Administration : pleine largeur pour les tableaux et les filtres, sans colonne de lecture (data-stage).
    'stage' => 'center',
    'viewer' => $admin,
    'users' => array_map('public_user', $list['rows']),
    'total' => $list['total'],
    'search' => $search,
    'pageNumber' => $pageNumber,
    'pageCount' => adminview_page_count($list['total']),
    'adminId' => $adminId,
]);
