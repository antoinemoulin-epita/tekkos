<?php

declare(strict_types=1);

/**
 * Pages d'erreur humaines (403, 404, 419, 429, 500) et traduction des codes d'erreur de B et C.
 *
 * Règle : jamais de message d'exception, de chemin, de requête SQL ni de trace à l'écran.
 * Le détail technique part dans error_log. En local avec APP_DEBUG, la page 500 peut l'afficher
 * dans un bloc <pre> échappé.
 */

require_once __DIR__ . '/config.php';

const ERROR_PAGES = [
    403 => 'Accès refusé',
    404 => 'Page introuvable',
    419 => 'Session expirée',
    429 => 'Trop de tentatives',
    500 => 'Une erreur est survenue',
];

/** Messages humains des codes d'erreur de B et C (CONTRACTS §7). */
const HUMAN_ERRORS = [
    'fichier_manquant' => 'Aucun fichier reçu. Choisissez un fichier TXT, PDF ou DOCX.',
    'fichier_trop_gros' => 'Ce fichier dépasse 10 Mo.',
    'format_non_supporte' => 'Format non pris en charge. Formats acceptés : TXT, PDF (texte) et DOCX.',
    'document_vide' => "Aucun texte n'a pu être extrait. S'il s'agit d'un PDF scanné, il n'est pas pris en charge.",
    'trop_de_questions' => 'Vous avez posé beaucoup de questions en peu de temps. Patientez quelques minutes.',
    'requete_en_cours' => 'Une autre question est encore en cours. Attendez sa réponse ou arrêtez-la, puis réessayez.',
    'depot_en_cours' => 'Un autre dépôt est encore en cours. Attendez qu\'il se termine, puis réessayez.',
    'trop_de_depots' => 'Vous avez déposé beaucoup de documents en peu de temps. Réessayez dans une heure.',
    'pdf_illisible' => "Ce fichier PDF est protégé ou endommagé : il n'a pas pu être lu.",
    'docx_illisible' => 'Ce fichier DOCX est illisible ou endommagé.',
    'document_trop_long' => 'Ce document est trop long pour être analysé (environ 300 000 caractères au plus).',
    'stockage_impossible' => "Le fichier n'a pas pu être enregistré. Réessayez plus tard.",
    'quota_epuise' => "Vous n'avez plus de crédits.",
    'credits_insuffisants' => "Vous n'avez plus de crédits.",
    'delai_depasse' => 'La réponse a pris trop de temps. Réessayez.',
    'fournisseur_indisponible' => "Le service d'IA est indisponible pour le moment. Réessayez plus tard.",
    'erreur_reseau' => "Problème de connexion au service d'IA. Réessayez.",
    'reponse_invalide' => 'La réponse reçue était inutilisable. Réessayez.',
    'offre_inconnue' => "Cette offre n'existe plus.",
    'paiement_refuse' => 'Le paiement simulé a été refusé.',
    'facturation_incomplete' => "Complétez l'adresse de facturation.",
    'csrf' => 'Votre session a expiré. Rechargez la page.',
    'aucun_document' => 'Déposez d\'abord un document : les réponses viennent uniquement de vos documents.',
    'introuvable' => 'Ce passage ou ce document est introuvable.',
    'non_connecte' => 'Votre session a expiré. Reconnectez-vous.',
];

const HUMAN_ERROR_DEFAULT = 'Une erreur est survenue. Réessayez.';

/** Message humain pour un code d'erreur de B ou C ; message générique pour tout code inconnu. */
function human_error(string $code): string
{
    if (str_starts_with($code, 'embed_failed')) {
        return 'Le service d\'analyse des documents est momentanément indisponible. Réessayez dans quelques minutes.';
    }

    return HUMAN_ERRORS[$code] ?? HUMAN_ERROR_DEFAULT;
}

/**
 * Code court porté par une exception de B ou C (RuntimeException dont le message est le code, CONTRACTS §1),
 * ou chaîne vide pour toute autre exception (PDOException, Exception de smalot/pdfparser…) : leur message est
 * technique et ne doit jamais devenir un message affiché.
 */
