<?php
/**
 * Layout de toutes les pages.
 *
 * Structure imposée par la navigation htmx (THE_PLAN §4.5) :
 * - le canvas #world est hors de #app : htmx ne le remplace jamais, ni lors d'une navigation,
 *   ni lors d'un retour arrière (hx-history-elt sur #app, pas sur body) ;
 * - #page est remplacé à chaque navigation (hx-select="#page") : en-tête, messages et contenu
 *   sont donc dedans, pour que l'état connecté et le lien actif suivent la page.
 *
 * Variables : $title, $page (data-page), $content (HTML déjà échappé du gabarit de page),
 * $viewer (utilisateur connecté ou null, aussi exposé au JS par data-auth), $noHistory (page sensible, hors de l'historique htmx),
 * $stage (mise en page « scène », attribut data-stage de #page : side, center ou none ; voir app.css, « Mise en page scène ») :
 * - side : à partir de 1100 px, messages et contenu dans une colonne à gauche, alignée sur l'en-tête ; l'élément vide
 *   [data-stage-area] couvre la zone libre de droite, où la caméra centre la scène ;
 * - center : contenu discret, scène au centre (fx-lab, carte) ;
 * - none : la page a sa propre mise en page (accueil des visiteurs, pages d'erreur).
 *
 * @var string $title
 * @var string $page
 * @var string $content
 * @var array|null $viewer
 * @var bool $noHistory
 * @var string $stage
 */

$htmxConfig = [
    'allowEval' => false,
    'includeIndicatorStyles' => false,
    'selfRequestsOnly' => true,
    // Aucun instantané de page dans sessionStorage : sinon htmx y garde le HTML des pages visitées (documents,
    // réponses, profil) et le réaffiche au retour arrière, même après la déconnexion. Avec 0, htmx 2.0.11 vide
    // ce cache et redemande la page au serveur, qui applique la session et les droits.
    'historyCacheSize' => 0,
    // Sans « style » : htmx recopierait l'attribut style des anciens éléments par setAttribute,
    // ce que la CSP stricte (style-src 'self') bloque et signale dans la console.
    'attributesToSettle' => ['class', 'width', 'height'],
    // Les pages d'erreur et les formulaires refusés (4xx, 5xx) doivent aussi s'afficher en navigation boostée.
    // Pas de "error": true sur [45].. : htmx 2.0.11 ferait alors un console.error à chaque mauvais mot de passe
    // ou page 404 (triggerEvent appelle logError dès que detail.error existe), alors que ce sont des pages normales.
    'responseHandling' => [
        ['code' => '204', 'swap' => false],
        ['code' => '[2345]..', 'swap' => true],
    ],
];
$csrf = csrf_token();
$flashes = flash_take();
$fullTitle = $title === 'Tekkos' ? 'Tekkos' : $title . ' · Tekkos';
$stage = in_array($stage, ['side', 'center', 'none'], true) ? $stage : 'side';
// Colonne de lecture à gauche (pages side, 1100 px et plus) : même largeur que dans app.css (--stage-column).
$column = $stage === 'side' ? ' stage:max-w-(--stage-column)' : '';
?>
<!doctype html>
<html lang="fr" class="dark"<?= app_is_local() ? ' data-env="local"' : '' ?>>
<head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <title><?= e($fullTitle) ?></title>
    <meta name="description" content="Tekkos : interrogez vos documents en langage naturel, avec leurs sources.">
    <meta name="color-scheme" content="dark">
    <meta name="htmx-config" content="<?= e(json_encode($htmxConfig, JSON_UNESCAPED_SLASHES | JSON_THROW_ON_ERROR)) ?>">
    <meta name="csrf-token" content="<?= e($csrf) ?>">
    <?= vite_tags('front/src/main.js') ?>
</head>
<body hx-boost="true" hx-target="#page" hx-select="#page" hx-swap="outerHTML" class="min-h-dvh bg-void text-ink antialiased">
    <canvas id="world" aria-hidden="true"></canvas>
    <div id="app" hx-history-elt>
        <div id="page" data-page="<?= e($page) ?>" data-csrf="<?= e($csrf) ?>" data-auth="<?= $viewer !== null ? '1' : '0' ?>" data-stage="<?= e($stage) ?>"<?= $noHistory ? ' hx-history="false"' : '' ?> class="flex min-h-dvh flex-col">
            <a class="skip-link" href="#content">Aller au contenu</a>

            <?= partial('header', ['viewer' => $viewer, 'page' => $page]) ?>

            <div data-flash role="status" aria-live="polite" class="mx-auto w-full max-w-5xl px-4 sm:px-6">
                <?php foreach ($flashes as $flash) : ?>
                    <?php $isError = ($flash['type'] ?? '') === 'error'; ?>
                    <div class="alert mt-4<?= $column ?>"<?= $isError ? ' data-variant="destructive"' : '' ?>>
                        <p><?= e($flash['message'] ?? '') ?></p>
                    </div>
                <?php endforeach; ?>
            </div>

            <main id="content" tabindex="-1" class="mx-auto w-full max-w-5xl flex-1 px-4 py-8 sm:px-6 sm:py-12">
                <div data-stage-column class="w-full<?= $column ?>">
                    <?= $content ?>
                </div>
            </main>

            <?php if ($stage === 'side') : ?>
                <div data-stage-area aria-hidden="true" class="hidden stage:block"></div>
            <?php endif; ?>

            <footer class="border-t border-line">
                <div class="mx-auto flex w-full max-w-5xl flex-col gap-2 px-4 py-6 text-sm text-dim sm:flex-row sm:items-center sm:justify-between sm:px-6">
                    <p>Tekkos, assistant métier pour PME. Les réponses viennent uniquement de vos documents.</p>
                    <div class="flex flex-wrap items-center gap-4">
                        <?php /* Menu « Effets » : affiché et piloté par front/src/ui/quality-toggle.js (inutile sans JS). */ ?>
                        <form data-quality-menu hidden hx-boost="false" class="flex items-center gap-2">
                            <label for="quality-select">Effets</label>
                            <select id="quality-select" name="quality" class="select">
                                <option value="auto">Automatique</option>
                                <option value="ultra">Ultra</option>
                                <option value="haute">Haute</option>
                                <option value="basse">Basse</option>
                                <option value="repli">Sans 3D</option>
                            </select>
                            <span data-quality-current class="sr-only"></span>
                        </form>
                        <p>Projet Web EPITA, 2026.</p>
                    </div>
                </div>
            </footer>
        </div>
    </div>
</body>
</html>
