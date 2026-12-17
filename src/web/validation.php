<?php

declare(strict_types=1);

/**
 * Validation côté serveur des champs de formulaire (règles de .claude/rules/php-web.md).
 */

const EMAIL_MAX = 255;
const NAME_MAX = 100;
const PASSWORD_MIN = 12;
const PASSWORD_MAX = 128;

/** Valeur texte d'un champ POST (un tableau envoyé à la place d'un texte donne une chaîne vide). */
function post_string(string $key): string
{
    $value = $_POST[$key] ?? '';

    return is_string($value) ? $value : '';
}

/** Adresse e-mail nettoyée (espaces retirés, minuscules), ou null si elle est invalide. */
function normalize_email(string $raw): ?string
{
    $email = mb_strtolower(trim($raw), 'UTF-8');
    if ($email === '' || mb_strlen($email, 'UTF-8') > EMAIL_MAX) {
        return null;
    }

    return filter_var($email, FILTER_VALIDATE_EMAIL) === false ? null : $email;
}

/** Message d'erreur pour un nouveau mot de passe, ou null s'il est acceptable. */
function password_problem(string $password): ?string
{
    $length = mb_strlen($password, 'UTF-8');
    if ($length < PASSWORD_MIN) {
        return 'Le mot de passe doit contenir au moins ' . PASSWORD_MIN . ' caractères.';
    }
    if ($length > PASSWORD_MAX) {
        return 'Le mot de passe doit contenir au plus ' . PASSWORD_MAX . ' caractères.';
    }

    return null;
}

/**
 * Champ texte : espaces de début et de fin retirés, longueur contrôlée.
 *
 * @return array{value: string, error: ?string}
 */
function validate_text(string $raw, int $max, bool $required = true): array
{
    $value = trim($raw);
    if (!mb_check_encoding($value, 'UTF-8')) {
        return ['value' => '', 'error' => 'Ce texte contient des caractères invalides.'];
    }
    if ($required && $value === '') {
        return ['value' => $value, 'error' => 'Ce champ est obligatoire.'];
    }
    if (mb_strlen($value, 'UTF-8') > $max) {
        return ['value' => $value, 'error' => 'Ce champ dépasse ' . $max . ' caractères.'];
    }

    return ['value' => $value, 'error' => null];
}

/** Identifiant entier strictement positif, ou null (« 12 » oui ; « 12abc », « -1 », « 0 » non). */
function parse_id(mixed $raw): ?int
{
    if (is_int($raw)) {
        return $raw > 0 ? $raw : null;
    }
    if (!is_string($raw)) {
        return null;
    }
    $id = filter_var($raw, FILTER_VALIDATE_INT, ['options' => ['min_range' => 1]]);

    return $id === false ? null : $id;
}
