<?php
/**
 * Documents : formulaire de dépôt et liste des documents de l'utilisateur.
 *
 * Le dépôt est un formulaire classique (multipart, CSRF) : il marche sans JS.
 * Le nombre de passages par document n'est pas affiché : list_documents() de B ne le renvoie pas encore.
 *
 * @var list<array{id: int, title: string, description: string, type: ?string, date: string, date_iso: string}> $documents
 * @var string|null $uploadError message humain de l'échec du dépôt
 * @var array<string, string> $fieldErrors erreurs par champ (title, description)
 * @var array{title: string, description: string} $old valeurs saisies
 *
 * Avec JS (front/src/ui/upload.js), le formulaire part par XHR vers /upload.php : barre de progression
 * [data-upload-status], dépôt par glisser-déposer sur la fenêtre ([data-drop-overlay]), puis la liste
 * [data-documents-section] est remplacée par celle de /documents.php, sans rechargement.
 * hx-boost="false" sur le formulaire : sans le module, c'est un POST classique.
 */

$hasUploadError = $uploadError !== null;
$count = count($documents);
?>
<section class="grid grid-cols-1 gap-10">
    <header class="grid gap-2">
        <h1 class="text-4xl sm:text-5xl">Mes documents</h1>
        <p class="text-dim">Déposez vos fichiers TXT, PDF (texte) ou DOCX, 10 Mo au plus. L'assistant répond uniquement à partir d'eux.</p>
    </header>

    <section class="card" aria-labelledby="upload-heading">
        <header>
            <h2 id="upload-heading" class="text-2xl">Déposer un document</h2>
            <p>Le titre est facultatif : sans titre, le nom du fichier est utilisé.</p>
        </header>
        <section>
            <?php if ($hasUploadError) : ?>
                <div class="alert mb-6" data-variant="destructive" role="alert" id="upload-error">
                    <p><?= e($uploadError) ?></p>
                </div>
            <?php endif; ?>

            <form method="post" action="/documents.php" enctype="multipart/form-data" class="grid gap-6" data-upload-form hx-boost="false">
                <?= csrf_field() ?>
                <input type="hidden" name="action" value="upload">
                <input type="hidden" name="MAX_FILE_SIZE" value="<?= e(DOC_MAX_BYTES) ?>">
                <div class="field">
                    <label for="file" class="label">Fichier (TXT, PDF ou DOCX)</label>
                    <input type="file" id="file" name="file" class="input min-h-11" required
                        accept=".txt,.pdf,.docx,text/plain,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
                        aria-describedby="file-help<?= $hasUploadError ? ' upload-error' : '' ?>"<?= $hasUploadError ? ' aria-invalid="true"' : '' ?>>
                    <p id="file-help" class="text-sm text-dim">Les PDF scannés (images sans texte) ne sont pas pris en charge.<span class="hidden [.js_&]:inline"> Vous pouvez aussi glisser le fichier sur la page.</span></p>
                </div>
                <div class="grid gap-6 md:grid-cols-2">
                    <?= partial('doc-fields', ['old' => $old, 'fieldErrors' => $fieldErrors, 'idPrefix' => 'upload-', 'titleRequired' => false]) ?>
                </div>
                <div class="grid gap-2" data-upload-status hidden>
                    <div class="flex items-center justify-between gap-2 text-sm">
                        <label for="upload-progress" data-upload-label>Envoi du fichier</label>
                        <span class="tabular text-dim" data-upload-percent></span>
                    </div>
                    <progress id="upload-progress" class="upload-progress" max="100" data-upload-progress></progress>
                </div>
                <div class="flex flex-col gap-2 sm:flex-row">
                    <button type="submit" class="btn w-full sm:w-auto" data-size="lg">Déposer le document</button>
                    <button type="button" class="btn w-full sm:w-auto" data-size="lg" data-variant="outline" data-upload-cancel hidden>Annuler l'envoi</button>
                </div>
                <p class="sr-only" aria-live="polite" data-upload-live></p>
            </form>
        </section>
    </section>

    <section class="grid grid-cols-1 gap-4" aria-labelledby="list-heading" data-documents-section>
        <h2 id="list-heading" class="text-3xl">
            Documents déposés <span class="font-sans text-base text-dim">(<?= e($count) ?>)</span>
        </h2>

        <?php if ($count === 0) : ?>
            <div class="empty rounded-lg border border-dashed border-line px-6 py-12">
                <header>
                    <h3 class="text-xl font-medium">Aucun document pour l'instant</h3>
                    <p class="text-dim">Déposez un premier fichier ci-dessus, puis posez vos questions à l'assistant.</p>
                </header>
                <footer class="mt-4">
                    <a href="#file" class="btn" data-variant="outline">Choisir un fichier</a>
                </footer>
            </div>
        <?php else : ?>
            <ul class="grid grid-cols-1 gap-3" data-documents>
                <?php foreach ($documents as $doc) : ?>
                    <li class="rounded-lg border border-line bg-surface p-4 sm:p-5" data-document-id="<?= e($doc['id']) ?>">
                        <article class="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
                            <div class="grid min-w-0 gap-2">
                                <div class="flex flex-wrap items-center gap-2">
                                    <?= partial('doc-type', ['type' => $doc['type']]) ?>
                                    <time class="text-sm text-dim" datetime="<?= e($doc['date_iso']) ?>"><?= e($doc['date']) ?></time>
                                </div>
                                <h3 class="text-lg font-medium min-w-0 wrap-anywhere"><?= e($doc['title']) ?></h3>
                                <?php if ($doc['description'] !== '') : ?>
                                    <p class="text-sm min-w-0 wrap-anywhere whitespace-pre-line text-dim"><?= e($doc['description']) ?></p>
                                <?php endif; ?>
                            </div>
                            <div class="flex shrink-0 gap-2">
                                <a href="/documents.php?<?= e(http_build_query(['edit' => $doc['id']])) ?>" class="btn min-h-11" data-variant="outline">
                                    Modifier<span class="sr-only"> « <?= e($doc['title']) ?> »</span>
                                </a>
                                <a href="/documents.php?<?= e(http_build_query(['delete' => $doc['id']])) ?>" class="btn min-h-11" data-variant="destructive">
                                    Supprimer<span class="sr-only"> « <?= e($doc['title']) ?> »</span>
                                </a>
                            </div>
                        </article>
                    </li>
                <?php endforeach; ?>
            </ul>
        <?php endif; ?>
    </section>

    <div class="drop-overlay" data-drop-overlay hidden aria-hidden="true">
        <div class="drop-overlay-card">
            <p class="font-display text-3xl">Déposez le fichier ici</p>
            <p class="text-dim">TXT, PDF (texte) ou DOCX, 10 Mo au plus. Échap pour annuler.</p>
        </div>
    </div>
</section>
