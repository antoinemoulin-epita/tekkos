<?php
/**
 * Page d'accueil des visiteurs : le récit en cinq chapitres (moment M2, P3-M2-01 et P3-IMG-01).
 *
 * Le contenu est complet sans JavaScript ni 3D : texte en HTML, une illustration SVG fixe par chapitre.
 * Les chiffres viennent de la configuration réelle (rag_facts()), jamais d'une valeur écrite ici.
 *
 * Points d'accroche de la future séquence m02-recit (ScrollTrigger, Lenis) :
 * - [data-home-story] : conteneur du récit ; ses attributs data-chunk-size, data-chunk-overlap, data-embed-dim,
 *   data-top-k et data-max-distance portent les chiffres bruts (la séquence les lit, sans appel serveur) ;
 * - [data-home-hero] : en-tête ; [data-sample-notice] : mention des données d'exemple ;
 * - section[data-chapter="1".."5"][data-chapter-name] : un chapitre (à épingler) ;
 *   [data-chapter-text] : bloc de texte ; [data-chapter-stage] : emplacement de l'image ;
 *   svg[data-fallback] : illustration de repli, à masquer quand le monde 3D est actif ;
 * - [data-rag="chunk-size|chunk-overlap|embed-dim|top-k|max-distance"][data-value] : chiffres affichés ;
 * - [data-home-cta] : appel final à créer un compte ou à se connecter.
 *
 * @var array{chunk_size: int, chunk_overlap: int, embed_dim: int, top_k: int, max_distance: float, max_upload: int} $facts
 */

// Séparateur de milliers : espace insécable plutôt que l'espace fine de format_number(), absente des polices
// auto-hébergées (Instrument Serif, Inter en sous-ensemble latin) : « 1 000 » restait collé en « 1000 ».
$display = static fn (string $value): string => str_replace("\u{202F}", "\u{00A0}", $value);
$chunkSize = $display(format_number($facts['chunk_size']));
$chunkOverlap = $display(format_number($facts['chunk_overlap']));
$embedDim = $display(format_number($facts['embed_dim']));
$topK = $display(format_number($facts['top_k']));
$maxDistance = format_distance($facts['max_distance']);
$kNearest = $facts['top_k'] === 1 ? 'le passage le plus proche' : 'les ' . $topK . "\u{00A0}passages les plus proches";

