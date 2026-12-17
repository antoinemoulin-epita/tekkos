<?php

declare(strict_types=1);

/**
 * Formats français pour l'affichage : nombres, distances, tailles, dates.
 *
 * Écrit sans l'extension intl (pas toujours installée sur Debian) : séparateur de milliers
 * espace fine insécable (U+202F), virgule décimale, mois abrégés comme Intl (« 17 déc. 2026 »).
 */

const FR_THOUSANDS = "\u{202F}";
const FR_MONTHS_SHORT = ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.'];

/** Nombre au format français : 1234.5 avec 1 décimale donne « 1 234,5 ». */
function format_number(int|float $value, int $decimals = 0): string
{
    return number_format($value, $decimals, ',', FR_THOUSANDS);
}

/** Distance cosinus avec 2 décimales : 0.4321 donne « 0,43 ». */
function format_distance(float $distance): string
{
    return format_number($distance, 2);
}

/** Taille en octets lisible : « 512 o », « 3,4 Ko », « 10 Mo ». Base 1 024. */
function format_bytes(int $bytes): string
{
    $units = ['o', 'Ko', 'Mo', 'Go'];
    $value = (float) max(0, $bytes);
    $unit = 0;
    while ($value >= 1024 && $unit < count($units) - 1) {
        $value /= 1024;
        $unit++;
    }
    $decimals = ($unit === 0 || $value >= 10 || floor($value) === $value) ? 0 : 1;

    return format_number(round($value, $decimals), $decimals) . ' ' . $units[$unit];
}

/** Convertit une date de la base (« 2026-12-17 14:05:00 ») en objet, ou null si elle est invalide. */
function to_datetime(DateTimeInterface|string|null $value): ?DateTimeImmutable
{
    if ($value instanceof DateTimeInterface) {
        return DateTimeImmutable::createFromInterface($value);
    }
    if ($value === null || trim($value) === '') {
        return null;
    }
    try {
        return new DateTimeImmutable($value);
    } catch (Exception) {
        return null;
    }
}

/** Date courte : « 17 déc. 2026 » ; avec l'heure : « 17 déc. 2026 à 14:05 ». Date invalide : « ». */
function format_date(DateTimeInterface|string|null $value, bool $withTime = false): string
{
    $date = to_datetime($value);
    if ($date === null) {
        return '';
    }
    $text = $date->format('j') . ' ' . FR_MONTHS_SHORT[(int) $date->format('n') - 1] . ' ' . $date->format('Y');

    return $withTime ? $text . ' à ' . $date->format('H:i') : $text;
}

/** Date pour l'attribut datetime d'une balise <time> (ISO 8601). */
function format_iso(DateTimeInterface|string|null $value): string
{
    $date = to_datetime($value);

    return $date === null ? '' : $date->format(DATE_ATOM);
}

/** Durée d'attente en mots : 45 donne « 45 secondes », 120 donne « 2 minutes ». */
function format_wait(int $seconds): string
{
    $seconds = max(1, $seconds);
    if ($seconds < 60) {
        return $seconds . ($seconds > 1 ? ' secondes' : ' seconde');
    }
    $minutes = (int) ceil($seconds / 60);

    return $minutes . ($minutes > 1 ? ' minutes' : ' minute');
}
