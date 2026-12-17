<?php

declare(strict_types=1);

/**
 * Protection CSRF : un jeton aléatoire par session, stable pendant toute la session.
 *
 * Le jeton n'est pas renouvelé à la connexion : session_regenerate_id(true) change l'identifiant
 * de session mais garde ses données, et le front lit le jeton dans #page[data-csrf] ou dans la meta
 * du <head>, qui n'est pas remplacée par les navigations htmx. Il change seulement quand la session
 * est vidée (déconnexion, expiration).
 *
 * Le jeton arrive par le champ caché _csrf (formulaires) ou par l'en-tête X-CSRF-Token (htmx, fetch).
 */

/** Jeton CSRF de la session (créé au premier appel). */
function csrf_token(): string
{
    $token = $_SESSION['csrf'] ?? null;
    if (!is_string($token) || strlen($token) !== 64) {
        $token = bin2hex(random_bytes(32));
        $_SESSION['csrf'] = $token;
    }

    return $token;
}

/** Champ caché à placer dans chaque formulaire POST. */
function csrf_field(): string
{
    return '<input type="hidden" name="_csrf" value="' . htmlspecialchars(csrf_token(), ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8') . '">';
}

/** Compare un jeton reçu au jeton de la session, en temps constant. */
function csrf_valid(mixed $candidate): bool
{
    $expected = $_SESSION['csrf'] ?? null;

    return is_string($expected) && $expected !== '' && is_string($candidate) && hash_equals($expected, $candidate);
}

/** Jeton envoyé par le navigateur : champ _csrf, sinon en-tête X-CSRF-Token. */
function csrf_from_request(): ?string
{
    $field = $_POST['_csrf'] ?? null;
    if (is_string($field) && $field !== '') {
        return $field;
    }
    $header = $_SERVER['HTTP_X_CSRF_TOKEN'] ?? null;

    return is_string($header) && $header !== '' ? $header : null;
}

/** Arrête la requête avec la page 419 si le jeton est absent ou faux. */
function csrf_check(): void
{
    if (!csrf_valid(csrf_from_request())) {
        abort(419);
    }
}
