<?php

declare(strict_types=1);

/**
 * Journal des actions des pages web (CONTRACTS C-03).
 *
 * La fonction log_action() appartient à Isa (C). Tant qu'elle n'existe pas, audit() ne fait rien :
 * une page ne doit jamais planter parce que le journal manque ou échoue.
 * Toutes les pages de A journalisent par audit(), jamais directement.
 */

/**
 * Charge le fichier de journal de C s'il existe (src/log*.php).
 * Le motif est fixe et choisi par le code, jamais par le navigateur.
 */
function audit_load(): void
{
    static $loaded = false;
    if ($loaded || function_exists('log_action')) {
        return;
    }
    $loaded = true;
    $files = glob(__DIR__ . '/../log*.php') ?: [];
    sort($files);
    foreach ($files as $file) {
        require_once $file;
    }
}

/**
 * Journalise une action (« login », « login_failed », « logout »…).
 * Ignoré en ligne de commande : la table logs exige une adresse IP (colonne ip NOT NULL).
 */
function audit(?int $userId, string $action, array $context = []): void
{
    if (PHP_SAPI === 'cli') {
        return;
    }
    audit_load();
    if (!function_exists('log_action')) {
        return;
    }
    try {
        log_action($userId, $action, $context);
    } catch (Throwable $error) {
        error_log('Journal : échec de log_action(' . $action . ') : ' . $error->getMessage());
    }
}
