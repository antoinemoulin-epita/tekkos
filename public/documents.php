<?php

declare(strict_types=1);

/**
 * Documents (P0-06) : liste, dépôt, modification du titre et de la description, suppression.
 *
 * GET  /documents.php              liste et formulaire de dépôt
 * GET  /documents.php?edit=ID      formulaire de modification
 * GET  /documents.php?delete=ID    confirmation de suppression (sans JS)
 * POST action=upload|update|delete (CSRF), puis redirection (motif POST, redirection, GET)
 *
 * Droits : chaque document est cherché parmi ceux de l'utilisateur connecté (list_documents, update_document
 * et delete_document de B filtrent sur user_id). Un document d'un autre utilisateur donne 404.
 */

require_once __DIR__ . '/../src/web/bootstrap.php';
require_once __DIR__ . '/../src/documents.php';
require_once __DIR__ . '/../src/web/documents_view.php';
require_once __DIR__ . '/../src/web/upload_provisoire.php';

doc_require_optional('upload.php');

$user = require_login();
$userId = $user['id'];
$method = $_SERVER['REQUEST_METHOD'] ?? 'GET';

$view = [
    'title' => 'Mes documents',
    'page' => 'documents',
    'viewer' => $user,
    'uploadError' => null,
    'fieldErrors' => [],
    'old' => ['title' => '', 'description' => ''],
];

if ($method === 'POST') {
    // Corps trop gros : PHP a vidé $_POST (jeton CSRF compris). Rien n'est modifié : on affiche seulement l'erreur.
    if (doc_post_too_large()) {
        http_response_code(413);
        $view['uploadError'] = doc_error_message('fichier_trop_gros');
        $view['documents'] = doc_list_for_view($userId);
        render('pages/documents', $view);
        exit;
    }
    csrf_check();

    $action = post_string('action');
    if ($action === 'upload') {
        $title = validate_text(post_string('title'), DOC_TITLE_MAX, false);
        $description = validate_text(post_string('description'), DOC_DESCRIPTION_MAX, false);
        $view['old'] = ['title' => $title['value'], 'description' => $description['value']];
        $view['fieldErrors'] = array_filter(['title' => $title['error'], 'description' => $description['error']]);

        if ($view['fieldErrors'] === [] && rate_limit_hit('upload', (string) $userId, UPLOAD_RATE_MAX, UPLOAD_RATE_WINDOW)) {
            http_response_code(429);
            header('Retry-After: ' . rate_limit_wait('upload', (string) $userId, UPLOAD_RATE_MAX, UPLOAD_RATE_WINDOW));
            $view['uploadError'] = human_error('trop_de_depots');
            $view['documents'] = doc_list_for_view($userId);
            render('pages/documents', $view);
            exit;
        }
        if ($view['fieldErrors'] === []) {
            $stored = null;
            try {
                $file = $_FILES['file'] ?? null;
                if (!is_array($file)) {
                    throw new RuntimeException('fichier_manquant');
                }
                $stored = function_exists('handle_upload') ? handle_upload($file) : upload_provisoire($file);
                $docTitle = $title['value'] !== '' ? $title['value'] : doc_default_title((string) $stored['original_name']);
                $docId = ingest_document($userId, $stored['path'], $stored['filename'], $stored['mime'], $docTitle, $description['value']);

                audit($userId, 'document_upload', ['document_id' => $docId, 'mime' => $stored['mime']]);
                flash('success', 'Document « ' . $docTitle . ' » ajouté.');
                redirect('/documents.php');
            } catch (Throwable $error) {
                // Le fichier déjà rangé ne doit pas rester sans document (CONTRACTS R-B-13 point 2).
                if (is_array($stored) && is_string($stored['path'] ?? null) && is_file($stored['path'])) {
                    unlink($stored['path']);
                }
                $code = $error instanceof RuntimeException && !$error instanceof PDOException ? $error->getMessage() : '';
                if ($code === '' && is_array($stored) && doc_type((string) $stored['mime']) === 'pdf') {
                    // smalot/pdfparser lève une Exception en anglais (PDF chiffré ou corrompu) : jamais affichée.
                    $code = 'pdf_illisible';
                }
                error_log('[tekkos] dépôt refusé (' . ($code !== '' ? $code : 'inconnu') . ') : ' . $error::class . ' ' . $error->getMessage());
                $view['uploadError'] = doc_error_message($code);
            }
        }
        http_response_code(422);
        $view['documents'] = doc_list_for_view($userId);
        render('pages/documents', $view);
        exit;
    }

    $docId = parse_id($_POST['id'] ?? null);
    $doc = $docId === null ? null : doc_find_for_user($userId, $docId);
    if ($doc === null) {
        abort(404);
    }

    if ($action === 'update') {
        $title = validate_text(post_string('title'), DOC_TITLE_MAX);
        $description = validate_text(post_string('description'), DOC_DESCRIPTION_MAX, false);
        $errors = array_filter(['title' => $title['error'], 'description' => $description['error']]);
        if ($errors !== []) {
            http_response_code(422);
            render('pages/documents-edit', [
                'title' => 'Modifier un document',
                'page' => 'documents',
                'viewer' => $user,
                'doc' => $doc,
                'old' => ['title' => $title['value'], 'description' => $description['value']],
                'fieldErrors' => $errors,
            ]);
            exit;
        }
        if ($title['value'] === $doc['title'] && $description['value'] === $doc['description']) {
            // Rien n'a changé : update_document() renverrait false (R-B-05 point 4), ce n'est pas une erreur.
            flash('info', 'Aucune modification.');
            redirect('/documents.php');
        }
        if (!update_document($userId, $doc['id'], $title['value'], $description['value'])) {
            abort(404);
        }
        audit($userId, 'document_update', ['document_id' => $doc['id']]);
        flash('success', 'Document « ' . $title['value'] . ' » modifié.');
        redirect('/documents.php');
    }

    if ($action === 'delete') {
        if (!delete_document($userId, $doc['id'])) {
            abort(404);
        }
        audit($userId, 'document_delete', ['document_id' => $doc['id']]);
        flash('success', 'Document « ' . $doc['title'] . ' » supprimé.');
        redirect('/documents.php');
    }

    abort(404);
}

// GET : formulaire de modification ou confirmation de suppression d'un document de l'utilisateur.
foreach (['edit' => 'pages/documents-edit', 'delete' => 'pages/documents-delete'] as $param => $template) {
    if (!array_key_exists($param, $_GET)) {
        continue;
    }
    $docId = parse_id($_GET[$param]);
    $doc = $docId === null ? null : doc_find_for_user($userId, $docId);
    if ($doc === null) {
        abort(404);
    }
    render($template, [
        'title' => $param === 'edit' ? 'Modifier un document' : 'Supprimer un document',
        'page' => 'documents',
        'viewer' => $user,
        'doc' => $doc,
        'old' => ['title' => $doc['title'], 'description' => $doc['description']],
        'fieldErrors' => [],
    ]);
    exit;
}

$view['documents'] = doc_list_for_view($userId);
render('pages/documents', $view);
