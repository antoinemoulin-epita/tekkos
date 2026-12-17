<?php

declare(strict_types=1);

/** Assertions minimales du lanceur de tests. Chaque échec lève une exception avec un message lisible. */

final class AssertionFailed extends RuntimeException
{
}

function assert_same(mixed $expected, mixed $actual, string $message = ''): void
{
    if ($expected !== $actual) {
        throw new AssertionFailed(trim($message . ' attendu ' . var_export($expected, true) . ', obtenu ' . var_export($actual, true)));
    }
}

function assert_true(bool $condition, string $message = 'condition fausse'): void
{
    if (!$condition) {
        throw new AssertionFailed($message);
    }
}

function assert_false(bool $condition, string $message = 'condition vraie'): void
{
    assert_true(!$condition, $message);
}

function assert_contains(string $needle, string $haystack, string $message = ''): void
{
    if (!str_contains($haystack, $needle)) {
        throw new AssertionFailed(trim($message . ' « ' . $needle . ' » absent de « ' . $haystack . ' »'));
    }
}

function assert_not_contains(string $needle, string $haystack, string $message = ''): void
{
    if (str_contains($haystack, $needle)) {
        throw new AssertionFailed(trim($message . ' « ' . $needle . ' » présent dans « ' . $haystack . ' »'));
    }
}

function assert_throws(string $class, callable $callback): void
{
    try {
        $callback();
    } catch (Throwable $error) {
        if ($error instanceof $class) {
            return;
        }
        throw new AssertionFailed('exception ' . $error::class . ' au lieu de ' . $class);
    }
    throw new AssertionFailed('aucune exception, ' . $class . ' attendue');
}
