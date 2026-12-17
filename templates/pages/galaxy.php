<?php
/**
 * Carte de vos documents (M10) : en-tête, commandes de la carte 3D, filtres et liste des documents.
 *
 * Sans JS (ou au niveau « Sans 3D »), la page reste complète : la liste, filtrée côté serveur par un formulaire GET.
 * Avec JS, le module de la carte (front) s'accroche à :
 * - [data-map-controls] : conteneur des commandes de la carte 3D (vide ici, sauf le bouton Finale) ;
 * - [data-finale] : bouton « Finale », masqué par l'attribut hidden sans JS ;
 * - form[data-map-filters] avec les cases [data-map-type] (name="type[]") et le champ [data-map-search] (name="q") :
 *   le JS peut filtrer sans recharger, le formulaire reste un GET classique ;
 * - [data-map-list] > li[data-map-item] avec data-document-id, data-type et data-title (titre brut, échappé) ;
 * - button[data-focus-document="ID"] : « Centrer » la constellation du document ; caché sans JS (classe .js) ;
 * - [data-map-count] : nombre de documents affichés (role="status").
 *
 * @var list<array{id: int, title: string, type: ?string, chunk_count: ?int, date: string, date_iso: string}> $documents tous les documents
 * @var list<array> $shown documents qui passent les filtres
 * @var list<string> $types types cochés (vide : tous)
 * @var string $query recherche par titre
 * @var array<string, int> $typeCounts nombre de documents par type
 */

$total = count($documents);
$shownCount = count($shown);
$filtered = $types !== [] || $query !== '';
?>
<section class="grid grid-cols-1 gap-8" data-map>
    <header class="grid gap-3">
        <h1 class="text-4xl sm:text-5xl">Carte de vos documents</h1>
        <p class="max-w-prose text-dim">
            Chaque document forme une constellation, et chaque étoile est l'un de ses passages.
            Tournez autour de la carte, ou utilisez la liste ci-dessous : tout s'y fait aussi au clavier.
        </p>
        <div class="flex flex-wrap items-center gap-2" data-map-controls aria-label="Commandes de la carte" role="group">
            <button type="button" class="btn min-h-11" data-variant="outline" data-finale hidden>Finale</button>
        </div>
    </header>

    <?php if ($total === 0) : ?>
        <div class="empty rounded-lg border border-dashed border-line px-6 py-12" data-map-empty>
            <header>
                <h2 class="text-xl font-medium">Votre carte est vide</h2>
                <p class="text-dim">Déposez un premier document : il apparaîtra ici sous la forme d'une constellation.</p>
            </header>
            <footer class="mt-4">
                <a href="/documents.php" class="btn min-h-11">Déposer un document</a>
            </footer>
        </div>
    <?php else : ?>
        <section class="grid grid-cols-1 gap-6" aria-labelledby="map-list-heading" data-map-panel>
            <h2 id="map-list-heading" class="text-3xl">Vos documents</h2>

            <form method="get" action="/galaxy.php" class="grid gap-4 rounded-lg border border-line p-4 md:grid-cols-[1fr_auto] md:items-end" data-map-filters>
                <fieldset class="grid gap-2 md:col-span-2">
                    <legend class="label mb-2">Types de documents</legend>
                    <div class="flex flex-wrap gap-x-6 gap-y-1">
                        <?php foreach (DOC_TYPES as $type => $info) : ?>
                            <?php /* La cible tactile de 44 px est le label entier : min-h-0! annule la hauteur minimale des .input sur mobile (app.css), qui étirait la case. */ ?>
                            <label class="flex min-h-11 items-center gap-2" for="map-type-<?= e($type) ?>">
                                <input type="checkbox" class="input min-h-0!" id="map-type-<?= e($type) ?>" name="type[]" value="<?= e($type) ?>"
                                    data-map-type<?= $types === [] || in_array($type, $types, true) ? ' checked' : '' ?>>
                                <?= partial('doc-type', ['type' => $type]) ?>
                                <span class="text-sm text-dim tabular">(<?= e(format_number($typeCounts[$type] ?? 0)) ?>)</span>
                            </label>
                        <?php endforeach; ?>
                    </div>
                </fieldset>
                <div class="field">
                    <label for="map-search" class="label">Rechercher par titre</label>
                    <input type="search" id="map-search" name="q" class="input min-h-11" value="<?= e($query) ?>" maxlength="255" autocomplete="off" data-map-search>
                </div>
                <div class="flex flex-wrap gap-2">
                    <button type="submit" class="btn min-h-11">Filtrer</button>
                    <?php if ($filtered) : ?>
                        <a href="/galaxy.php" class="btn min-h-11" data-variant="outline">Effacer les filtres</a>
                    <?php endif; ?>
                </div>
            </form>

            <p class="text-sm text-dim" role="status" data-map-count>
                <?php if ($filtered) : ?>
                    <?= e(format_number($shownCount)) ?> document<?= $shownCount > 1 ? 's' : '' ?> sur <?= e(format_number($total)) ?>.
                <?php else : ?>
                    <?= e(format_number($total)) ?> document<?= $total > 1 ? 's' : '' ?>.
                <?php endif; ?>
            </p>

            <?php if ($shownCount === 0) : ?>
                <div class="empty rounded-lg border border-dashed border-line px-6 py-10" data-map-no-match>
                    <header>
                        <h3 class="text-xl font-medium">Aucun document ne correspond</h3>
                        <p class="text-dim">Cochez d'autres types ou changez la recherche.</p>
                    </header>
                    <footer class="mt-4">
                        <a href="/galaxy.php" class="btn min-h-11" data-variant="outline">Effacer les filtres</a>
                    </footer>
                </div>
            <?php else : ?>
                <ul class="grid grid-cols-1 gap-3" data-map-list>
                    <?php foreach ($shown as $doc) : ?>
                        <li class="rounded-lg border border-line bg-surface p-4" data-map-item data-document-id="<?= e($doc['id']) ?>"
                            data-type="<?= e($doc['type'] ?? '') ?>" data-title="<?= e($doc['title']) ?>">
                            <article class="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                                <div class="grid min-w-0 gap-2">
                                    <h3 class="text-lg font-medium min-w-0 wrap-anywhere"><?= e($doc['title']) ?></h3>
                                    <div class="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-dim">
                                        <?= partial('doc-type', ['type' => $doc['type']]) ?>
                                        <time datetime="<?= e($doc['date_iso']) ?>"><?= e($doc['date']) ?></time>
                                        <?php if ($doc['chunk_count'] !== null) : ?>
                                            <span class="tabular" data-chunk-count="<?= e($doc['chunk_count']) ?>"><?= e(mapview_chunk_label($doc['chunk_count'])) ?></span>
                                        <?php endif; ?>
                                    </div>
                                </div>
                                <div class="flex shrink-0 flex-wrap gap-2">
                                    <button type="button" class="btn hidden min-h-11 [.js_&]:inline-flex" data-variant="outline" data-focus-document="<?= e($doc['id']) ?>">
                                        Centrer<span class="sr-only"> « <?= e($doc['title']) ?> » sur la carte</span>
                                    </button>
                                    <a href="/file.php?<?= e(http_build_query(['doc' => $doc['id']])) ?>" class="btn min-h-11" data-variant="ghost" hx-boost="false">
                                        Ouvrir<span class="sr-only"> « <?= e($doc['title']) ?> »</span>
                                    </a>
                                </div>
                            </article>
                        </li>
                    <?php endforeach; ?>
                </ul>
            <?php endif; ?>
        </section>
    <?php endif; ?>
</section>