// Classes communes, écrites en entier pour que Tailwind les trouve.
$section = 'grid min-h-[80svh] content-center gap-10 border-t border-line py-16 sm:py-24 lg:grid-cols-2 lg:items-center lg:gap-16';
$text = 'grid max-w-xl gap-5';
$step = 'font-mono text-xs uppercase tracking-[0.2em]';
$heading = 'text-4xl text-balance sm:text-5xl lg:text-6xl';
$lead = 'text-base leading-relaxed text-ink sm:text-lg';
$aside = 'text-base leading-relaxed text-dim';
$chapterStage = 'mx-auto w-full max-w-md lg:max-w-none';
$figures = 'grid grid-cols-2 gap-4';
$figure = 'flex flex-col-reverse justify-end gap-2 border-l border-line pl-4';
$figureLabel = 'text-sm text-dim';
$figureValue = 'font-display text-5xl leading-none tabular-nums';
?>
<div data-home-story
     data-chunk-size="<?= e($facts['chunk_size']) ?>"
     data-chunk-overlap="<?= e($facts['chunk_overlap']) ?>"
     data-embed-dim="<?= e($facts['embed_dim']) ?>"
     data-top-k="<?= e($facts['top_k']) ?>"
     data-max-distance="<?= e($facts['max_distance']) ?>"
     class="grid">

    <div data-home-hero class="grid min-h-[80svh] content-center gap-6 pb-16">
        <p class="<?= e($step) ?> text-dim">Assistant métier pour PME</p>
        <h1 class="text-7xl sm:text-8xl lg:text-9xl">Tekkos</h1>
        <p class="max-w-xl text-lg leading-relaxed text-ink sm:text-xl">
            Déposez vos documents, posez vos questions en français&nbsp;:
            chaque réponse vient de vos fichiers et cite ses sources. Si la réponse n'y est pas, Tekkos le dit.
        </p>
        <p class="flex flex-wrap gap-3">
            <a href="/register.php" class="btn" data-size="lg">Créer un compte</a>
            <a href="/login.php" class="btn" data-size="lg" data-variant="secondary">Se connecter</a>
        </p>
        <p data-sample-notice class="max-w-xl text-sm text-dim">
            Les animations de cette page utilisent des documents d'exemple.
        </p>
        <p>
            <a href="#chapitre-1" hx-boost="false" class="inline-flex min-h-11 items-center gap-2 text-sm text-ink underline decoration-line underline-offset-4 hover:decoration-ink">
                Comment ça marche, en cinq étapes
                <svg aria-hidden="true" focusable="false" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 5v14M6 13l6 6 6-6"/></svg>
            </a>
        </p>
    </div>

    <section id="chapitre-1" data-chapter="1" data-chapter-name="documents" aria-labelledby="chapitre-1-titre" class="<?= e($section) ?>">
        <div data-chapter-text class="<?= e($text) ?>">
            <p class="<?= e($step) ?> text-txt">Étape 1 sur 5</p>
            <h2 id="chapitre-1-titre" class="<?= e($heading) ?>">Vos documents</h2>
            <p class="<?= e($lead) ?>">
                Vous déposez des fichiers TXT, PDF ou DOCX, jusqu'à <?= e(format_bytes($facts['max_upload'])) ?> chacun.
                Tekkos en extrait le texte&nbsp;: un PDF doit donc contenir du texte, pas seulement des pages scannées.
            </p>
            <p class="<?= e($aside) ?>">
                Vos documents restent les vôtres. Aucun autre utilisateur ne peut les lire, et vos questions ne cherchent que dans vos propres fichiers.
            </p>
            <ul class="flex flex-wrap gap-2" aria-label="Formats acceptés">
                <li><?= partial('doc-type', ['type' => 'txt']) ?></li>
                <li><?= partial('doc-type', ['type' => 'pdf']) ?></li>
                <li><?= partial('doc-type', ['type' => 'docx']) ?></li>
            </ul>
        </div>
        <div data-chapter-stage class="<?= e($chapterStage) ?>">
            <?= partial('home-illustrations', ['chapter' => 1, 'facts' => $facts]) ?>
        </div>
    </section>

    <section id="chapitre-2" data-chapter="2" data-chapter-name="passages" aria-labelledby="chapitre-2-titre" class="<?= e($section) ?>">
        <div data-chapter-text class="<?= e($text) ?>">
            <p class="<?= e($step) ?> text-pdf">Étape 2 sur 5</p>
            <h2 id="chapitre-2-titre" class="<?= e($heading) ?>">Découpés en passages</h2>
            <p class="<?= e($lead) ?>">
                Le texte est découpé en passages de <?= e($chunkSize) ?> caractères au plus.
                Quand c'est possible, la coupe tombe à la fin d'une phrase ou d'une ligne.
            </p>
            <p class="<?= e($aside) ?>">
                Deux passages voisins partagent <?= e($chunkOverlap) ?> caractères&nbsp;: ce chevauchement évite qu'une phrase coupée à la frontière perde son sens.
            </p>
            <dl class="<?= e($figures) ?>">
                <div class="<?= e($figure) ?>">
                    <dt class="<?= e($figureLabel) ?>">caractères au plus par passage</dt>
                    <dd class="<?= e($figureValue) ?> text-pdf" data-rag="chunk-size" data-value="<?= e($facts['chunk_size']) ?>"><?= e($chunkSize) ?></dd>
                </div>
                <div class="<?= e($figure) ?>">
                    <dt class="<?= e($figureLabel) ?>">caractères de chevauchement</dt>
                    <dd class="<?= e($figureValue) ?> text-pdf" data-rag="chunk-overlap" data-value="<?= e($facts['chunk_overlap']) ?>"><?= e($chunkOverlap) ?></dd>
                </div>
            </dl>
        </div>
        <div data-chapter-stage class="<?= e($chapterStage) ?>">
            <?= partial('home-illustrations', ['chapter' => 2, 'facts' => $facts]) ?>
        </div>
    </section>

    <section id="chapitre-3" data-chapter="3" data-chapter-name="etoiles" aria-labelledby="chapitre-3-titre" class="<?= e($section) ?>">
        <div data-chapter-text class="<?= e($text) ?>">
            <p class="<?= e($step) ?> text-docx">Étape 3 sur 5</p>
            <h2 id="chapitre-3-titre" class="<?= e($heading) ?>">Une étoile par passage</h2>
            <p class="<?= e($lead) ?>">
                Un modèle d'embeddings transforme chaque passage en un vecteur&nbsp;: une liste de <?= e($embedDim) ?> nombres qui résume son sens.
                Deux passages qui parlent de la même chose ont des vecteurs proches.
            </p>
            <p class="<?= e($aside) ?>">
                Dans Tekkos, chaque passage est représenté par une étoile, et chaque document par une constellation aux couleurs de son type.
                La recherche, elle, compare les vecteurs, pas la place des étoiles à l'écran.
            </p>
            <dl class="<?= e($figures) ?>">
                <div class="<?= e($figure) ?>">
                    <dt class="<?= e($figureLabel) ?>">nombres par passage</dt>
                    <dd class="<?= e($figureValue) ?> text-docx" data-rag="embed-dim" data-value="<?= e($facts['embed_dim']) ?>"><?= e($embedDim) ?></dd>
                </div>
            </dl>
        </div>
        <div data-chapter-stage class="<?= e($chapterStage) ?>">
            <?= partial('home-illustrations', ['chapter' => 3, 'facts' => $facts]) ?>
        </div>
    </section>

    <section id="chapitre-4" data-chapter="4" data-chapter-name="sonde" aria-labelledby="chapitre-4-titre" class="<?= e($section) ?>">
        <div data-chapter-text class="<?= e($text) ?>">
            <p class="<?= e($step) ?> text-cold">Étape 4 sur 5</p>
            <h2 id="chapitre-4-titre" class="<?= e($heading) ?>">Une question devient une sonde</h2>
            <p class="<?= e($lead) ?>">
                Votre question est transformée de la même façon en un vecteur.
                La base de données mesure la distance cosinus entre ce vecteur et ceux de vos passages, puis retient <?= e($kNearest) ?>.
            </p>
            <p class="<?= e($aside) ?>">
                Plus la distance est faible, plus le sens est proche. Un passage compte comme assez proche si sa distance ne dépasse pas <?= e($maxDistance) ?>.
            </p>
            <dl class="<?= e($figures) ?>">
                <div class="<?= e($figure) ?>">
                    <dt class="<?= e($figureLabel) ?>">passages les plus proches retenus (K)</dt>
                    <dd class="<?= e($figureValue) ?> text-cold" data-rag="top-k" data-value="<?= e($facts['top_k']) ?>"><?= e($topK) ?></dd>
                </div>
                <div class="<?= e($figure) ?>">
                    <dt class="<?= e($figureLabel) ?>">distance maximale</dt>
                    <dd class="<?= e($figureValue) ?> text-cold" data-rag="max-distance" data-value="<?= e($facts['max_distance']) ?>"><?= e($maxDistance) ?></dd>
                </div>
            </dl>
        </div>
        <div data-chapter-stage class="<?= e($chapterStage) ?>">
            <?= partial('home-illustrations', ['chapter' => 4, 'facts' => $facts]) ?>
        </div>
    </section>

    <section id="chapitre-5" data-chapter="5" data-chapter-name="reponse" aria-labelledby="chapitre-5-titre" class="<?= e($section) ?>">
        <div data-chapter-text class="<?= e($text) ?>">
            <p class="<?= e($step) ?> text-answer">Étape 5 sur 5</p>
            <h2 id="chapitre-5-titre" class="<?= e($heading) ?>">Une réponse qui cite ses sources</h2>
            <p class="<?= e($lead) ?>">
                Seuls les passages retenus sont envoyés au modèle de langage, avec votre question&nbsp;: jamais le document entier.
                Chaque réponse renvoie à ses passages par des numéros, [1], [2], que vous pouvez ouvrir.
            </p>
            <p class="<?= e($aside) ?>">
                Si aucun passage n'est assez proche, Tekkos vous dit qu'il ne trouve pas la réponse dans vos documents, plutôt que d'inventer.
            </p>
            <div data-home-cta class="grid gap-4 pt-2">
                <p class="text-lg text-ink">Prêt à interroger vos propres documents&nbsp;?</p>
                <p class="flex flex-wrap gap-3">
                    <a href="/register.php" class="btn" data-size="lg">Créer un compte</a>
                    <a href="/login.php" class="btn" data-size="lg" data-variant="secondary">Se connecter</a>
                </p>
            </div>
        </div>
        <div data-chapter-stage class="<?= e($chapterStage) ?>">
            <?= partial('home-illustrations', ['chapter' => 5, 'facts' => $facts]) ?>
        </div>
    </section>
</div>
