<?php

declare(strict_types=1);

require_once __DIR__ . '/../../src/web/view.php';
require_once __DIR__ . '/../../src/web/errors.php';

return [
    'human_error traduit les codes du contrat' => function (): void {
        assert_same('Ce fichier dépasse 10 Mo.', human_error('fichier_trop_gros'));
        assert_same('Votre session a expiré. Rechargez la page.', human_error('csrf'));
        assert_same("Vous n'avez plus de crédits.", human_error('quota_epuise'));
    },
    'human_error reconnaît embed_failed_ par préfixe' => function (): void {
        assert_contains('momentanément indisponible', human_error('embed_failed_429'));
        assert_contains('momentanément indisponible', human_error('embed_failed_0'));
    },
    'human_error ne renvoie jamais un code inconnu ni un message technique' => function (): void {
        assert_same('Une erreur est survenue. Réessayez.', human_error('SQLSTATE[HY000] Connection refused'));
        assert_same('Une erreur est survenue. Réessayez.', human_error(''));
    },
    'chaque page d\'erreur a son gabarit' => function (): void {
        foreach (array_keys(ERROR_PAGES) as $code) {
            assert_true(is_file(template_file('pages/errors/' . $code)), 'gabarit ' . $code);
        }
    },
];
