# Audit du socle (partie A), 17 décembre 2026

## Contexte

| Élément | Valeur |
|---|---|
| Branche | `front` (arbre de travail modifié par une autre session : build `public/build` non reconstruit, utilisé tel quel) |
| Site | http://localhost:8080 (Docker local, faux serveur d'embeddings, LLM de repli) |
| Navigateur | Chromium headless (Playwright), locale fr-FR, 4 largeurs : 360, 390, 820 et 1440 px |
| Comptes | alice, bruno, admin recréés par `tests/e2e/global-setup.js` (mot de passe hors dépôt) |
| Documents | 3 fixtures déposées par Alice via le formulaire, puis supprimées (3 réponses 200 sur la suppression) |
| Captures | `/private/tmp/claude-501/-Users-antoinemoulin-Documents-EPITA-projet-web-tekkos/e54dde31-76e1-43ae-87d4-7ef20f8964c0/scratchpad/audit-socle/` (142 fichiers : une capture pleine page par page et par largeur, `focus-*`, `menu-ouvert-*`, `reduit-*`, plus `results.json` avec toutes les mesures brutes) |
| Script | `.../scratchpad/audit.mjs` (hors dépôt) |

33 états de pages audités sur 4 largeurs (132 chargements) : `/` visiteur, `/login.php` (+ erreur), `/register.php` (+ erreurs), `/forgot.php` (+ erreur), `/verify.php` et `/reset.php` (lien invalide), 404 visiteur et connecté, `/admin/` visiteur (redirige vers la connexion), 403 d'un utilisateur sur `/admin/`, `/dashboard.php`, `/documents.php` (vide, avec documents, modification, confirmation de suppression), `/chat.php` (vide, résultats, introuvable, question vide), `/profile.php`, `/tokens.php`, `/credits.php`, `/purchases.php`, et en admin `/admin/` (index), users, users avec recherche, documents, costs, logs.

## Synthèse

0 bloquante, 2 majeures, 11 mineures. Aucune erreur JavaScript, aucun défilement horizontal, un seul `h1` partout, zéro violation axe (toutes sévérités) sur 64 analyses. Le socle est propre ; les écarts portent sur la taille des cibles tactiles (le projet vise 44 px) et sur du polissage visuel.

## Anomalies

