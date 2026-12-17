<?php
/**
 * En-tête : nom du site, navigation, menu mobile.
 *
 * Sans JS, la liste #nav-menu reste visible à toutes les largeurs (navigation utilisable).
 * Avec JS (classe .js sur <html>, posée par main.js), le bouton [data-nav-toggle] apparaît sous 768 px
 * et front/src/ui/nav.js bascule l'attribut hidden de #nav-menu.
 *
 * @var array|null $viewer
 * @var string $page
 */

$links = $viewer === null
    ? [
        ['page' => 'home', 'href' => '/', 'label' => 'Accueil'],
        ['page' => 'login', 'href' => '/login.php', 'label' => 'Connexion'],
        ['page' => 'register', 'href' => '/register.php', 'label' => 'Créer un compte'],
    ]
    : [
        ['page' => 'dashboard', 'href' => '/dashboard.php', 'label' => 'Tableau de bord'],
        ['page' => 'documents', 'href' => '/documents.php', 'label' => 'Documents'],
        ['page' => 'chat', 'href' => '/chat.php', 'label' => 'Assistant'],
        ['page' => 'map', 'href' => '/galaxy.php', 'label' => 'Carte'],
        ['page' => 'credits', 'href' => '/credits.php', 'label' => 'Crédits'],
        ['page' => 'profile', 'href' => '/profile.php', 'label' => 'Profil'],
    ];
if (is_admin($viewer)) {
    $links[] = ['page' => 'admin', 'href' => '/admin/', 'label' => 'Administration'];
}
$linkClass = 'flex min-h-11 items-center rounded-md px-3 text-sm text-dim transition-colors hover:bg-surface-2 hover:text-ink aria-[current=page]:bg-surface-2 aria-[current=page]:text-ink';
?>
<header class="border-b border-line bg-surface/80">
    <div class="mx-auto flex w-full max-w-5xl flex-wrap items-center justify-between gap-x-4 gap-y-2 px-4 py-3 sm:px-6">
        <a href="<?= $viewer === null ? '/' : '/dashboard.php' ?>" class="flex min-h-11 items-center font-display text-2xl text-ink">Tekkos</a>

        <div class="flex items-center gap-2 md:order-last">
            <!-- Bouton « Son » : masqué sans JS (inutile), affiché et branché par front/src/ui/sound-toggle.js. Son coupé par défaut. -->
            <button type="button" class="btn group min-h-11 min-w-11 gap-2 text-dim aria-pressed:text-ink" data-variant="ghost" data-sound-toggle aria-pressed="false" hidden>
                <svg class="size-5 group-aria-pressed:hidden" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">
                    <path d="M11 5 6 9H2v6h4l5 4V5z"/><path d="m22 9-6 6"/><path d="m16 9 6 6"/>
                </svg>
                <svg class="hidden size-5 group-aria-pressed:block" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">
                    <path d="M11 5 6 9H2v6h4l5 4V5z"/><path d="M15.5 8.5a5 5 0 0 1 0 7"/><path d="M19 5a10 10 0 0 1 0 14"/>
                </svg>
                <span>Son</span>
            </button>

            <button type="button" class="btn hidden min-w-11 max-md:[.js_&]:inline-flex" data-variant="ghost" data-nav-toggle aria-expanded="false" aria-controls="nav-menu">
                Menu
            </button>
        </div>

        <nav aria-label="Navigation principale" class="w-full md:w-auto">
            <ul id="nav-menu" class="flex flex-col gap-1 md:flex-row md:items-center">
                <?php foreach ($links as $link) : ?>
                    <li>
                        <a href="<?= e($link['href']) ?>" class="<?= e($linkClass) ?>"<?= $link['page'] === $page ? ' aria-current="page"' : '' ?>><?= e($link['label']) ?></a>
                    </li>
                <?php endforeach; ?>
                <?php if ($viewer !== null) : ?>
                    <li>
                        <form method="post" action="/logout.php" class="m-0">
                            <?= csrf_field() ?>
                            <button type="submit" class="btn min-h-11 w-full md:w-auto" data-variant="outline">Déconnexion</button>
                        </form>
                    </li>
                <?php endif; ?>
            </ul>
        </nav>
    </div>
</header>