function exception_code(Throwable $error): string
{
    if (!$error instanceof RuntimeException || $error instanceof PDOException) {
        return '';
    }
    $code = $error->getMessage();

    return preg_match('/^[a-z][a-z0-9_]{0,63}$/', $code) === 1 ? $code : '';
}

/**
 * Fixe le code HTTP de la réponse.
 * 419 n'est pas un code enregistré : Apache le remplace par 500 si PHP ne donne pas aussi la ligne
 * de statut complète. On l'écrit donc explicitement, avec son libellé.
 */
function send_status(int $code): void
{
    if ($code === 419) {
        $protocol = (string) ($_SERVER['SERVER_PROTOCOL'] ?? 'HTTP/1.1');
        $protocol = preg_match('#^HTTP/\d(\.\d)?$#', $protocol) === 1 ? $protocol : 'HTTP/1.1';
        header($protocol . ' 419 Page Expired', true, 419);

        return;
    }
    http_response_code($code);
}

/**
 * Affiche une page d'erreur avec son code HTTP, sans arrêter le script.
 * Si le gabarit lui-même échoue (base hors service, gabarit cassé), affiche une page minimale.
 */
function render_error_page(int $code, array $data = []): void
{
    if (!isset(ERROR_PAGES[$code])) {
        $code = $code >= 400 && $code < 500 ? 404 : 500;
    }
    if (!headers_sent()) {
        send_status($code);
        if (isset($data['retryAfter']) && is_int($data['retryAfter'])) {
            header('Retry-After: ' . max(1, $data['retryAfter']));
        }
    }
    $data += ['title' => ERROR_PAGES[$code], 'page' => 'error', 'stage' => 'none', 'code' => $code];
    if ($code === 500) {
        // Pas d'accès à la base pour afficher l'en-tête : elle est peut-être la cause de l'erreur.
        $data += ['viewer' => null];
    }

    $level = ob_get_level();
    try {
        render('pages/errors/' . $code, $data);
    } catch (Throwable $error) {
        while (ob_get_level() > $level) {
            ob_end_clean();
        }
        error_log('Page d\'erreur ' . $code . ' impossible à afficher : ' . $error->getMessage());
        echo '<!doctype html><html lang="fr"><meta charset="utf-8"><title>Erreur</title>'
            . '<main id="page"><h1>' . htmlspecialchars(ERROR_PAGES[$code], ENT_QUOTES, 'UTF-8') . '</h1>'
            . '<p><a href="/">Revenir à l\'accueil</a></p></main></html>';
    }
}

/** Arrête la requête avec une page d'erreur (403, 404, 419, 429, 500). */
function abort(int $code, array $data = []): never
{
    render_error_page($code, $data);
    exit;
}

/** Ligne de journal complète pour une exception (jamais affichée à l'écran). */
function describe_exception(Throwable $error): string
{
    return sprintf(
        '%s: %s dans %s:%d%s%s',
        $error::class,
        $error->getMessage(),
        $error->getFile(),
        $error->getLine(),
        PHP_EOL,
        $error->getTraceAsString()
    );
}

/** Gestionnaire d'exceptions non attrapées : détail dans error_log, page 500 humaine à l'écran. */
function handle_uncaught(Throwable $error): void
{
    error_log('[tekkos] ' . describe_exception($error));
    while (ob_get_level() > 0) {
        ob_end_clean();
    }
    $debug = null;
    try {
        $debug = app_debug() ? describe_exception($error) : null;
    } catch (Throwable) {
        $debug = null;
    }
    render_error_page(500, ['debugDetail' => $debug]);
}

/** Erreurs fatales (mémoire, temps dépassé) : même page 500 si rien n'a encore été envoyé. */
function handle_shutdown(): void
{
    $last = error_get_last();
    $fatal = E_ERROR | E_PARSE | E_CORE_ERROR | E_COMPILE_ERROR | E_USER_ERROR;
    if ($last === null || ($last['type'] & $fatal) === 0) {
        return;
    }
    error_log(sprintf('[tekkos] erreur fatale : %s dans %s:%d', $last['message'], $last['file'], $last['line']));
    if (headers_sent()) {
        return;
    }
    while (ob_get_level() > 0) {
        ob_end_clean();
    }
    render_error_page(500, ['viewer' => null]);
}