| # | Page | Largeur | Description | Gravité | Correction proposée |
|---|---|---|---|---|---|
| 1 | Toutes les pages avec un bouton d'action (dashboard, documents vide, chat vide, 404, 403, reset invalide, profil, jetons, envoi de formulaires) | 360, 390 | Les boutons `.btn` mesurent 36 px de haut (par exemple « Déposer un document » 170x36, « Poser une question » 151x36, « Revenir à l'accueil » 143x36, « Enregistrer » 36, « Créer un jeton » 117x36, « Choisir un fichier » 136x36, « Renvoyer le lien de validation » 36). Seuls les boutons portant `min-h-11` ou les pleine largeur de formulaire (40) s'en approchent. Critère 44 px non tenu. | Majeure | Une règle globale dans `front/src/styles/app.css` : `@media (max-width: 767px), (pointer: coarse) { .btn { min-height: 2.75rem; } }` (puis retirer les `min-h-11` devenus redondants dans `templates/pages/documents.php`). |
| 2 | Toutes (en-tête) | 360, 390 | Le bouton « Menu » mesure 60x36 px. C'est la cible de navigation principale sur mobile. | Majeure | `templates/partials/header.php` ligne du bouton `[data-nav-toggle]` : ajouter `min-h-11 min-w-11` aux classes (le lien Tekkos et les liens du menu ont déjà `min-h-11`). |
| 3 | login, register, forgot, verify, profil, jetons, documents (dépôt et édition), admin users (recherche) | 360, 390 | Champs `.input` de 36 px de haut (le champ fichier de documents fait 42). Au-dessus du minimum WCAG 2.5.8 (24 px) mais sous la cible de 44 px visée. | Mineure | `front/src/styles/app.css` : `@media (max-width: 767px) { .input, .select { min-height: 2.75rem; } }`. |
| 4 | login, forgot, verify, documents-edit, documents-delete, credits, purchases | 360, 390 | Liens de texte isolés de 17 px de haut : « Créer un compte » (login), « Retour à la connexion » (forgot, verify), « Retour à mes documents » (documents-edit et documents-delete), « Voir mes achats et mes factures » (credits), « Acheter des crédits » (purchases). Seul « Mot de passe oublié ? » est déjà à 44 px. | Mineure | Même traitement que `templates/pages/login.php` ligne 44 : `inline-flex min-h-11 items-center`, sur `templates/pages/documents-edit.php:11`, `documents-delete.php:10`, `credits.php:16`, `purchases.php:17`, `forgot.php:29`, `verify.php:68`. Pour le lien « Créer un compte » dans la phrase de `login.php:45` (et `register.php`), passer la ligne en `flex flex-wrap items-center gap-x-2 min-h-11`. |
| 5 | Toutes les pages connectées et visiteur | 390 | Le menu mobile ouvert ne se ferme pas par un clic en dehors (Échap le ferme et rend le focus au bouton : conforme). | Mineure | `front/src/ui/nav.js` : écouter `pointerdown` sur `document` et fermer si la cible est hors de `#nav-menu` et du bouton. |
| 6 | dashboard | 1440 | Les deux cartes « Documents » et « Assistant » ont la même hauteur mais les boutons ne sont pas alignés : « Déposer un document » à y=379, « Poser une question » à y=375 (la carte de gauche a deux paragraphes). Grand vide sous les cartes. | Mineure | `templates/pages/dashboard.php` : carte en `flex flex-col` avec le pied (`footer`) en `mt-auto`, pour aligner les boutons en bas des deux cartes. |
| 7 | admin (toutes les sous-pages) | 360, 390 | Les cinq onglets (Vue d'ensemble, Utilisateurs, Documents, Coûts IA, Journaux) passent sur deux lignes, avec une ligne inférieure orpheline sous un filet unique. Lisible mais peu net. | Mineure | `templates/partials/admin-nav.php` : conteneur `flex-nowrap overflow-x-auto` avec `shrink-0` sur les liens, ou grille de 3 colonnes sous 640 px. |
| 8 | chat (avec résultats, introuvable, vide avec IA indisponible) | 360, 390 | Dans l'encadré « La réponse rédigée par l'IA sera bientôt disponible », le texte est plus étroit que le cadre (marge droite de plus de 70 px, retours à la ligne prématurés) : la grille `.alert` réserve une colonne d'icône qui reste vide. | Mineure | `templates/pages/chat.php` (bloc `.alert` du début) : ajouter `class="col-start-1"` sur le `<p>`, ou un `<section>` interne, pour que le texte occupe toute la largeur (même contrôle à faire dans `tokens.php`, bloc d'avertissement). |
| 9 | Toutes, menu ouvert | 390 | Le texte des liens du menu ouvert est décalé à droite du logo et des titres (x=28 contre x=16) à cause du `px-3` des liens dans un conteneur `px-4`. | Mineure | `templates/partials/header.php` : sous 768 px, `max-md:-mx-3` sur le `<nav>` (fond de survol conservé, texte aligné sur la gouttière de 16 px). |
| 10 | tokens | 820 (et 390) | Dans l'exemple d'appel `curl`, la ligne se coupe au milieu d'un mot (« document / s »). | Mineure | `templates/pages/tokens.php` : `<pre>` en `overflow-x-auto whitespace-pre` (défilement interne au bloc, qui est autorisé) au lieu du retour à la ligne forcé. |
| 11 | `/` visiteur | 390, 1440 | Page d'accueil très nue : un seul bouton « Se connecter », pas d'appel à « Créer un compte », grand vide sous le héro, orphelin « dit. » sur la dernière ligne à 1440. Le monde 3D n'apparaît pas dans ce build (attendu tant que le palier 1 n'est pas intégré, mais l'écran visiteur est la première impression). | Mineure | `templates/pages/home.php` : ajouter `text-wrap: balance` (classe `text-balance`) sur le paragraphe d'accroche et un second bouton `data-variant="outline"` « Créer un compte » vers `/register.php`. |
| 12 | admin documents, admin users | toutes | Les titres de page `Documents · Tekkos` et `Utilisateurs · Tekkos` sont identiques à ceux de l'espace utilisateur (`Mes documents`) ou ambigus pour un lecteur d'écran et l'historique. | Mineure | `templates/pages/admin/documents.php` et `users.php` : titre `Documents (administration)` et `Utilisateurs (administration)`. |
| 13 | credits, tokens, admin logs, chat | toutes | Zones encore marquées « bientôt disponible » : solde et offres (crédits), liste des jetons, journaux (admin), réponse rédigée par l'IA (chat). Cohérent avec le repli prévu, mais à ne pas laisser en l'état pour la soutenance. | Mineure | Suivi : se rebrancher sur les fonctions de B et C dès qu'elles existent (voir `docs/requests/`) ; rien à corriger côté gabarits. |

