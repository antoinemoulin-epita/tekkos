<?php

declare(strict_types=1);

require_once __DIR__ . '/../../src/web/chat_flow.php';
require_once __DIR__ . '/../../src/web/file_provisoire.php';
require_once __DIR__ . '/../../src/web/upload_flow.php';

/** Lignes de search() de B, triées par distance, pour les tests du repli. */
function flux_rows(int $count): array
{
    $rows = [];
    for ($i = 1; $i <= $count; $i++) {
        $rows[] = [
            'chunk_id' => (string) (100 + $i),
            'document_id' => $i % 2 === 0 ? '7' : '8',
            'titre_document' => 'Doc ' . ($i % 2 === 0 ? '7' : '8'),
            'position' => (string) $i,
            'texte' => 'Passage numéro ' . $i . ' sur le remboursement des repas.',
            'distance' => (string) (0.3 + $i / 1000 + 0.000049),
        ];
    }

    return $rows;
}

return [
    'sse_format écrit event et data sur une ligne, sauts de ligne du texte échappés' => function (): void {
        $out = sse_format('token', ['t' => "ligne 1\nligne 2 « é »"]);
        assert_same("event: token\ndata: {\"t\":\"ligne 1\\nligne 2 « é »\"}\n\n", $out);
        assert_same(2, substr_count($out, "\n") - 1, 'exactement deux lignes avant la ligne vide');
    },
    'sse_format garde les décimales et refuse un nom d\'événement invalide' => function (): void {
        assert_contains('"threshold":0.5', sse_format('retrieval', ['threshold' => 0.5]));
        assert_contains('"cost":0.0', sse_format('done', ['cost' => 0.0]));
        assert_throws(InvalidArgumentException::class, fn () => sse_format("done\ndata: x", []));
        assert_throws(InvalidArgumentException::class, fn () => sse_format('', []));
    },
    'sse_comment_format : une seule ligne commençant par deux-points' => function (): void {
        assert_same(": ping\n\n", sse_comment_format('ping'));
        assert_same(": a b\n\n", sse_comment_format("a\r\nb"));
        assert_same(":\n\n", sse_comment_format(''));
    },
    'sse_error_payload : message humain, code inconnu remplacé' => function (): void {
        assert_same(['code' => 'delai_depasse', 'message' => 'La réponse a pris trop de temps. Réessayez.'], sse_error_payload('delai_depasse'));
        $payload = sse_error_payload('');
        assert_same('erreur_interne', $payload['code']);
        assert_same('Une erreur est survenue. Réessayez.', $payload['message']);
        assert_contains('momentanément indisponible', sse_error_payload('embed_failed_429')['message']);
    },
    'exception_code : code court seulement pour une RuntimeException' => function (): void {
        assert_same('document_vide', exception_code(new RuntimeException('document_vide')));
        assert_same('', exception_code(new Exception('Secured pdf file are currently not supported.')));
        assert_same('', exception_code(new RuntimeException('Unable to open /var/www/x.pdf')));
        assert_same('', exception_code(new PDOException('SQLSTATE[HY000]')));
    },
    'repli : top des K premiers au format de C-01, field des 500' => function (): void {
        $mimes = [7 => 'application/pdf', 8 => 'text/plain'];
        $r = chat_provisoire_retrieval(flux_rows(12), 5, 0.5, $mimes, 'remboursement repas');
        assert_same(5, $r['k']);
        assert_same(0.5, $r['threshold']);
        assert_same(5, count($r['top']));
        assert_same(12, count($r['field']));
        assert_same([101, 0.301], $r['field'][0]);
        assert_same(0.301, $r['best_distance']);
        $first = $r['top'][0];
        assert_same(['n', 'chunk_id', 'document_id', 'title', 'mime_type', 'type', 'position', 'excerpt', 'distance'], array_keys($first));
        assert_same(1, $first['n']);
        assert_same(101, $first['chunk_id']);
        assert_same(8, $first['document_id']);
        assert_same('txt', $first['type']);
        assert_same('pdf', $r['top'][1]['type']);
        assert_same([1, 2, 3, 4, 5], array_column($r['top'], 'n'));
    },
    'repli : sans passage, best_distance null et résultat introuvable' => function (): void {
        $r = chat_provisoire_retrieval([], 5, 0.5, [], 'x');
        assert_same(null, $r['best_distance']);
        assert_same([], $r['top']);
        $result = chat_provisoire_result($r, 12);
        assert_same('not_found', $result['status']);
        assert_same([], $result['sources']);
    },
    'repli : au-delà du seuil introuvable, sous le seuil done sans texte inventé' => function (): void {
        $far = chat_provisoire_retrieval([['chunk_id' => 1, 'document_id' => 1, 'titre_document' => 'A', 'position' => 1, 'texte' => 't', 'distance' => 0.58]], 5, 0.5, [], 'q');
        assert_same('not_found', chat_provisoire_result($far, 1)['status']);
        $near = chat_provisoire_retrieval([['chunk_id' => 1, 'document_id' => 1, 'titre_document' => 'A', 'position' => 1, 'texte' => 't', 'distance' => 0.5]], 5, 0.5, [], 'q');
        $done = chat_provisoire_result($near, 1);
        assert_same('answered', $done['status']);
        assert_same('', $done['answer']);
        assert_false($done['ai_available']);
        assert_same(null, $done['model']);
        assert_same(1, count($done['sources']));
    },
    'flux : type ajouté depuis mime_type ou depuis le document' => function (): void {
        $items = chat_with_types([
            ['document_id' => 3, 'mime_type' => 'application/pdf'],
            ['document_id' => 4],
            ['document_id' => 9],
        ], [4 => 'text/plain']);
        assert_same(['pdf', 'txt', null], array_column($items, 'type'));
        assert_same('text/plain', $items[1]['mime_type']);
        assert_same(null, $items[2]['mime_type']);
    },
    'flux : notfound prend le top de retrieval, done marque ai_available' => function (): void {
        $retrieval = ['k' => 5, 'threshold' => 0.5, 'best_distance' => 0.62, 'top' => [['n' => 1, 'chunk_id' => 4]]];
        $nf = chat_notfound_event(['status' => 'not_found', 'question_id' => 9, 'best_distance' => 0.62, 'threshold' => 0.5, 'sources' => []], $retrieval);
        assert_same(['question_id' => 9, 'best_distance' => 0.62, 'threshold' => 0.5, 'top' => [['n' => 1, 'chunk_id' => 4]]], $nf);
        assert_true(chat_done_event(['status' => 'answered', 'sources' => []], [], true)['ai_available']);
        assert_false(chat_done_event(['status' => 'answered', 'ai_available' => false, 'sources' => []], [], false)['ai_available']);
        $rebuilt = chat_retrieval_from_result(['best_distance' => 0.3, 'threshold' => 0.5, 'sources' => [['document_id' => 2, 'mime_type' => 'text/plain']]], []);
        assert_same(1, $rebuilt['k']);
        assert_same('txt', $rebuilt['top'][0]['type']);
    },
    'flux : incident limité à from, to, reason en texte' => function (): void {
        assert_same(['from' => 'a', 'to' => 'b', 'reason' => ''], chat_incident_event(['from' => 'a', 'to' => 'b', 'reason' => ['x'], 'secret' => 'k']));
    },
    'question : vide, trop longue, correcte' => function (): void {
        assert_same('Écrivez votre question.', chat_validate_question('   ')['error']);
        assert_contains('1000', (string) chat_validate_question(str_repeat('a', 1001))['error']);
        assert_same(['value' => 'Bonjour ?', 'error' => null], chat_validate_question(' Bonjour ? '));
    },
    'question : lue dans le champ ou dans un corps JSON' => function (): void {
        $_POST = ['question' => 'champ'];
        assert_same('champ', chat_question_from_request());
        $_POST = [];
        $_SERVER['CONTENT_TYPE'] = 'text/plain';
        assert_same('', chat_question_from_request());
        unset($_SERVER['CONTENT_TYPE']);
    },
    'fichier : nom stocké refusé s\'il contient un chemin ou commence par un point' => function (): void {
        assert_same('a1b2c3.pdf', file_safe_stored_name('a1b2c3.pdf'));
        foreach (['', '../etc/passwd', 'a/b.pdf', 'a\\b.pdf', '..', 'x..pdf', '.htaccess', "a\0.pdf", "a\n.txt", str_repeat('a', 256)] as $bad) {
            assert_same(null, file_safe_stored_name($bad), 'refusé : ' . json_encode($bad));
        }
    },
    'fichier : chemin dans le dossier de stockage seulement' => function (): void {
        $dir = sys_get_temp_dir() . '/tekkos-files-' . getmypid();
        mkdir($dir . '/sous', 0700, true);
        file_put_contents($dir . '/ok.txt', 'x');
        file_put_contents(dirname($dir) . '/tekkos-dehors-' . getmypid() . '.txt', 'x');
        symlink(dirname($dir) . '/tekkos-dehors-' . getmypid() . '.txt', $dir . '/lien.txt');
        try {
            assert_same(realpath($dir . '/ok.txt'), file_storage_path($dir, 'ok.txt'));
            assert_same(null, file_storage_path($dir, 'absent.txt'));
            assert_same(null, file_storage_path($dir, 'sous'));
            assert_same(null, file_storage_path($dir, 'lien.txt'), 'lien symbolique vers l\'extérieur');
        } finally {
            unlink($dir . '/lien.txt');
            unlink(dirname($dir) . '/tekkos-dehors-' . getmypid() . '.txt');
            unlink($dir . '/ok.txt');
            rmdir($dir . '/sous');
            rmdir($dir);
        }
    },
    'fichier : nom de téléchargement nettoyé, extension tirée du type' => function (): void {
        assert_same('Procédure remboursement.pdf', file_download_name('Procédure "remboursement"', 'application/pdf'));
        assert_same('a b c.txt', file_download_name("a/b\\c\r\n", 'text/plain'));
        assert_same('document.docx', file_download_name('../..', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'));
        assert_same('x', file_download_name('x', 'image/png'));
    },
    'fichier : Content-Disposition avec nom ASCII et filename* encodé' => function (): void {
        $header = file_content_disposition('Été 2026 ; "test".pdf');
        assert_true(str_starts_with($header, 'inline; filename="'), $header);
        assert_contains("filename*=UTF-8''%C3%89t%C3%A9%202026%20test%20.pdf", $header);
        assert_same(1, preg_match('/^inline; filename="[A-Za-z0-9 ._()-]+"; /', $header), $header);
        assert_not_contains("\n", $header);
    },
    'fichier : sandbox sauf pour les PDF' => function (): void {
        assert_contains('sandbox', file_csp('txt'));
        assert_contains('sandbox', file_csp('docx'));
        assert_not_contains('sandbox', file_csp('pdf'));
    },
    'dépôt : code HTTP selon le code d\'erreur' => function (): void {
        assert_same(413, doc_upload_status('fichier_trop_gros'));
        assert_same(422, doc_upload_status('format_non_supporte'));
        assert_same(422, doc_upload_status('document_vide'));
        assert_same(503, doc_upload_status('embed_failed_0'));
        assert_same(503, doc_upload_status('stockage_impossible'));
    },
];
