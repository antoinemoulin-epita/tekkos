<?php
/**
 * Sous-menu de l'administration. Les liens passent à la ligne (jamais de défilement horizontal à 360 px).
 *
 * @var string $current clé de la page courante : index, users, documents, costs, logs, status
 */

$adminLinks = [
    'index' => ['href' => '/admin/', 'label' => "Vue d'ensemble"],
    'users' => ['href' => '/admin/users.php', 'label' => 'Utilisateurs'],
    'documents' => ['href' => '/admin/documents.php', 'label' => 'Documents'],
    'costs' => ['href' => '/admin/costs.php', 'label' => 'Coûts IA'],
    'logs' => ['href' => '/admin/logs.php', 'label' => 'Journaux'],
    'status' => ['href' => '/admin/status.php', 'label' => 'Statut IA'],
];
?>
<nav aria-label="Administration" class="border-b border-line pb-3">
    <ul class="flex flex-wrap gap-2">
        <?php foreach ($adminLinks as $key => $link) : ?>
            <li>
                <a href="<?= e($link['href']) ?>"
                    class="flex min-h-11 items-center rounded-md px-3 text-sm text-dim hover:bg-surface-2 hover:text-ink aria-[current=page]:bg-surface-2 aria-[current=page]:text-ink"<?= $key === $current ? ' aria-current="page"' : '' ?>><?= e($link['label']) ?></a>
            </li>
        <?php endforeach; ?>
    </ul>
</nav>