## Points conformes

- Défilement horizontal : aucun (`scrollWidth <= innerWidth`) sur les 132 chargements.
- Un seul `h1` par page, hiérarchie des titres sans saut, un seul `<main>`, `lang="fr"`, un `<title>` propre à chaque page (« Sujet · Tekkos »), lien d'évitement « Aller au contenu » en premier dans l'ordre de tabulation.
- Console : zéro `pageerror`, zéro erreur JavaScript, zéro requête échouée. Les seules lignes de console sont les « Failed to load resource » de Chromium pour les statuts volontaires 404, 403, 410 (liens invalides) et 422 (erreurs de formulaire) ; aucune page ne renvoie de 500.
- Libellés : tous les champs visibles ont un `label` associé (aucun champ sans nom accessible). Aucune référence `aria-describedby` cassée ; sur login, register, forgot, chat (question vide) les champs en erreur portent `aria-invalid="true"` et `aria-describedby` vers le message d'erreur (et l'aide).
- Images : aucune `img` sans `alt`. Aucun texte rendu sous 12 px.
- Erreurs : 404 (visiteur et connecté), 403 (utilisateur sur `/admin/`), liens invalides (410) : messages en français, sans détail technique, avec une action (retour à l'accueil, au tableau de bord, nouveau lien).
- Focus clavier : parcours Tab sur login, documents et chat à 390 et 1440 px. Ordre logique (évitement, logo, menu, formulaire, actions), aucun élément piégé, aucun focus sur un élément masqué. Liens : anneau de 2 px `#FFE08A` (`--c-focus`) ; champs et boutons : anneau basecoat par `box-shadow` (bordure jaune visible sur le champ fichier, capture `focus-documents-390.png`). Les lignes de la liste de documents défilent dans la vue sans erreur.
- Navigation mobile (390 px) : bouton « Menu » visible, `aria-expanded` passe de `false` à `true` à l'ouverture, `aria-controls="nav-menu"` valide, Échap referme et rend le focus au bouton. À 820 et 1440 px : bouton masqué, liens visibles.
- Mouvement réduit (`prefers-reduced-motion: reduce`, 1440 px, dashboard, documents, chat, crédits, accueil, connexion) : aucune animation infinie en cours, contenu visible (opacité 1), pas d'erreur, pas de défilement horizontal.
- Contraste : texte secondaire `#8D96A8` sur `#05060A` (environ 7:1), erreurs `#FF4D5E` sur fond sombre lisibles ; axe color-contrast sans violation.
- Qualité visuelle (captures regardées : login, dashboard, documents avec documents, chat avec résultats et introuvable, admin users, menu ouvert, 403, register avec erreurs, crédits, jetons, accueil ; en 390 et 1440) : palette sombre du Prisme respectée (fond `--c-void`, panneaux `--c-surface`, texte `--c-text` et `--c-text-dim`), typographie à empattement pour les titres et sans empattement pour le texte, boutons principaux crème `--c-answer`, boutons de suppression rouge sombre, étiquettes de type TXT, PDF et DOCX avec icône et texte (la couleur ne porte pas seule l'information). Espacements réguliers, cartes lisibles, tableau admin qui se transforme en cartes empilées sous 768 px, formulaires d'erreur nets (champ, libellé et message en rouge, texte d'erreur sous le champ).
- Non vérifiable en Chromium headless : le texte natif « Choose File / No file chosen » du champ fichier s'affiche dans la langue de l'interface du navigateur, pas celle de la page ; à contrôler dans Firefox ou Chrome en français. Pas de mesure de ralentissement CPU ici (hors périmètre de cet audit).

## Accessibilité : axe (`@axe-core/playwright`)

- Étiquettes utilisées : `wcag2a`, `wcag2aa`, `wcag21a`, `wcag21aa`, `wcag22aa`, `best-practice`.
- Pages analysées : 32 états de pages, à 390 et 1440 px, soit 64 analyses.
- Violations critical : 0.
- Violations serious : 0.
- Violations moderate et minor : 0.
- Contrôle de la méthode : analyse de `/login.php` hors script, 43 règles passées, 0 violation, 0 résultat « incomplete ».

Aucune violation à détailler.
