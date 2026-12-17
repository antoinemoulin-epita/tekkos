<?php
/**
 * Accueil de l'administration : chiffres clés et accès aux sous-pages.
 *
 * @var bool $statsAvailable admin_stats() de C a répondu
 * @var array{users: int, active: int, verified: int, admins: int} $users
 * @var int $documents
 * @var int|null $chunks
 * @var int|null $aiRequests
 * @var float|null $costTotal
 * @var list<array{day: string, day_iso: string, ai_requests: string, cost: string}> $perDay
 */

$soon = '<span class="font-sans text-base text-dim">Bientôt disponible</span>';
$tiles = [
    ['label' => 'Comptes', 'value' => format_number($users['users']), 'key' => 'users'],
    ['label' => 'Comptes actifs', 'value' => format_number($users['active']), 'key' => 'active'],
    ['label' => 'Comptes validés', 'value' => format_number($users['verified']), 'key' => 'verified'],
    ['label' => 'Administrateurs', 'value' => format_number($users['admins']), 'key' => 'admins'],
    ['label' => 'Documents', 'value' => format_number($documents), 'key' => 'documents'],
    ['label' => 'Passages', 'value' => $chunks !== null ? format_number($chunks) : null, 'key' => 'chunks'],
    ['label' => 'Requêtes IA', 'value' => $aiRequests !== null ? format_number($aiRequests) : null, 'key' => 'ai-requests'],
    ['label' => 'Coût IA total', 'value' => $costTotal !== null ? format_number($costTotal, 4) . "\u{00A0}€" : null, 'key' => 'cost'],
];
$sections = [
    ['href' => '/admin/users.php', 'title' => 'Utilisateurs', 'text' => 'Rechercher, désactiver, réactiver ou supprimer un compte.'],
    ['href' => '/admin/documents.php', 'title' => 'Documents', 'text' => 'Voir et supprimer les documents de tous les utilisateurs.'],
    ['href' => '/admin/costs.php', 'title' => 'Coûts IA', 'text' => 'Coûts par utilisateur, par modèle et par période.'],
    ['href' => '/admin/logs.php', 'title' => 'Journaux', 'text' => 'Actions enregistrées, filtrables par utilisateur, action et période.'],
];
?>
<section class="grid gap-8">
    <header class="grid gap-2">
        <h1 class="text-4xl sm:text-5xl">Administration</h1>
        <p class="text-dim">Espace réservé aux administrateurs.</p>
    </header>
    <?= partial('admin-nav', ['current' => 'index']) ?>

    <section class="grid gap-4" aria-labelledby="stats-title">
        <h2 id="stats-title" class="text-3xl">Statistiques</h2>
        <dl class="grid grid-cols-1 gap-3 min-[400px]:grid-cols-2 lg:grid-cols-4">
            <?php foreach ($tiles as $tile) : ?>
                <div class="rounded-lg border border-line bg-surface p-4" data-stat="<?= e($tile['key']) ?>">
                    <dt class="text-sm text-dim"><?= e($tile['label']) ?></dt>
                    <dd class="tabular mt-1 text-3xl text-ink"><?= $tile['value'] !== null ? e($tile['value']) : $soon ?></dd>
                </div>
            <?php endforeach; ?>
        </dl>
        <?php if (!$statsAvailable) : ?>
            <p class="text-sm text-dim" data-soon>Les statistiques des passages, des requêtes IA et des coûts sont bientôt disponibles.</p>
        <?php endif; ?>
    </section>

    <?php if ($perDay !== []) : ?>
        <section class="grid gap-4" aria-labelledby="days-title">
            <h2 id="days-title" class="text-2xl">Par jour</h2>
            <ul class="grid gap-2">
                <?php foreach ($perDay as $day) : ?>
                    <li class="flex flex-wrap justify-between gap-2 rounded-md border border-line px-4 py-2">
                        <time datetime="<?= e($day['day_iso']) ?>"><?= e($day['day']) ?></time>
                        <span class="tabular text-dim"><?= e($day['ai_requests']) ?> requêtes · <?= e($day['cost']) ?> €</span>
                    </li>
                <?php endforeach; ?>
            </ul>
        </section>
    <?php endif; ?>

    <ul class="grid gap-4 sm:grid-cols-2">
        <?php foreach ($sections as $section) : ?>
            <li class="card">
                <header>
                    <h2 class="text-2xl"><?= e($section['title']) ?></h2>
                    <p><?= e($section['text']) ?></p>
                </header>
                <footer>
                    <a href="<?= e($section['href']) ?>" class="btn min-h-11" data-variant="outline">Ouvrir<span class="sr-only"> : <?= e($section['title']) ?></span></a>
                </footer>
            </li>
        <?php endforeach; ?>
    </ul>
</section>
