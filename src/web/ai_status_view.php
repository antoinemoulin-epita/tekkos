<?php

declare(strict_types=1);

/**
 * Aides de la page d'administration « Statut IA » (M9, palier 4) : statut des fournisseurs et panne simulée.
 *
 * Fonctions de C (CONTRACTS C-05) : ai_status(), chaos_set() et, proposée, chaos_status(). Aucune logique de C ici :
 * on lit et on met en forme ce qu'elles renvoient. Sans elles, la page affiche « bientôt disponible ».
 * Préfixe statusview_ pour ne jamais entrer en collision avec une fonction de C.
 */

require_once __DIR__ . '/documents_view.php';

/** Durée de la panne simulée avant qu'elle se coupe seule (C-05), pour le texte de la page. */
const STATUS_CHAOS_MINUTES = 10;

/** Charge les fichiers de C qui peuvent déclarer ai_status() et chaos_set(), s'ils existent (motifs fixes). */
function statusview_load_c(): void
{
    if (!function_exists('ai_status') || !function_exists('chaos_set')) {
        doc_require_optional('ai/*.php', 'status*.php', 'chaos*.php');
    }
}

/** Vrai si le client demande du JSON (en-tête Accept), par exemple le fetch du front. */
function statusview_wants_json(): bool
{
    $accept = $_SERVER['HTTP_ACCEPT'] ?? '';

    return is_string($accept) && str_contains(strtolower($accept), 'application/json');
}

/** État demandé par le formulaire : « on » donne true, « off » false, toute autre valeur null (refusée). */
function statusview_target(mixed $raw): ?bool
{
    return match ($raw) {
        'on' => true,
        'off' => false,
        default => null,
    };
}

/**
 * Une ligne de ai_status() ramenée à un format sûr : provider, model, ok, latency_ms (entier positif ou null).
 *
 * @return array{provider: string, model: string, ok: bool, latency_ms: ?int}
 */
function statusview_provider_row(mixed $row): array
{
    $row = is_array($row) ? $row : [];
    $latency = $row['latency_ms'] ?? null;
    $latency = is_int($latency) || is_float($latency) || (is_string($latency) && is_numeric($latency))
        ? max(0, (int) round((float) $latency))
        : null;

    return [
        'provider' => (string) ($row['provider'] ?? ''),
        'model' => (string) ($row['model'] ?? ''),
        'ok' => ($row['ok'] ?? false) === true,
        'latency_ms' => $latency,
    ];
}

/**
 * Statut des fournisseurs : null si ai_status() n'existe pas encore ; error vrai si elle a échoué
 * (le détail part dans error_log, jamais à l'écran).
 *
 * @return array{rows: list<array>, error: bool}|null
 */
function statusview_providers(): ?array
{
    if (!function_exists('ai_status')) {
        return null;
    }
    try {
        $rows = ai_status();
    } catch (Throwable $error) {
        error_log('Statut IA : échec de ai_status() : ' . $error->getMessage());

        return ['rows' => [], 'error' => true];
    }

    return ['rows' => array_values(array_map('statusview_provider_row', is_array($rows) ? $rows : [])), 'error' => false];
}

/**
 * État de la panne simulée, ramené à un format sûr.
 * on : bool, ou null si inconnu (chaos_status() de C, proposée en complément de C-05, n'existe pas encore) ;
 * until : fin prévue en ISO 8601, ou null ; available : chaos_set() existe (l'interrupteur est utilisable).
 *
 * @return array{on: ?bool, until: ?string, available: bool}
 */
function statusview_chaos(): array
{
    $state = ['on' => null, 'until' => null, 'available' => function_exists('chaos_set')];
    if (!function_exists('chaos_status')) {
        return $state;
    }
    try {
        $raw = chaos_status();
    } catch (Throwable $error) {
        error_log('Statut IA : échec de chaos_status() : ' . $error->getMessage());

        return $state;
    }

    return statusview_chaos_from($raw, $state['available']);
}

/**
 * Normalise le retour de chaos_status() : ['on' => bool, 'until' => ?string date].
 *
 * @return array{on: ?bool, until: ?string, available: bool}
 */
function statusview_chaos_from(mixed $raw, bool $available): array
{
    $raw = is_array($raw) ? $raw : [];
    $on = is_bool($raw['on'] ?? null) ? $raw['on'] : null;
    $until = null;
    if ($on === true && is_string($raw['until'] ?? null) && $raw['until'] !== '') {
        $iso = format_iso($raw['until']);
        $until = $iso !== '' ? $iso : null;
    }

    return ['on' => $on, 'until' => $until, 'available' => $available];
}

/** Réponse JSON de la page (front) : {providers, chaos: {on, until, available}} ; providers null si ai_status() manque. */
function statusview_payload(): array
{
    $providers = statusview_providers();

    return [
        'providers' => $providers === null ? null : $providers['rows'],
        'providers_error' => $providers !== null && $providers['error'],
        'chaos' => statusview_chaos(),
    ];
}

/** Latence lisible : « 120 ms », ou « inconnue ». */
function statusview_latency_label(?int $latency): string
{
    return $latency === null ? 'inconnue' : format_number($latency) . ' ms';
}
