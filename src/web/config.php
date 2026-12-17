<?php

declare(strict_types=1);

/**
 * Lecture de la configuration de l'application (variables APP_* du fichier .env).
 *
 * env() d'Anna lit .env avec parse_ini_file en mode normal : « true » devient "1",
 * « false » devient "" et une clé absente vaut null. On traite donc "" comme absent
 * (opérateur ?: et non ??), et les booléens avec FILTER_VALIDATE_BOOL.
 */

require_once __DIR__ . '/../db.php';

/** Valeur texte d'une variable, ou $default si elle est absente ou vide. */
function config_string(string $key, string $default = ''): string
{
    $value = env($key);

    return is_scalar($value) && (string) $value !== '' ? (string) $value : $default;
}

/** Valeur booléenne d'une variable (« 1 », « true », « on », « yes ») ; absente ou vide : $default. */
function config_bool(string $key, bool $default = false): bool
{
    $value = config_string($key);
    if ($value === '') {
        return $default;
    }

    return filter_var($value, FILTER_VALIDATE_BOOL, FILTER_NULL_ON_FAILURE) ?? $default;
}

/** Valeur entière d'une variable, ou $default si elle est absente ou invalide. */
function config_int(string $key, int $default): int
{
    $value = filter_var(config_string($key), FILTER_VALIDATE_INT);

    return $value === false ? $default : $value;
}

/** Environnement : « local » ou « production ». Par prudence, tout autre valeur compte comme production. */
function app_env(): string
{
    return config_string('APP_ENV', 'production') === 'local' ? 'local' : 'production';
}

function app_is_local(): bool
{
    return app_env() === 'local';
}

function app_is_production(): bool
{
    return app_env() === 'production';
}

/** Mode débogage : seulement en local, même si APP_DEBUG vaut true en production par erreur. */
function app_debug(): bool
{
    return app_is_local() && config_bool('APP_DEBUG');
}

/** Origine du serveur Vite (local seulement), ou chaîne vide. */
function vite_dev_server(): string
{
    return app_is_local() ? rtrim(config_string('VITE_DEV_SERVER'), '/') : '';
}
