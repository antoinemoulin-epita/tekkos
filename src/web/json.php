<?php

declare(strict_types=1);

/**
 * Réponses JSON des points d'entrée appelés par le JavaScript (galaxie, dépôt XHR, sources).
 * Un point d'entrée JSON ne redirige jamais vers la page de connexion : il répond 401 avec un code court.
 */

/** Envoie $data en JSON avec le code HTTP donné, sans cache partagé, puis termine. */
function json_response(mixed $data, int $status = 200): never
{
    send_status($status);
    header('Content-Type: application/json; charset=utf-8');
    header('Cache-Control: private, no-store');
    echo json_encode($data, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_THROW_ON_ERROR);
    exit;
}

/** Erreur JSON au format {error, message}, message humain (CONTRACTS §7). */
function json_error(string $code, int $status): never
{
    json_response(['error' => $code, 'message' => human_error($code)], $status);
}

/** Utilisateur connecté, ou réponse 401 en JSON (pas de redirection : l'appelant est du JavaScript). */
function require_login_json(): array
{
    $user = current_user();
    if ($user === null) {
        json_response(['error' => 'non_connecte', 'message' => 'Votre session a expiré. Reconnectez-vous.'], 401);
    }

    return $user;
}
