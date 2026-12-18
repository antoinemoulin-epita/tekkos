<?php

declare(strict_types=1);

/**
 * Vues : échappement, rendu des gabarits de templates/, messages flash, redirections.
 */

const TEMPLATES_DIR = __DIR__ . '/../../templates';

/**
 * Échappe une valeur pour l'afficher dans du HTML (texte ou attribut).
 * null donne une chaîne vide ; un booléen donne « 1 » ou une chaîne vide, comme en PHP.
 */
function e(string|int|float|bool|null|Stringable $value): string
{
    return htmlspecialchars((string) $value, ENT_QUOTES | ENT_SUBSTITUTE | ENT_HTML5, 'UTF-8');
}

/**
 * Données vers le JS : balise <script type="application/json">, que la CSP n'exécute pas.
 * Les drapeaux JSON_HEX_* empêchent une donnée de fermer la balise (« </script> ») ou de casser l'attribut.
 * Le JS la lit avec JSON.parse(document.getElementById(id).textContent).
 */
function json_script(string $id, mixed $data): string
{
    $json = json_encode(
        $data,
        JSON_HEX_TAG | JSON_HEX_AMP | JSON_HEX_APOS | JSON_HEX_QUOT | JSON_UNESCAPED_UNICODE | JSON_THROW_ON_ERROR
    );

    return '<script type="application/json" id="' . e($id) . '">' . $json . '</script>';
}

/**
 * Chemin absolu d'un gabarit à partir de son nom (« pages/login », « partials/nav »).
 * Le nom ne vient jamais du navigateur ; on le vérifie quand même (lettres, chiffres, tirets, barres),
 * ce qui exclut « .. » et tout chemin absolu.
 */
function template_file(string $name): string
{
    if (preg_match('#^[a-z0-9_-]+(/[a-z0-9_-]+)*$#', $name) !== 1) {
        throw new InvalidArgumentException('Nom de gabarit invalide : ' . $name);
    }
    $file = TEMPLATES_DIR . '/' . $name . '.php';
    if (!is_file($file)) {
        throw new RuntimeException('Gabarit introuvable : ' . $name);
    }

    return $file;
}

/**
 * Rend un gabarit et renvoie le HTML produit.
 * Les clés de $data deviennent des variables du gabarit (noms choisis par le code, jamais par le navigateur).
 */
function render_to_string(string $template, array $data = []): string
{
    $file = template_file($template);

    return (static function (string $__file, array $__data): string {
        extract($__data, EXTR_SKIP);
        ob_start();
        try {
            require $__file;
        } catch (Throwable $error) {
            ob_end_clean();
            throw $error;
        }

        return (string) ob_get_clean();
    })($file, $data);
}

/** Rend un gabarit partiel de templates/partials/. */
function partial(string $name, array $data = []): string
{
    return render_to_string('partials/' . $name, $data);
}

/**
 * Affiche une page complète : le gabarit dans le layout.
 *
 * Variables reconnues par le layout : title (titre de l'onglet), page (valeur de data-page sur #page),
 * noHistory (true sur les pages sensibles : hx-history="false", la page n'est pas gardée dans l'historique htmx),
 * stage (mise en page « scène », data-stage sur #page : 'side' par défaut, 'center' pour le fx-lab et la carte,
 * 'none' pour l'accueil des visiteurs et les pages d'erreur ; voir templates/layout.php).
 * Le code HTTP se fixe avant l'appel avec http_response_code().
 */
function render(string $template, array $data = [], string $layout = 'layout'): void
{
    $data += [
        'title' => 'Tekkos',
        'page' => 'page',
        'noHistory' => false,
        'stage' => 'side',
        'viewer' => function_exists('current_user_safe') ? current_user_safe() : null,
    ];
    $content = render_to_string($template, $data);
    if ($layout === '') {
        echo $content;

        return;
    }
    echo render_to_string($layout, ['content' => $content] + $data);
}

/** Ajoute un message à afficher sur la prochaine page (type : success, error, info). */
function flash(string $type, string $message): void
{
    $type = in_array($type, ['success', 'error', 'info'], true) ? $type : 'info';
    $_SESSION['flash'][] = ['type' => $type, 'message' => $message];
}

/** Récupère et efface les messages flash en attente. */
function flash_take(): array
{
    $messages = $_SESSION['flash'] ?? [];
    unset($_SESSION['flash']);

    return is_array($messages) ? $messages : [];
}

/**
 * Vrai si $target est un chemin local sûr pour une redirection (« /dashboard.php?x=1 »).
 * Refuse les URL absolues, « //autre-site », les barres obliques inverses et les caractères de contrôle.
 */
function is_safe_local_path(string $target): bool
{
    return $target !== ''
        && strlen($target) <= 2000
        && $target[0] === '/'
        && !str_starts_with($target, '//')
        && !str_contains($target, '\\')
        && preg_match('/[\x00-\x1F\x7F]/', $target) !== 1;
}

/** Redirige vers un chemin local (code 303 : le navigateur refait un GET, motif POST, redirection, GET). */
function redirect(string $path, int $status = 303): never
{
    if (!is_safe_local_path($path)) {
        $path = '/';
    }
    header('Location: ' . $path, true, $status);
    exit;
}
