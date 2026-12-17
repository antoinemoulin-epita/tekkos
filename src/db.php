<?php
function env($key) {
    static $env;
    $env ??= parse_ini_file(__DIR__ . '/../.env');
    return $env[$key] ?? null;
}

function db() {
    static $pdo;
    $pdo ??= new PDO(
        'mysql:host=' . env('DB_HOST') . ';dbname=' . env('DB_NAME') . ';charset=utf8mb4',
        env('DB_USER'),
        env('DB_PASS'),
        [PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION, PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC]
    );
    return $pdo;
}
