<?php

declare(strict_types=1);

require_once __DIR__ . '/../../src/web/documents_view.php';
require_once __DIR__ . '/../../src/web/upload_provisoire.php';

/** Code de la RuntimeException levée par $callback, ou chaîne vide. */
function upload_error_code(callable $callback): string
{
    try {
        $callback();
    } catch (RuntimeException $error) {
        return $error->getMessage();
    }

    return '';
}

return [
    'doc_type déduit pdf, docx et txt du type MIME et refuse le reste' => function (): void {
        assert_same('pdf', doc_type('application/pdf'));
        assert_same('docx', doc_type('application/vnd.openxmlformats-officedocument.wordprocessingml.document'));
        assert_same('txt', doc_type('TEXT/PLAIN'));
        assert_same(null, doc_type('image/png'));
        assert_same(null, doc_type('application/x-dosexec'));
        assert_same('PDF', doc_type_label('pdf'));
        assert_same('Fichier', doc_type_label(null));
    },
    'doc_error_message connaît pdf_illisible et délègue le reste à human_error' => function (): void {
        assert_contains('PDF est protégé ou endommagé', doc_error_message('pdf_illisible'));
        assert_same(human_error('fichier_trop_gros'), doc_error_message('fichier_trop_gros'));
        assert_same('Une erreur est survenue. Réessayez.', doc_error_message('Unable to find startxref'));
    },
    'titre par défaut : nom du fichier sans extension ni chemin' => function (): void {
        assert_same('procedure-remboursement', doc_default_title('procedure-remboursement.txt'));
        assert_same('rapport', doc_default_title('C:\\Users\\x\\rapport.pdf'));
        assert_same('Document sans titre', doc_default_title('.pdf'));
        assert_same(255, mb_strlen(doc_default_title(str_repeat('é', 300) . '.txt')));
    },
    'nom d\'origine nettoyé : sans chemin ni caractère de contrôle' => function (): void {
        assert_same('note.txt', doc_clean_original_name("../../etc/no\x00te.txt"));
    },
    'doc_ini_bytes lit les tailles de php.ini' => function (): void {
        assert_same(14 * 1024 * 1024, doc_ini_bytes('14M'));
        assert_same(512 * 1024, doc_ini_bytes('512k'));
        assert_same(1024 ** 3, doc_ini_bytes('1G'));
        assert_same(0, doc_ini_bytes(''));
        assert_same(0, doc_ini_bytes('beaucoup'));
    },
    'doc_post_too_large repère un corps vidé par PHP' => function (): void {
        $saved = $_SERVER['CONTENT_LENGTH'] ?? null;
        $_SERVER['CONTENT_LENGTH'] = (string) (doc_ini_bytes((string) ini_get('post_max_size')) + 1);
        $_FILES = [];
        assert_true(doc_post_too_large());
        $_POST = ['_csrf' => 'x'];
        assert_false(doc_post_too_large());
        $_SERVER['CONTENT_LENGTH'] = '100';
        $_POST = [];
        assert_false(doc_post_too_large());
        $_SERVER['CONTENT_LENGTH'] = $saved;
    },
    'dépôt provisoire : codes d\'erreur de réception traduits' => function (): void {
        $base = ['name' => 'a.txt', 'type' => 'text/plain', 'tmp_name' => '/tmp/x', 'size' => 10];
        assert_same('fichier_manquant', upload_error_code(fn () => upload_provisoire_check([])));
        assert_same('fichier_manquant', upload_error_code(fn () => upload_provisoire_check(['error' => UPLOAD_ERR_NO_FILE] + $base)));
        assert_same('fichier_trop_gros', upload_error_code(fn () => upload_provisoire_check(['error' => UPLOAD_ERR_INI_SIZE] + $base)));
        assert_same('fichier_trop_gros', upload_error_code(fn () => upload_provisoire_check(['error' => UPLOAD_ERR_FORM_SIZE] + $base)));
        assert_same('stockage_impossible', upload_error_code(fn () => upload_provisoire_check(['error' => UPLOAD_ERR_CANT_WRITE] + $base)));
        assert_same('fichier_manquant', upload_error_code(fn () => upload_provisoire_check(['error' => [0, 0]] + $base)));
    },
    'dépôt provisoire : 10 Mo au plus, fichier vide refusé, fichier non reçu par HTTP refusé' => function (): void {
        $base = ['name' => 'a.txt', 'type' => 'text/plain', 'tmp_name' => __FILE__, 'error' => UPLOAD_ERR_OK];
        assert_same('fichier_trop_gros', upload_error_code(fn () => upload_provisoire_check(['size' => DOC_MAX_BYTES + 1] + $base)));
        assert_same('document_vide', upload_error_code(fn () => upload_provisoire_check(['size' => 0] + $base)));
        // Un chemin local quelconque (ici ce fichier de test) n'a pas été reçu par HTTP : refusé.
        assert_same('fichier_manquant', upload_error_code(fn () => upload_provisoire_check(['size' => 10] + $base)));
    },
    'extrait : espaces regroupés, 300 caractères au plus' => function (): void {
        assert_same('a b c', chatview_excerpt("a \n\n b\tc"));
        $long = chatview_excerpt(str_repeat('mot ', 200));
        assert_same(300, mb_strlen($long));
        assert_true(str_ends_with($long, '…'));
    },
    'extrait centré sur les mots de la question' => function (): void {
        $text = str_repeat('Introduction sans rapport avec le sujet. ', 15)
            . 'Plafonds : le repas est remboursé dans la limite de 25 euros. ' . str_repeat('Suite du texte. ', 20);
        $excerpt = chatview_focused_excerpt($text, 'Quel est le plafond de remboursement du repas ?');
        assert_contains('25 euros', $excerpt);
        assert_true(str_starts_with($excerpt, '…'));
        assert_true(mb_strlen($excerpt) <= 300);
        assert_same(chatview_excerpt($text), chatview_focused_excerpt($text, 'xyz'));
    },
    'repli : seuls les passages sous le seuil, numérotés, avec la meilleure distance' => function (): void {
        $rows = [
            ['chunk_id' => 9, 'document_id' => 4, 'titre_document' => 'Procédure', 'position' => 2, 'texte' => 'Le repas : 25 euros.', 'distance' => '0.4312'],
            ['chunk_id' => 7, 'document_id' => 5, 'titre_document' => 'Contrat', 'position' => 1, 'texte' => 'Autre.', 'distance' => '0.58'],
        ];
        $result = chatview_from_search($rows, 0.5, [4 => 'txt']);
        assert_same('passages', $result['status']);
        assert_same(1, count($result['sources']));
        assert_same(1, $result['sources'][0]['n']);
        assert_same('txt', $result['sources'][0]['type']);
        assert_same(2, $result['sources'][0]['position']);
        assert_same('0,43', format_distance($result['best_distance']));
    },
    'repli : aucun passage sous le seuil donne « introuvable » avec la distance la plus proche' => function (): void {
        $rows = [['chunk_id' => 7, 'document_id' => 5, 'titre_document' => 'Contrat', 'position' => 1, 'texte' => 'x', 'distance' => 0.58]];
        $result = chatview_from_search($rows, 0.5);
        assert_same('not_found', $result['status']);
        assert_same('0,58', format_distance($result['best_distance']));
        assert_same('not_found', chatview_from_search([], 0.5)['status']);
    },
    'citations : texte échappé, [n] connu changé en lien, [n] inconnu laissé en texte' => function (): void {
        $html = chatview_cite_html('<script>alert(1)</script> Le repas : 25 € [1], voir aussi [3].', [1, 2]);
        assert_not_contains('<script>', $html);
        assert_contains('&lt;script&gt;', $html);
        assert_contains('<a href="#source-1" class="citation" aria-label="Source 1">[1]</a>', $html);
        assert_contains('[3].', $html);
        assert_not_contains('#source-3', $html);
    },
    'réponse de C : sources normalisées, type déduit du MIME, « introuvable » sans source' => function (): void {
        $answer = chatview_from_answer([
            'status' => 'answered', 'answer' => 'Le plafond est de 25 euros [1].',
            'sources' => [['n' => 1, 'document_id' => 4, 'title' => 'Procédure', 'mime_type' => 'application/pdf', 'position' => 7, 'excerpt' => 'Le repas…', 'distance' => 0.4312]],
            'best_distance' => 0.4312, 'threshold' => 0.5, 'credits_left' => 12,
        ], 0.5);
        assert_same('answered', $answer['status']);
        assert_same('pdf', $answer['sources'][0]['type']);
        assert_same(12, $answer['credits_left']);
        assert_contains('href="#source-1"', (string) $answer['answer_html']);

        $notFound = chatview_from_answer(['status' => 'not_found', 'best_distance' => 0.62, 'threshold' => 0.5, 'sources' => []], 0.5);
        assert_same('not_found', $notFound['status']);
        assert_same(null, $notFound['answer_html']);
        assert_same([], $notFound['sources']);
    },
];
