<?php
/**
 * Assistant (version de base, sans streaming) : question, puis réponse et sources, ou passages trouvés.
 *
 * Tout le texte venu des documents ou du modèle est échappé. answer_html est déjà construit côté serveur
 * par chatview_cite_html() (texte échappé, marqueurs [n] changés en liens vers #source-n).
 *
 * @var int $documentCount
 * @var bool $aiAvailable chat_answer() de C existe
 * @var string $question
 * @var string|null $questionError
 * @var array|null $result voir chatview_from_search() et chatview_from_answer()
 * @var array{message: string, noCredits: bool}|null $chatError
 * @var int|null $credits crédits restants (si C les fournit)
 *
 * Avec JS (front/src/ui/chat.js), le formulaire est intercepté : la question passe par le flux
 * /chat_stream.php et la réponse s'écrit dans [data-chat-result] ; [data-chat-live] l'annonce phrase par phrase.
 * Le cadran [data-dial] (ui/dial.js) et le panneau [data-source-panel] (ui/source-panel.js) n'existent qu'avec JS
 * (masqués sinon). hx-boost="false" sur le formulaire : sans le module, c'est un POST classique.
 */

$hasQuestionError = $questionError !== null;
?>
<section class="mx-auto grid w-full max-w-3xl grid-cols-1 gap-8">
    <header class="grid gap-2">
        <h1 class="text-4xl sm:text-5xl">Assistant</h1>
        <p class="text-dim">Posez une question : la réponse vient uniquement de vos documents, avec ses sources.</p>
        <?php if ($credits !== null) : ?>
            <p class="text-sm text-dim" data-credits>Crédits restants : <span class="tabular text-ink"><?= e(format_number($credits)) ?></span></p>
        <?php endif; ?>
    </header>

    <?php if ($documentCount === 0) : ?>
        <div class="empty rounded-lg border border-dashed border-line px-6 py-12">
            <header>
                <h2 class="text-2xl">Aucun document à interroger</h2>
                <p class="text-dim">Déposez d'abord un fichier TXT, PDF ou DOCX : l'assistant ne répond qu'à partir de vos documents.</p>
            </header>
            <footer class="mt-4">
                <a href="/documents.php" class="btn">Déposer un document</a>
            </footer>
        </div>
    <?php else : ?>
        <?php if (!$aiAvailable) : ?>
            <div class="alert">
                <p>La réponse rédigée par l'IA sera bientôt disponible. En attendant, l'assistant affiche les passages de vos documents les plus proches de votre question.</p>
            </div>
        <?php endif; ?>

        <form method="post" action="/chat.php" class="grid gap-4" data-chat-form hx-boost="false">
            <?= csrf_field() ?>
            <div class="field"<?= $hasQuestionError ? ' data-invalid="true"' : '' ?>>
                <label for="question" class="label">Votre question</label>
                <textarea id="question" name="question" class="textarea" rows="3" required maxlength="<?= e(CHAT_QUESTION_MAX) ?>"
                    aria-describedby="question-help<?= $hasQuestionError ? ' question-error' : '' ?>"<?= $hasQuestionError ? ' aria-invalid="true"' : '' ?>><?= e($question) ?></textarea>
                <p id="question-help" class="text-sm text-dim">1 000 caractères au plus.<span class="hidden [.js_&]:inline"> Ctrl+Entrée pour envoyer.</span></p>
                <?php if ($hasQuestionError) : ?>
                    <p id="question-error" class="text-sm"><?= e($questionError) ?></p>
                <?php endif; ?>
            </div>
            <div class="flex flex-col gap-2 sm:flex-row">
                <button type="submit" class="btn w-full sm:w-auto" data-size="lg">Poser la question</button>
                <button type="button" class="btn w-full sm:w-auto" data-size="lg" data-variant="outline" data-chat-stop hidden>Arrêter</button>
            </div>
        </form>
    <?php endif; ?>

    <div class="sr-only" aria-live="polite" data-chat-live></div>

    <div aria-live="polite" class="grid grid-cols-1 gap-6" data-chat-result data-ai-available="<?= $aiAvailable ? '1' : '0' ?>">
        <?php if ($chatError !== null) : ?>
            <div class="alert" data-variant="destructive" role="alert">
                <p><?= e($chatError['message']) ?></p>
                <?php if ($chatError['noCredits']) : ?>
                    <p class="mt-3"><a href="/credits.php" class="btn min-h-11" data-more-credits>Plus de crédits</a></p>
                <?php endif; ?>
            </div>
        <?php elseif ($result !== null) : ?>
            <?php $distanceText = $result['best_distance'] !== null ? format_distance($result['best_distance']) : null; ?>

            <?php if ($result['status'] === 'not_found') : ?>
                <section class="card" data-status="not_found" aria-labelledby="result-heading">
                    <header>
                        <h2 id="result-heading" class="text-2xl">Information introuvable</h2>
                    </header>
                    <section class="grid gap-2">
                        <p>Je ne trouve pas cette information dans vos documents.</p>
                        <?php if ($distanceText !== null) : ?>
                            <p class="text-sm text-dim">Passage le plus proche : distance <span class="tabular"><?= e($distanceText) ?></span> (seuil <span class="tabular"><?= e(format_distance($result['threshold'])) ?></span>).</p>
                        <?php endif; ?>
                        <p class="text-sm text-dim">Reformulez votre question ou déposez le document qui contient la réponse.</p>
                    </section>
                </section>
            <?php else : ?>
                <?php if ($result['mode'] === 'answer') : ?>
                    <section class="card" data-status="answered" aria-labelledby="result-heading">
                        <header>
                            <h2 id="result-heading" class="text-2xl">Réponse</h2>
                        </header>
                        <section>
                            <p class="leading-relaxed whitespace-pre-line text-answer"><?= $result['answer_html'] ?></p>
                        </section>
                    </section>
                <?php else : ?>
                    <h2 id="result-heading" class="text-2xl" data-status="passages">Passages trouvés (réponse IA bientôt disponible)</h2>
                <?php endif; ?>

                <section class="grid grid-cols-1 gap-3" aria-label="Sources">
                    <h3 class="<?= $result['mode'] === 'answer' ? 'text-lg font-medium' : 'sr-only' ?>">Sources</h3>
                    <ol class="grid grid-cols-1 gap-3">
                        <?php foreach ($result['sources'] as $source) : ?>
                            <li id="source-<?= e($source['n']) ?>" class="rounded-lg border border-line bg-surface p-4 target:border-focus" data-source>
                                <article class="grid gap-2">
                                    <header class="flex flex-wrap items-center gap-2">
                                        <span class="font-mono text-sm text-dim">[<?= e($source['n']) ?>]</span>
                                        <?= partial('doc-type', ['type' => $source['type']]) ?>
                                        <h4 class="font-medium min-w-0 wrap-anywhere"><?= e($source['title']) ?></h4>
                                    </header>
                                    <p class="text-sm min-w-0 wrap-anywhere"><?= e($source['excerpt']) ?></p>
                                    <p class="text-xs text-dim">
                                        Passage <span class="tabular"><?= e($source['position']) ?></span>
                                        · distance <span class="tabular"><?= e(format_distance($source['distance'])) ?></span>
                                    </p>
                                </article>
                            </li>
                        <?php endforeach; ?>
                    </ol>
                </section>
            <?php endif; ?>
        <?php endif; ?>
    </div>

    <?php if ($documentCount > 0) : ?>
        <section class="card" data-dial hidden aria-labelledby="dial-heading">
            <div class="flex flex-col items-center gap-4 sm:flex-row sm:items-start">
                <div class="dial w-full max-w-60 shrink-0" data-dial-figure></div>
                <div class="grid min-w-0 gap-2">
                    <h2 id="dial-heading" class="text-xl">Cadran des distances</h2>
                    <p class="text-sm text-dim">Au centre, votre question. Chaque point est un passage : plus il est proche du centre, plus il ressemble à la question. Le cercle pointillé est le seuil.</p>
                    <p class="text-sm" data-dial-summary></p>
                    <p class="text-sm text-dim" data-dial-caption>Survolez un point, ou parcourez-les avec la touche Tab.</p>
                </div>
            </div>
        </section>
    <?php endif; ?>

    <dialog class="source-panel" data-source-panel aria-modal="true" aria-labelledby="source-panel-title">
        <div class="grid gap-4">
            <header class="flex items-start justify-between gap-4">
                <h2 id="source-panel-title" class="text-2xl">Passage cité</h2>
                <button type="button" class="btn min-h-11" data-variant="outline" data-source-close>Fermer</button>
            </header>
            <div class="grid gap-3" data-source-body></div>
        </div>
    </dialog>
</section>
