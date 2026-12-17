<?php
/**
 * Tableau de bord (version minimale du palier 0).
 *
 * @var array $viewer
 * @var int $documentCount nombre de documents de l'utilisateur (list_documents de B)
 */
?>
<section class="grid gap-8">
    <header class="grid gap-2">
        <h1 class="text-4xl sm:text-5xl">Bonjour, <?= e(user_display_name($viewer)) ?></h1>
        <p class="text-dim">Que voulez-vous faire aujourd'hui ?</p>
    </header>

    <ul class="grid gap-4 sm:grid-cols-2">
        <li class="card flex flex-col">
            <header>
                <h2 class="text-2xl">Documents</h2>
                <p data-document-count>
                    <?php if ($documentCount === 0) : ?>
                        Aucun document déposé pour l'instant.
                    <?php else : ?>
                        <span class="tabular text-ink"><?= e(format_number($documentCount)) ?></span> <?= $documentCount > 1 ? 'documents déposés' : 'document déposé' ?>.
                    <?php endif; ?>
                </p>
                <p>Déposez vos fichiers TXT, PDF ou DOCX et gérez-les.</p>
            </header>
            <footer class="mt-auto flex flex-wrap gap-2">
                <a href="/documents.php#file" class="btn">Déposer un document</a>
                <a href="/documents.php" class="btn" data-variant="secondary">Voir mes documents</a>
            </footer>
        </li>
        <li class="card flex flex-col">
            <header>
                <h2 class="text-2xl">Assistant</h2>
                <p>Posez une question : la réponse cite ses sources dans vos documents.</p>
            </header>
            <footer class="mt-auto">
                <a href="/chat.php" class="btn">Poser une question</a>
            </footer>
        </li>
    </ul>
</section>
