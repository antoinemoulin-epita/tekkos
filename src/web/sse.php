<?php

declare(strict_types=1);

/**
 * Flux SSE (Server-Sent Events) de public/chat_stream.php (THE_PLAN §4.4, CONTRACTS §5).
 *
 * Format : « event: <nom>\ndata: <json sur une ligne>\n\n ». Le navigateur lit le flux avec fetch (POST et CSRF),
 * pas avec EventSource : une question coûte un appel payant, elle ne doit pas pouvoir partir d'un simple lien.
 *
 * Limites de PHP à connaître :
 * - PHP n'a qu'un fil d'exécution. Pendant un appel bloquant (embedding, LLM), rien ne peut être écrit : le ping
 *   de 15 s n'est envoyé qu'aux points de passage (sse_ping_if_due() entre deux étapes, et à chaque événement).
 * - Sous Linux, max_execution_time compte le temps processeur, pas l'attente réseau : la limite de 90 s est donc
 *   vérifiée à la main (sse_expired()) ; les appels réseau de B et C ont leurs propres délais (30 s pour embed()).
 */

const SSE_MAX_SECONDS = 90;
const SSE_PING_SECONDS = 15;

/**
 * État du flux : début, dernier envoi, flux ouvert. Une seule réponse par requête, donc un état statique suffit.
 *
 * @return array{opened: bool, start: float, last: float}
 */
function &sse_state(): array
{
    static $state = ['opened' => false, 'start' => 0.0, 'last' => 0.0];

    return $state;
}

/**
 * Texte d'un événement. Le JSON tient sur une ligne (json_encode n'écrit jamais de saut de ligne brut :
 * ceux du texte deviennent \n). Le nom est limité à [a-z_] : un nom venu d'ailleurs ne peut pas casser le format.
 */
function sse_format(string $name, array $data): string
{
    if (preg_match('/^[a-z][a-z_]{0,31}$/', $name) !== 1) {
        throw new InvalidArgumentException('nom d\'événement SSE invalide');
    }
    $json = json_encode($data, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_PRESERVE_ZERO_FRACTION | JSON_THROW_ON_ERROR);

    return 'event: ' . $name . "\ndata: " . $json . "\n\n";
}

/** Texte d'un commentaire SSE (ignoré par le client) : une ligne, sans retour chariot. */
function sse_comment_format(string $text): string
{
    $text = trim((string) preg_replace('/[\r\n]+/', ' ', $text));

    return ':' . ($text !== '' ? ' ' . $text : '') . "\n\n";
}

/**
 * Ouvre le flux : en-têtes de CONTRACTS §5, session libérée, tampons et compression désactivés.
 * À appeler une fois, après les contrôles (session, CSRF, validation) et avant le travail long.
 */
function sse_open(): void
{
    $state = &sse_state();
    if ($state['opened']) {
        return;
    }

    // Sans cela, la session reste verrouillée pendant toute la réponse et bloque les autres pages de l'utilisateur.
    if (session_status() === PHP_SESSION_ACTIVE) {
        session_write_close();
    }
    // Le client qui ferme la connexion (nouvelle question, navigation) arrête le script au prochain envoi.
    ignore_user_abort(false);
    set_time_limit(SSE_MAX_SECONDS + 30);

    ini_set('zlib.output_compression', '0');
    ini_set('implicit_flush', '1');
    if (function_exists('apache_setenv')) {
        apache_setenv('no-gzip', '1');
    }
    // Le tampon ouvert par bootstrap.php ne contient rien d'utile ici : il est vidé, pas envoyé.
    while (ob_get_level() > 0) {
        ob_end_clean();
    }

    if (!headers_sent()) {
        send_status(200);
        header('Content-Type: text/event-stream; charset=utf-8');
        header('Cache-Control: no-cache, no-transform');
        header('X-Accel-Buffering: no');
        header_remove('Content-Length');
    }

    $state['opened'] = true;
    $state['start'] = microtime(true);
    $state['last'] = $state['start'];

    // Une exception non attrapée ne doit pas écrire la page 500 en HTML au milieu du flux.
    set_exception_handler(static function (Throwable $error): void {
        error_log('[tekkos] flux SSE : ' . describe_exception($error));
        sse_error(exception_code($error));
    });

    // Premier octet tout de suite : le client reçoit les en-têtes sans attendre la recherche.
    sse_write(sse_comment_format('ouverture'));
}

/** Écrit sur la connexion et pousse immédiatement vers le client. */
function sse_write(string $chunk): void
{
    $state = &sse_state();
    echo $chunk;
    flush();
    $state['last'] = microtime(true);
}

/** Envoie un événement (ouvre le flux au besoin). */
function sse_event(string $name, array $data): void
{
    sse_open();
    sse_write(sse_format($name, $data));
}

/** Envoie un commentaire (« ping » pour garder la connexion ouverte à travers les proxys). */
function sse_comment(string $text): void
{
    sse_open();
    sse_write(sse_comment_format($text));
}

/** Envoie « : ping » si rien n'est parti depuis 15 s. À appeler entre deux étapes du travail. */
function sse_ping_if_due(?float $now = null): void
{
    $state = &sse_state();
    if (!$state['opened']) {
        return;
    }
    if (($now ?? microtime(true)) - $state['last'] >= SSE_PING_SECONDS) {
        sse_comment('ping');
    }
}

/** Secondes écoulées depuis l'ouverture du flux. */
function sse_elapsed(?float $now = null): float
{
    $state = &sse_state();

    return $state['opened'] ? ($now ?? microtime(true)) - $state['start'] : 0.0;
}

/** Vrai quand le flux a dépassé 90 s : le travail en cours doit s'arrêter et finir par une erreur delai_depasse. */
function sse_expired(?float $now = null): bool
{
    return sse_elapsed($now) >= SSE_MAX_SECONDS;
}

/** Données de l'événement error : code court et message humain (CONTRACTS §5 et §7). */
function sse_error_payload(string $code): array
{
    $code = $code !== '' ? $code : 'erreur_interne';

    return ['code' => $code, 'message' => human_error($code)];
}

/** Envoie l'événement error. */
function sse_error(string $code): void
{
    sse_event('error', sse_error_payload($code));
}
