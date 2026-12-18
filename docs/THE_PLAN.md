# THE PLAN : partie A de Tekkos, version « Le Prisme »

Version 1 du 17/12/2026. Propriétaire : Antoine (rôle A, Web & comptes).
Lecteurs : Antoine et Claude Code. Anna et Isa ne sont concernées que par la section 2 et par `docs/CONTRACTS.md`.

Ce document dit **quoi** construire, **dans quel ordre**, et **comment savoir que c'est fini**.
Les signatures exactes échangées avec B et C sont dans `docs/CONTRACTS.md`, les modèles 3D dans `docs/ASSETS.md`, la soutenance dans `docs/DEMO.md`. L'avancement se suit dans `docs/BACKLOG.md` (créé par le prompt 01), pas ici.

---

## 0. Règles de priorité (à lire en premier)

1. **Le socle obligatoire passe avant tout** (palier 0, section 5). Il porte la majorité des points. Aucune tâche de spectacle ne commence tant que les tâches P0 du jalon en cours ne sont pas faites.
2. **Chaque jalon du prof exige une preuve tirée de l'application intégrée** (H1, H5, H9, H12, H15). Le spectacle ne bloque jamais une preuve de jalon.
3. **L'interface HTML marche seule** : sans WebGL, sans le JavaScript de mise en scène, avec `prefers-reduced-motion`. La 3D est une couche posée dessus, jamais un passage obligé.
4. **Tout ce qui est montré est vrai** : nombre de particules = nombre réel de passages, distances affichées = distances cosinus renvoyées par MariaDB, K = `RAG_TOP_K`, seuil = `RAG_MAX_DISTANCE`. Aucune donnée inventée n'est présentée comme réelle (les données de démonstration de la page d'accueil sont annoncées comme telles).
5. **Ordre de coupe si le temps manque** : tout le palier 4, puis M2, M3, M1, puis le son. **Le palier 2 ne se coupe jamais** : c'est lui qui rend le RAG visible.
6. **Périmètre** : partie A uniquement (section 2). Rien dans le code d'Anna ou d'Isa.
7. **Signaler la sur-ingénierie** : si une tâche de spectacle est demandée alors qu'un P0 du jalon courant n'est pas fait, Claude le dit avant de commencer.

Vocabulaire : un **palier** (0 à 4) est une étape du plan ; un **niveau de qualité** (ultra, haute, basse, repli) est un réglage du rendu 3D. Les deux mots ne sont jamais mélangés.

---

## 1. Le projet en une page

**Sujet** (cahier des charges §1) : une plateforme où l'utilisateur d'une PME dépose ses documents (TXT, PDF texte, DOCX) et les interroge en langage naturel. La réponse est construite à partir de ses documents, pas des connaissances générales du modèle ; elle affiche ses sources ; l'outil sait dire qu'il ne trouve pas.

**Imposé** : Debian 13, Apache 2, PHP à jour, MariaDB, HTTPS, responsive, Git, script SQL de création, notice d'installation, guide utilisateur, code commenté.

### 1.1 Barème et apport de la partie A

| Critère | Points | Ce que A apporte |
|---|---|---|
| Qualité du code | 10 | code A lisible, commenté, testé, formaté |
| Base de données | 5 | rien (B), sauf les requêtes sur `users` des comptes |
| Ergonomie / UX | 5 | tout : parcours, retours d'erreur, états vides, chargements |
| Responsive | 5 | tout |
| Sécurité | 10 | comptes, CSRF, XSS, droits par action, en-têtes, HTTPS |
| Gestion documentaire | 10 | écrans de dépôt, liste, édition des métadonnées, suppression |
| IA | 10 | affichage de la réponse et des erreurs, sans message technique |
| RAG | 10 | visualisation des sources, du top-K, des distances, de « introuvable » |
| Administration | 5 | toutes les pages d'administration |
| API REST | 5 | écran de gestion des jetons API (création, révocation) |
| Soutenance | 5 | scénario, démo, vidéo de secours |
| Aller au-delà | 10 | la couche « Le Prisme », tests automatisés, 2FA si le temps le permet |
| Évaluation par les autres groupes | 10 | effet de la démo |

### 1.2 Jalons du prof pour A (slide 7)

| Jalon | Ce qui est attendu de A |
|---|---|
| H0 → H1 Cadrer | créer le dépôt Git, lancer le site en HTTPS, préparer les comptes de test Alice et Bruno |
| H1 → H5 Relier les briques | relier connexion, dépôt TXT et chat ; afficher la réponse et sa référence dans le navigateur |
| H5 → H9 Isoler les données | finaliser les comptes et la gestion documentaire ; vérifier les droits sur chaque action |
| H9 → H12 Compléter le service | relier quota, achat simulé et factures à l'interface ; terminer l'espace administrateur |
| H12 → H15 Livrer et démontrer | tester une installation neuve avec la notice ; vérifier le parcours web et le guide utilisateur |

À chaque jalon : fusionner les travaux, tester sur la même version, montrer une preuve tirée de l'application.

---

## 2. Périmètre de A et frontières avec B et C

### 2.1 Règle de découpage

- **A** écrit les pages et des **contrôleurs minces** : session, CSRF, validation des champs, appel d'UNE fonction de B ou de C, rendu HTML ou JSON. A possède aussi les **comptes** (table `users` côté logique), l'**interface**, la **couche 3D et animation**, l'**infra du site** (HTTPS, vhost), la **notice** et le **guide utilisateur**.
- **B** (Anna) fournit les fonctions sur les documents, les passages, les vecteurs, la recherche, et l'API REST Bearer. Elle possède le schéma SQL.
- **C** (Isa) fournit les fonctions sur le LLM, la génération, les coûts, les quotas, les crédits, le paiement simulé, les factures, les statistiques et les journaux.
- Si une logique de B ou de C manque, **A ne la recopie pas** : il écrit une demande (`/demande`) et code un repli visuel ou fonctionnel dans son périmètre.

### 2.2 Qui fait quoi, fonctionnalité par fonctionnalité

| Fonctionnalité (cahier) | A : pages et interface | B : Anna | C : Isa |
|---|---|---|---|
| Comptes (§5) | tout : formulaires, sessions, hachage, jetons d'e-mail, envoi des e-mails | colonnes de `users` (schéma) | `log_action()` |
| Documents (§6) | pages liste, dépôt, édition, suppression ; point d'entrée web du dépôt | `handle_upload()`, `ingest_document()`, `list_documents()`, `update_document()`, `delete_document()` | journal dépôt et suppression |
| Chat et RAG (§7, §8, §13) | page de discussion, flux SSE, affichage réponse, sources, distances | `search()`, `search_question()` | `chat_answer()` : question, passages, LLM, coûts |
| Erreurs IA (§11) | messages humains, états visuels | | codes d'erreur normalisés |
| Coûts IA (§12) | pages d'administration des coûts | | traçage par requête |
| Administration (§14) | toutes les pages | fonctions admin sur les documents | statistiques, coûts, journaux |
| Journaux (§15) | appels `log_action()` dans les contrôleurs A | appels dans l'API | `log_action()`, table `logs` |
| E-commerce, factures (§16, §17) | pages crédits, achat, historique, téléchargement des factures | | offres, paiement simulé, crédits, PDF, XML |
| API REST (§18) | page « Jetons API » du profil | `public/api.php`, jetons | |
| Sécurité (§19) | tout ce qui passe par les pages A | ses requêtes | ses requêtes |
| HTTPS, notice, guide | tout | script SQL | |

Les fichiers de chacun sont listés dans `.claude/ownership.json`. Le hook `guard-ownership` empêche Claude d'écrire dans ceux de B et C.

---

## 3. Concept et direction artistique : « Le Prisme »

### 3.1 L'idée

Un prisme de lumière décompose les documents en lumière. Chaque passage devient une étoile ; chaque document, une constellation. Une question se condense en sonde ; une onde part de la sonde et colore les étoiles selon leur vraie distance à la question ; les K passages les plus proches s'allument ; des fils de lumière les portent vers le prisme, qui recompose la réponse.

La métaphore n'est pas décorative : c'est exactement le pipeline RAG imposé (§8), rendu visible. C'est l'argument de soutenance : **le spectacle explique le RAG**.

| Étape RAG (§8) | Image à l'écran |
|---|---|
| extraction du texte | la feuille traverse le prisme |
| découpage en chunks | la feuille se fend en bandes de lumière, une par passage |
| embeddings et stockage | chaque bande devient une étoile qui rejoint la constellation de son document |
| embedding de la question | les lettres de la question se condensent en sonde |
| recherche des plus proches | onde de choc, couleurs selon la distance réelle, K étoiles s'allument, échos sur le cadran des distances |
| envoi des seuls passages pertinents | fils de lumière vers une capsule (le prompt), qui rejoint le prisme |
| génération | le prisme recompose la lumière, la réponse s'écrit, chaque citation reste reliée à son étoile |
| « introuvable » | l'onde passe, aucun écho ne franchit l'anneau du seuil, la sonde vire au bleu froid |

Disposition par défaut de la galaxie : **un anneau partagé entre les documents** (un segment par document, ses étoiles dans l'ordre du texte, §4.6). Elle ne dépend de personne et explique le découpage. La **carte sémantique** (positions calculées à partir des vecteurs) est un bonus du palier 4, possible seulement si B fournit les coordonnées (voir CONTRACTS R-B-09). Les textes de la page d'accueil ne prétendent jamais que les étoiles sont « placées par le sens » si la carte sémantique n'existe pas.

À éviter : la composition plate et frontale « faisceau blanc, triangle, arc-en-ciel sur fond noir », trop connue (pochette d'album). Notre prisme est un objet 3D vu en perspective, au milieu d'étoiles.

**Facture du monde (refonte de décembre 2026, direction « Prisme de lumière chaude »).** Tout le monde 3D est fait de particules fines et nettes, sans verre ni modèle importé : la beauté vient de la densité, de la répartition et d'une seule lumière, pas de la taille des points. Un seul objet héros, simple et grand.

- **Particules** : 1 à 2,5 px à l'écran (rapport de pixels compris), disque net au bord à peine adouci, faible éclat par grain, mélange additif, un seul appel de dessin par objet.
- **Lumière** (`world/light.js`, `shaders/chunks/warm-light.glsl`) : une seule lumière directionnelle, fixée dans le repère de la caméra (du haut à gauche et un peu de face), donc la même composition sur toutes les pages ; chaque grain a une normale (direction depuis le centre de l'orbe, ou normale de la surface du prisme) : diffus légèrement enveloppé, rehaut sur le bord éclairé, reflet large et discret ; le côté ombre tombe presque au noir. La couleur suit une rampe chaude unique : crème `#FFF3DD` (bord éclairé), or, ambre, orange profond, braise.
- **Orbe héros** (`Galaxy`) : coquille très fine de 68 000 grains en haute (24 000 en basse, 100 000 en ultra), grains de moins d'un pixel CSS, centrée dans la zone de la scène, qui occupe environ la moitié de la hauteur de la zone. Face arrière presque éteinte (l'orbe paraît plein), face avant légère, silhouette éclairée faite d'un liseré crème dense et fin, du haut jusqu'en bas à gauche ; terminateur franc, côté ombre noir à part quelques braises. Halo de 4 000 grains clairsemés autour, très faibles, qui respirent lentement. Rotation lente de l'ensemble autour de l'axe de l'anneau (immobile en mouvement réduit). Au survol (hors interface et hors carte), les grains de décor proches du pointeur s'écartent puis reviennent avec un ressort ; rien en mouvement réduit ni en basse.
- **Anneau des documents** : une grande ceinture inclinée de la sphère elle-même, posée sur sa surface (à peine gonflée) et doucement ondulante, traverse l'orbe en diagonale comme un courant : vue de l'accueil, elle passe devant le prisme par le bas puis derrière lui par le haut, sa moitié arrière plus sombre ; chaque document en occupe un segment (§4.6). Ses étoiles réelles (une par passage) sont des points nets de 2 px, un peu plus brillants que le décor, avec une légère teinte de type (pdf ambre, docx violet, txt turquoise ; plus discrète dans une très grande galaxie). 4 000 grains de décor chauds, plus brillants et plus épars que ceux de l'orbe, donnent à la ceinture la matière d'un courant ; ils glissent lentement le long de l'anneau en suivant son ondulation. Ce qui passe derrière l'orbe (moitié arrière de la ceinture, halo) est voilé par lui. Règle : seules les étoiles teintées sont des données ; leur nombre est exactement celui des passages affichés ; orbe, bande et halo ne sont jamais comptés.
- **Prisme de lumière** : au centre de l'orbe, à l'intérieur (la ceinture passe devant lui, son éclat reste sous celui du liseré de l'orbe), plus petit (échelle 0,62) et lumineux ; 26 000 grains en haute (10 000 en basse, 38 000 en ultra) tirés sur la surface d'un prisme triangulaire aux arêtes arrondies, avec des arêtes renforcées. Même lumière et même rampe que l'orbe (crème et or côté éclairé, ambre et orange côté ombre), avec une part de lumière propre dans l'ombre ; la forme reste dessinée par la densité (silhouette et arêtes vues de profil). Quelques grains épars de la silhouette prennent une teinte de feu (rappel de la décomposition de la lumière). Un faisceau intérieur ténu monte doucement ; le prisme respire (bruit lent, quelques pixels). Pointeur : comme l'orbe. États : réflexion (scintillement, léger tourbillon), réponse (lumière crème doré qui monte de l'intérieur), alerte (teinte rouge, frémissement, 3 battements par seconde au plus). Panne : les grains partent par éclats (cellules de Voronoï) puis reviennent exactement en place.
- **Couleurs réservées** : plus aucun bleu-vert dans le décor. Le bleu froid `--c-cold` ne sert qu'à l'état « introuvable » (M7 : sonde, échos) et le rouge `--c-alert` qu'à la panne (M9). Pendant une question (M5), les étoiles au-delà du seuil deviennent un gris ardoise terne ; les K étoiles allumées ressortent en blanc chaud.
- **Entrée** : à la première apparition du monde, les particules convergent vers leur place en 1,4 s (immédiat en mouvement réduit).
- **Post-traitement sobre** : bloom chaud léger et seuillé (seuls les grains les plus lumineux : bord éclairé de l'orbe, arêtes du prisme, top-K), aucun grain, aucune vignette, aucune aberration au repos (le brouillage est réservé à la panne M9), tone mapping linéaire ; fond `#05060A`.

### 3.2 Palette

Thème sombre unique, contrastes vérifiés (texte ≥ 4,5:1).

| Jeton CSS | Valeur | Usage |
|---|---|---|
| `--c-void` | `#05060A` | fond du monde et de la page |
| `--c-surface` | `#0C0F16` | panneaux |
| `--c-surface-2` | `#131826` | panneaux survolés, champs |
| `--c-line` | `#1F2636` | bordures, séparateurs |
| `--c-text` | `#E9EDF5` | texte principal |
| `--c-text-dim` | `#8D96A8` | texte secondaire |
| `--c-answer` | `#FFF3DD` | lumière de la réponse (blanc chaud) |
| `--c-pdf` | `#FFB547` | documents PDF (ambre) |
| `--c-docx` | `#9C7BFF` | documents DOCX (violet) |
| `--c-txt` | `#3FE0CF` | documents TXT (turquoise) |
| `--c-alert` | `#FF4D5E` | panne, erreurs |
| `--c-cold` | `#6FA8FF` | « introuvable » (bleu froid) |
| `--c-focus` | `#FFE08A` | anneau de focus clavier |

Les couleurs de type ne portent jamais seules l'information : chaque type a aussi une étiquette et une icône.

Palette du monde 3D (rampe chaude unique, `front/src/world/light.js`) : le décor (orbe, bande, halo) et le prisme ne prennent que ces teintes, selon la lumière qu'ils reçoivent. Les étoiles gardent une légère teinte de type (pdf d'un ambre plus saturé `#FF9418`, docx et txt de la palette ci-dessus).

| Rôle | Valeur |
|---|---|
| pleine lumière, bord éclairé | `#FFF3DD` (crème, `--c-answer`) |
| lumière | `#FFC56E` (or) |
| demi-teinte | `#FF8A2A` (ambre) |
| terminateur, ombre éclairée | `#C2410C` (orange profond) |
| ombre | `#2A0B03` (braise, presque noir) |
| étoile au-delà du seuil (M5) | `#7D8699` (gris ardoise terne) |

### 3.3 Typographie

- Titres et grands chiffres : **Instrument Serif** (contraste élégant avec le reste technique).
- Interface : **Inter** (variable).
- Distances, codes, jetons : **JetBrains Mono** (variable).

Polices auto-hébergées via les paquets `@fontsource` (pas de CDN : la CSP n'autorise que `'self'`). Si un paquet n'existe pas sous ce nom, prendre l'équivalent libre (licence OFL) le plus proche et le noter.

### 3.4 Mouvement

- Durées : interface 150 à 250 ms ; transitions 400 à 700 ms ; séquences 1,2 à 4 s.
- Courbes nommées (CustomEase), définies une fois dans `front/src/sequences/eases.js` :
  - `prism.out` : décélération longue, matière lourde ;
  - `light.snap` : départ sec, arrivée nette ;
  - `drift` : sinusoïde lente pour l'ambiance.
- Tout est interruptible : une nouvelle action annule proprement la séquence en cours.
- **La mise en scène ne retarde jamais une information de plus de 800 ms** par rapport à son arrivée du serveur.
- Une seule chose spectaculaire à la fois. L'interface reste lisible pendant les séquences.
- Pas plus de 3 flashs par seconde (WCAG 2.3.1), y compris dans la séquence de panne.

### 3.5 Son

- Désactivé par défaut. Bouton « Son » dans l'en-tête, choix mémorisé (localStorage).
- Sons courts et graves : nappe d'ambiance (boucle), envoi de la sonde, onde de choc, allumage des étoiles (cliquetis cristallins), dissolution du papier, fracture de verre, recomposition.
- Un sprite Howler, ≤ 1,5 Mo au total. Les sons sont créés pour le projet (synthèse par `assets/audio/build-sounds.sh`), donc sans licence tierce ; ils sont listés dans `assets/LICENCES.md`.

---

## 4. Architecture technique de la partie A

### 4.1 Vue d'ensemble

```
NAVIGATEUR
  Couche 1  Monde 3D (Three.js)      canvas #world, HORS de #page, persiste entre les pages
            World, Galaxy, Prism, Probe, Shockwave, Threads, PaperSheet, PdfPage, Labels
                 ▲ réagit uniquement aux événements tekkos:* ; ne parle jamais au serveur
  Couche 3  Chorégraphie (GSAP)      séquences m01..m10 : timelines en pause, étiquetées,
                                     qui animent l'UI et le monde par leurs API publiques
                 ▲
  Bus       CustomEvent tekkos:* sur window   (liste : CONTRACTS §6)
                 ▲ émet
  Couche 2  Interface HTML           PHP + htmx (hx-boost) + Basecoat + Tailwind, dans #page
            fonctionne seule, sans JS de mise en scène
  Pont      bridge/ : sse.js (flux du chat), data.js (étoiles), pages.js (cycle de vie)
                 │ HTTPS : pages, formulaires, JSON, SSE
SERVEUR (Apache 2 + PHP 8.4)
  public/*.php (A, contrôleurs minces) ──> src/web/* (A : session, CSRF, vues, en-têtes)
        ├──> fonctions B (documents, passages, recherche) ──> MariaDB 11.8 (VECTOR(1024))
        └──> fonctions C (LLM, coûts, crédits, factures, journaux) ──> fournisseurs IA
```

### 4.2 Arborescence cible

```
tekkos/
├── public/                     DocumentRoot Apache : le seul dossier exposé
│   ├── index.php               A  accueil (M2) ou redirection vers le tableau de bord
│   ├── login.php logout.php register.php verify.php forgot.php reset.php
│   ├── profile.php tokens.php  A  profil, mot de passe, e-mail, jetons API
│   ├── dashboard.php           A  tableau de bord
│   ├── documents.php           A  liste, édition, suppression (+ formulaire de dépôt classique)
│   ├── upload.php              A  dépôt en XHR (JSON), appelle handle_upload() et ingest_document()
│   ├── chat.php                A  discussion (POST classique = repli sans JS)
│   ├── chat_stream.php         A  flux SSE, appelle chat_answer() de C
│   ├── source.php file.php     A  passage (JSON) et fichier original, après contrôle des droits
│   ├── galaxy.php galaxy_data.php   A  carte (M10) et données des étoiles (JSON)
│   ├── credits.php purchases.php invoice.php   A  crédits, achats, factures (via C)
│   ├── admin/                  A  index, users, documents, costs, logs, status
│   ├── fx-lab.php              A  banc d'essai des séquences : 404 si APP_ENV ≠ local
│   ├── api.php                 B  API REST Bearer
│   └── build/                  généré par Vite (non versionné)
├── src/
│   ├── web/                    A  bootstrap, session, csrf, auth, view, validate, mail,
│   │                              headers, errors, vite, flash, sse, format
│   ├── db.php embed.php extract.php documents.php search.php api_auth.php   B
│   └── ai/ …                   C  (noms à confirmer avec Isa)
├── templates/                  A  layout.php, partials/, pages/, emails/
├── front/
│   ├── src/
│   │   ├── main.js             entrée : styles, bus, htmx, contrôleurs de page, niveau de qualité,
│   │   │                       chargement différé du monde
│   │   ├── boot/               quality.js (détection et gouverneur), flags.js (paramètres d'URL), debug.js
│   │   ├── bridge/             events.js, sse.js, data.js, pages.js
│   │   ├── ui/                 chat.js, citations.js, upload.js, dial.js (cadran), toasts.js,
│   │   │                       forms.js, sound-toggle.js, quality-toggle.js
│   │   ├── world/              World.js, loop.js, quality.js, assets.js, camera-rig.js,
│   │   │                       postfx.js, rng.js, layout.js (anneau), light.js
│   │   ├── objects/            Prism, Galaxy, Probe, Shockwave, Threads, Capsule, PaperSheet,
│   │   │                       PdfPage, ThresholdRing, LogoStars, Labels
│   │   ├── shaders/            *.vert.glsl, *.frag.glsl, chunks/*.glsl
│   │   ├── sequences/          eases.js, index.js, m01-ouverture.js … m10-carte-finale.js
│   │   ├── audio/              sound.js
│   │   ├── lab/                fx-lab.js, presets.js, fixtures/*.json
│   │   └── styles/             app.css, tokens.css
│   └── public/                 assets servis tels quels : models/, hdri/, audio/, video/, img/
├── assets/                     sources : blender/*.blend, export/ (non versionné), LICENCES.md
├── bin/create-user.php         A  création de comptes en ligne de commande (admin compris)
├── infra/                      A  apache/, php/, dev/ (Docker), checks/, deploy.sh, MIGRATION-SERVEUR.md
├── sql/                        B
├── storage/                    fichiers déposés : hors public, non versionné
├── tests/                      e2e/ (Playwright), front/ (Vitest), web/ (PHP)
├── docs/
└── vite.config.js  package.json  composer.json  .env.example
```

### 4.3 Pile technique et raisons

| Outil | Rôle | Pourquoi | Écarté |
|---|---|---|---|
| Vite 8 | build, rechargement à chaud, manifest | indispensable dès qu'on a three, des shaders et des modules | pas de build : impossible avec les shaders et le découpage du code |
| Tailwind CSS 4.3 (plugin Vite) | utilitaires CSS | rapide, cohérent avec Basecoat | |
| Basecoat 1.4 | composants façon shadcn en HTML/CSS (+ petit JS), thème recalé sur la palette (`html.dark`) | beaux composants sans React | React : double routage avec PHP, hors sujet |
| htmx 2.0.11 (épinglé `^2.0.11` ; htmx 4 est sur le tag `next`) | navigation `hx-boost`, formulaires progressifs | garde le canvas vivant entre les pages sans SPA | SPA : complexité inutile |
| Three.js 0.187 (épinglé `~0.187.0` : pair de postprocessing) | monde 3D | référence, écosystème | renderer WebGPU : compatibilité et postprocessing |
| postprocessing 6.39 (pmndrs) | bloom léger et seuillé ; aberration chromatique et grain réservés au brouillage de la panne (M9) ; tone mapping linéaire | qualité et performances, tampons HalfFloat pour l'accumulation additive des particules | EffectComposer de three : moins efficace ; SMAA et vignette : retirés (ils adoucissaient les grains d'un pixel) |
| troika-three-text | texte net en 3D (SDF), en `configureTextBuilder({ useWorker: false })` avec une police `.woff` auto-hébergée | lisible à toute distance ; le worker de troika est bloqué par la CSP stricte | |
| GSAP 3 (plugins gratuits inclus) | timelines, ScrollTrigger, SplitText, Flip, MorphSVG, CustomEase, DrawSVG | timelines imbriquées et étiquetées, pilotables depuis la boucle de rendu | Motion : SplitText payant (Motion+), moins adapté aux timelines imbriquées |
| Lenis | défilement lissé | synchronisé avec ScrollTrigger sur le ticker de GSAP | |
| pdfjs-dist 6 | page source rendue en texture (M6), `useWasm: false`, worker servi par notre domaine | chargé seulement quand on ouvre une source | |
| Howler | sons | sprites, sourdine, compatibilité | |
| vite-plugin-glsl | import des shaders avec `#include` | shaders lisibles | |
| @gltf-transform/cli | optimisation des GLB éventuels (logo 3D A3) : quantification (`KHR_mesh_quantization`) et textures WebP, sans meshopt ni draco | assets légers sans WebAssembly (la CSP stricte ne l'autorise pas) | meshopt, draco : exigent `'wasm-unsafe-eval'` |

Prisme et galaxie sont entièrement procéduraux (particules, `front/src/objects/prism-sampling.js` et `world/layout.js`) : ni GLB de prisme, ni HDRI, ni transmission. Le prisme de verre (asset A1) et ses éclats (A2) ne sont plus nécessaires.
| lil-gui, stats-gl | réglages et mesures (dev seulement) | | |
| PHPMailer (ajouté au prompt 03c, dépendance Composer partagée signalée) | envoi des e-mails (SMTP) | Mailpit en local, serveur de prod ensuite | `mail()` seul : impossible à tester en local proprement |
| Playwright, @axe-core/playwright, Vitest, ESLint, Prettier, Pint | tests et qualité | | |

**Décision : pas d'Alpine.js.** Avec Basecoat et htmx il servirait très peu, et sa version standard exige `unsafe-eval` dans la CSP. Si un composant le justifie plus tard, utiliser sa version CSP (`@alpinejs/csp`).

### 4.4 PHP côté A

- **Une page = un fichier** `public/x.php`, toujours dans cet ordre :
  1. `require_once __DIR__ . '/../src/web/bootstrap.php';`
  2. garde d'accès : `require_login()` ou `require_admin()` ;
  3. si POST : `csrf_check()`, validation, appel d'une fonction (A, B ou C), `log_action()`, redirection (motif POST, redirection, GET) avec message flash ;
  4. sinon : `render('pages/x', [...])`.
- **bootstrap.php** : `declare(strict_types=1)`, lecture de la config via `env()` d'Anna, fuseau `Europe/Paris`, gestionnaire d'exceptions (page 500 humaine, détail dans `error_log`), session, en-têtes, chargement des fonctions B et C utilisées (`require_once` conditionnel : si un fichier de C n'existe pas encore, la page affiche un état « bientôt disponible » au lieu d'une erreur fatale).
- **Vues** : `render(string $template, array $data = [], string $layout = 'layout')`, `e()` pour tout affichage, `json_script(string $id, mixed $data)` pour passer des données au JS (`JSON_HEX_TAG | JSON_HEX_AMP | JSON_HEX_APOS | JSON_HEX_QUOT`).
- **Session** : nom `tekkos`, cookie `Secure` (hors local), `HttpOnly`, `SameSite=Lax`, `use_strict_mode`, `session_regenerate_id(true)` à la connexion et au changement de mot de passe, expiration d'inactivité de 2 h.
- **CSRF** : jeton par session (`bin2hex(random_bytes(32))`), champ caché `_csrf` et en-tête `X-CSRF-Token` (htmx et fetch), comparaison `hash_equals`, réponse 419 humaine.
- **Comptes** : `password_hash(PASSWORD_DEFAULT)`, `password_needs_rehash`. Jetons d'e-mail (validation, réinitialisation) : 32 octets aléatoires envoyés par e-mail, seul leur `hash('sha256')` est stocké (les colonnes existantes font 64 caractères), expiration, usage unique. Messages neutres pour ne pas révéler si une adresse existe (mot de passe oublié, inscription). Limitation des tentatives de connexion.
- **E-mails** : `send_mail(string $to, string $subject, string $html, string $text)` avec PHPMailer, transport SMTP configuré par `.env` (Mailpit en local, serveur de la prod ensuite). Gabarits dans `templates/emails/`.
- **En-têtes** (`headers.php`) : CSP (4.7), `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy: camera=(), microphone=(), geolocation=()`, `frame-ancestors 'none'`. HSTS est posé par Apache.
- **Erreurs** : jamais de message d'exception à l'écran ; les codes de B et C sont traduits par `human_error($code)` (table CONTRACTS §7).
- **Vite** : `vite_tags('front/src/main.js')` lit `public/build/.vite/manifest.json` ; en local, si `VITE_DEV_SERVER` est défini, pointe vers le serveur Vite.
- **SSE** (`src/web/sse.php`) : en-têtes, désactivation des tampons, `session_write_close()` avant le travail long (sinon la session bloque les autres requêtes de l'utilisateur), battement `: ping` toutes les 15 s, durée maximale 90 s.

### 4.5 Front : cycle de vie

- **Point d'entrée** `main.js` : styles, bus, configuration htmx, contrôleurs de page, détection du niveau de qualité. Si le niveau n'est pas « repli », le monde est importé dynamiquement après le premier affichage (`requestIdleCallback`, ou `setTimeout` en repli), puis émet `tekkos:world-ready`.
- **Mise en page** : `<canvas id="world">` est **hors** de `<div id="app" hx-history-elt>`, qui contient `<div id="page" data-page data-csrf>`. L'en-tête, les messages flash et le pied de page sont **dans** `#page` (sinon ils restent figés après une connexion). Sans `hx-history-elt`, htmx capture et restaure `body` à l'historique et remplacerait le canvas vivant par une copie vide.
- **Navigation** : `<body hx-boost="true" hx-target="#page" hx-select="#page" hx-swap="outerHTML">`. `bridge/pages.js` écoute `htmx:afterSettle` et `htmx:historyRestore` (les deux sont émis pour une restauration : le montage est **idempotent**, il compare l'élément `#page` courant au dernier monté). Il lit `data-page` sur `#page`, démonte le contrôleur précédent (son `gsap.context()` est `revert()`), monte le suivant, appelle `ScrollTrigger.refresh()`, place le focus sur le `h1` de la nouvelle page et émet `tekkos:navigate`. Après une restauration, `basecoat.initAll({ force: true })`.
- **Configuration htmx** (balise meta `htmx-config`) : `allowEval: false`, `includeIndicatorStyles: false`, `selfRequestsOnly: true`, `historyRestoreAsHxRequest: false`, et un `responseHandling` qui **échange** les pages d'erreur 403, 404, 419, 422, 429 et 500 (par défaut htmx n'échange pas les 4xx et 5xx : la page humaine ne s'afficherait pas). Le jeton CSRF est ajouté à chaque requête dans `htmx:configRequest`. Les pages sensibles (documents, chat, crédits, jetons) portent `hx-history="false"` : le cache d'historique de htmx (`sessionStorage`) ne doit pas garder de données privées.
- **Basecoat et CSP** : pas de `onclick` en ligne ; les dialogues s'ouvrent par des écouteurs délégués (`data-dialog-open="id"`) dans `ui/`.
- **Niveaux de qualité** (`boot/quality.js`) :
  1. `?quality=ultra|haute|basse|repli` dans l'URL, sinon le choix mémorisé (menu « Effets » du pied de page) ;
  2. pas de WebGL2, ou rendu logiciel (SwiftShader, llvmpipe) : **repli** ;
  3. écran tactile et largeur < 900 px, ou ≤ 4 cœurs, ou ≤ 4 Go de mémoire annoncée : **basse** ;
  4. GPU dédié ou puce Apple de gamme Pro, Max, Ultra : **ultra** ; sinon **haute** ;
  5. gouverneur : après `world-ready`, si la médiane du temps d'image dépasse 22 ms sur 2 s, descendre d'un niveau (2 fois au plus par session, jamais de remontée automatique).
- **Mouvement réduit** : indépendant du niveau. Avec `prefers-reduced-motion: reduce` : pas de vol de caméra (fondus ≤ 200 ms), pas de défilement scrubé, galaxie immobile, onde remplacée par un changement de couleur direct. Les informations restent toutes affichées.
- **API de debug** (local seulement) : `window.__tekkos = { quality, setQuality, play(id, opts), seek(id, label), stats(), info() }`. `?debug` affiche stats-gl et lil-gui.
- **fx-lab** : `/fx-lab.php?play=m05&seed=1&quality=haute&data=demo&t=2.4&freeze=1` charge le monde avec un jeu de données de démonstration (`front/src/lab/fixtures/`), joue la séquence, ou la fige au temps `t` (boucle de rendu arrêtée, une seule image rendue) pour les captures Playwright. Tirages aléatoires semés (`rng.js`, mulberry32). Répond 404 si `APP_ENV ≠ local`.

### 4.6 Données qui alimentent le monde

- **Étoiles** : `bridge/data.js` appelle `GET /galaxy_data.php` et émet `tekkos:galaxy`. Le point d'entrée A s'appuie sur `list_chunk_refs()` de B (CONTRACTS R-B-01) ; si la fonction n'existe pas encore, il renvoie la liste des documents sans étoiles et l'anneau garde des segments vides (annoncés comme tels).
- **Disposition « anneau »** (`world/layout.js`, déterministe) : un orbe héros de rayon 2,9 centré sur le prisme, parcouru par une ceinture inclinée posée sur sa surface : grand cercle de rayon 2,93 (1 % au-dessus de l'orbe), dont la ligne médiane ondule doucement en travers (3 ondulations par tour, amplitude 0,09) ; chaque point de la ceinture est à la distance voulue du centre, elle épouse donc la courbure. Inclinaison fixe : vu de l'accueil, un courant en diagonale qui monte vers la droite, passe devant le prisme par le bas et derrière lui par le haut. Les documents, triés par id, se partagent l'anneau : chacun occupe un segment de longueur proportionnelle à (n + 1), n étant son nombre réel de passages, avec un petit espace égal entre deux documents (au plus 30 % du tour en tout). Ses étoiles suivent l'ordre de `position` le long du segment, avec un léger étalement semé par `chunk_id` (en travers de la ceinture, en épaisseur, un peu le long) ; la ceinture s'élargit un peu au-delà de 1 500 passages (√(total / 1 500), au plus 1,6). Le centre d'un document est le milieu de son segment, sur la ligne médiane (noms de la carte, mise en avant, `getDocumentCenter`). Un nouveau document (id plus grand) prend le dernier segment ; les autres se resserrent : leurs étoiles glissent le long de l'anneau en 1,2 s (immédiat en mouvement réduit), jamais par un saut. Orbe, ceinture de décor et halo sont tirés une fois par niveau avec des graines fixes (décor, jamais comptés). Sur grand écran, un voile atténue le décor sous la zone de lecture, jamais les étoiles allumées. Mêmes positions à chaque visite pour les mêmes données.
- **Question** : `bridge/sse.js` transforme le flux SSE en événements (`tekkos:retrieval`, `tekkos:token`, `tekkos:answer-done`, `tekkos:notfound`, `tekkos:incident`, `tekkos:error`).
- **Distances pour toute la galaxie** : l'événement `retrieval` peut contenir `field`, la liste `[chunk_id, distance]` des 500 passages les plus proches (CONTRACTS C-01). Les étoiles absentes de `field` sont traitées comme lointaines. Sans `field`, seules les K étoiles du top sont colorées.

### 4.7 Sécurité propre au front

- **CSP en production** :
  `default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data: blob:; font-src 'self'; connect-src 'self'; media-src 'self' blob:; worker-src 'self' blob:; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'; upgrade-insecure-requests`.
  GSAP modifie les styles par le CSSOM, ce que la CSP autorise. En local avec le serveur Vite, la CSP est assouplie (origines de Vite, `'unsafe-inline'` pour les styles injectés). **Avant chaque fusion, tester le site construit (`npm run build`, sans `VITE_DEV_SERVER`) avec la CSP stricte.**
- **Texte non fiable** : le texte des passages (venu des documents déposés) et celui de la réponse du modèle sont toujours insérés avec `textContent` ou des nœuds construits, jamais `innerHTML`. Les marqueurs `[n]` deviennent des boutons construits en DOM.
- **PDF.js 6** : l'option `isEvalSupported` n'existe plus dans cette version (le worker n'évalue plus de code). Les contrôles sont : `useWasm: false` (pas de WebAssembly, donc pas de `'wasm-unsafe-eval'`) et worker servi par notre domaine (`?url` de Vite, `worker-src 'self'`).
- **Pas de WebAssembly** : la CSP ne contient pas `'wasm-unsafe-eval'`. Donc pas de meshopt ni de draco ; les GLB sont quantifiés (`KHR_mesh_quantization`) avec des textures WebP.
- **troika** : `configureTextBuilder({ useWorker: false })` avant le premier `Text` (son worker réévalue du code, la CSP le bloque), police auto-hébergée `.woff` (le `.woff2` n'est pas géré), aucun téléchargement de polices de secours (`connect-src 'self'`) : les caractères absents de la police s'affichent par un repli HTML. `blob:` dans `worker-src` ne sert plus à troika ni à PDF.js.
- **Fichiers** : `file.php` sert le fichier après contrôle du propriétaire, avec le type MIME de la base (pas l'extension), `X-Content-Type-Options: nosniff`, `Cache-Control: private`.
- **Requêtes coûteuses** : le chat passe par POST avec CSRF (pas d'EventSource en GET, qui permettrait de déclencher des appels payants depuis un lien).

### 4.8 Budgets de performance (niveau haute, portable avec GPU intégré récent)

| Mesure | Budget |
|---|---|
| Images par seconde | 60 visé, jamais sous 45 en continu (sinon le gouverneur baisse le niveau) |
| Appels de dessin par image | ≤ 60, hors post-traitement |
| Triangles | ≤ 300 000 |
| Étoiles | ≤ 20 000 en un seul appel de dessin (au-delà : échantillonnage annoncé) |
| Résolution | DPR ≤ 2 (ultra), 1,5 (haute), 1 (basse) |
| Transmission (verre) | aucune : le prisme est fait de particules |
| Particules | haute : orbe 68 000 grains + ceinture 4 000 + halo 4 000 + étoiles (≈ 1 500 avec les exemples, 20 000 au plus) en un seul appel de dessin, prisme 26 000 en un autre ; environ 104 000 points avec les 20 documents d'exemple ; basse : environ 40 % (orbe 24 000, prisme 10 000) ; ultra : environ une fois et demie (orbe 100 000, prisme 38 000). Grains de 1 à 1,7 px : le coût est dans les sommets, pas dans le remplissage |
| Mémoire GPU des textures | ≤ 64 Mo |
| JS de l'interface (gzip) | ≤ 120 Ko avant le monde |
| JS du monde (gzip) | ≤ 600 Ko, PDF.js chargé à la demande |
| Modèles 3D | ≤ 3 Mo cumulés |
| Premier affichage | LCP ≤ 2,5 s ; la 3D ne retarde jamais l'HTML |
| Shaders | compilés avant la première séquence (`renderer.compileAsync(scene, camera)`) pour éviter les saccades |

---

## 5. Palier 0 : le socle obligatoire de A

Estimation : 15 à 20 h (révisée : l'inventaire complet comprend comptes, administration, achats, jetons, notice et guide). Prompts : 02, 03a à 03e.

| Id | Tâche | Jalon | Cahier | Prompt |
|---|---|---|---|---|
| P0-01 | Prod en HTTPS, vhost propre, script de déploiement | H1 | §3, §19 | 02 |
| P0-02 | Environnement local Docker identique à la prod (+ Mailpit) | H1 | | 02 |
| P0-03 | Socle PHP A, outillage front, gabarit, styles | H5 | | 03a |
| P0-04 | Connexion, déconnexion, limitation des tentatives | H5 | §5, §15 | 03a |
| P0-05 | Comptes de test Alice et Bruno vérifiés, compte admin, `bin/create-user.php` | H1 | | 03a |
| P0-06 | Documents : liste, dépôt (TXT puis PDF et DOCX), édition, suppression | H5 puis H9 | §6 | 03b |
| P0-07 | Chat de base (sans streaming) : réponse, sources, « introuvable », erreurs | H5 | §7, §11, §13 | 03b |
| P0-08 | Inscription et validation par e-mail | H9 | §5 | 03c |
| P0-09 | Mot de passe oublié et réinitialisation | H9 | §5 | 03c |
| P0-10 | Profil : identité, changement d'e-mail (revalidation), changement de mot de passe | H9 | §5 | 03c |
| P0-11 | Jetons API : créer (affiché une fois), lister, révoquer | H12 | §18 | 03c |
| P0-12 | Droits sur chaque action : suite de tests Alice contre Bruno | H9 | §2, §19 | 03c |
| P0-13 | Crédits, offres, achat simulé, historique, factures PDF et XML | H12 | §16, §17 | 03d |
| P0-14 | Administration : utilisateurs, documents, statistiques, coûts IA, journaux | H12 | §12, §14, §15 | 03d |
| P0-15 | Pages d'erreur 403, 404, 419, 429, 500 et messages humains | H5 puis H15 | §5, §11 | 03a, 03e |
| P0-16 | Responsive et accessibilité | H15 | §3 | 03e |
| P0-17 | Passe sécurité complète | H15 | §19 | 03e, 08 |
| P0-18 | Notice d'installation (testée sur machine neuve) et guide utilisateur | H15 | §4, §22 | 03e |
| P0-19 | Tests de bout en bout du parcours complet | H15 | §21 | 03e |

### Critères d'acceptation du palier 0

**P0-01** `https://antoine.moulin.13h37.io` sert uniquement `public/` ; http redirige vers https (301) ; `/.env`, `/.git/config`, `/composer.json`, `/src/db.php` répondent 403 ou 404 ; l'en-tête `Authorization` atteint PHP (API avec jeton valide : 200) ; un dépôt de 10 Mo passe ; `certbot renew --dry-run` réussit ; `infra/checks/smoke.sh` est vert.

**P0-02** `docker compose -f infra/dev/compose.yaml up -d` donne le site sur `http://localhost:8080`, MariaDB 11.8 avec le schéma d'Anna, Mailpit sur `http://localhost:8025` ; procédure de remise à zéro documentée.

**P0-03** gabarit avec `#page` et `#world` séparés ; en-tête, navigation (menu mobile), pied, zone de messages, lien d'évitement ; `vite_tags()` fonctionne en local et en build ; jetons de couleur et polices en place ; aucun style en ligne dans les gabarits (CSP).

**P0-04** message unique « E-mail ou mot de passe incorrect » ; compte désactivé refusé ; compte non validé refusé avec possibilité de renvoyer le lien ; identifiant de session régénéré ; déconnexion en POST avec CSRF ; connexion, échec et déconnexion journalisés ; après 5 échecs, attente croissante.

**P0-05** Alice et Bruno se connectent avec des mots de passe hachés par `password_hash` ; un compte admin existe ; aucun mot de passe dans le dépôt.

**P0-06** liste (titre, description, date, type, nombre de passages si disponible) ; dépôt par bouton et par glisser-déposer, utilisable au clavier ; états vides et chargements ; erreurs traduites ; édition du titre (≤ 255) et de la description (≤ 2 000) ; suppression avec confirmation ; Bruno ne voit, ne modifie ni ne supprime aucun document d'Alice (404).

**P0-07** une question donne une réponse avec ses sources (titre du document, extrait, distance au format français `0,43`) ; « introuvable » affiché clairement ; erreurs IA humaines ; crédits restants affichés. Repli si `chat_answer()` de C n'existe pas encore : affichage des seuls passages trouvés, annoncé comme tel.

**P0-08** e-mail unique, normalisé (minuscules) ; mot de passe ≥ 12 caractères ; message neutre si l'adresse existe déjà ; e-mail de validation reçu dans Mailpit (local) et sur yopmail (prod) ; lien à usage unique ; création journalisée.

**P0-09** message neutre ; jeton haché, expiration 1 h, usage unique ; toutes les sessions de l'utilisateur deviennent invalides après réinitialisation (au minimum la session courante est régénérée).

**P0-10** changement de mot de passe : ancien mot de passe exigé ; changement d'e-mail : validation de la nouvelle adresse avant bascule ; modifications journalisées.

**P0-11** le jeton n'est affiché qu'une fois, avec bouton copier ; liste des jetons (date de création, sans le jeton) ; révocation ; dépend de R-B-06 pour lister et révoquer.

**P0-12** test automatisé : pour chaque point d'entrée A qui prend un identifiant (document, passage, fichier, achat, facture), Bruno reçoit 404 sur les ressources d'Alice ; un utilisateur reçoit 403 sur toute page `/admin/`.

**P0-13** solde, requêtes gratuites restantes, offres (pack et abonnement), achat simulé avec confirmation, historique, téléchargement PDF et XML ; adresse de facturation demandée si C en a besoin ; tout passe par les fonctions de C.

**P0-14** utilisateurs (recherche, désactiver, réactiver, supprimer avec confirmation et suppression des fichiers), tous les documents (supprimer), statistiques globales, coûts IA par utilisateur et par modèle, journaux filtrables ; actions admin journalisées ; réservé au rôle admin.

**P0-15** aucune page n'affiche de trace, de chemin de fichier ou de requête SQL ; chaque page d'erreur propose une action (retour, connexion, recharger).

**P0-16** aucun défilement horizontal à 360 px ; navigation mobile utilisable au pouce (cibles ≥ 44 px) ; tableaux transformés en listes sous 640 px ; focus visible ; libellés et erreurs liés aux champs ; axe-core sans violation sérieuse ou critique sur les pages principales.

**P0-17** checklist de `.claude/rules/php-web.md` vérifiée fichier par fichier par l'agent `security-reviewer` ; CSP stricte sans violation en build ; aucune fonction dangereuse (`eval`, `exec`, `shell_exec`, `system`) dans le code A.

**P0-18** la notice permet à quelqu'un qui ne connaît pas le projet d'installer le site sur un Debian 13 neuf (test réel, compte rendu dans la notice) ; le guide utilisateur couvre chaque écran avec captures.

**P0-19** Playwright couvre : inscription avec lecture du lien dans Mailpit, connexion, dépôt, question, droits, administration, achat simulé ; la suite tourne en local en moins de 5 min ; les tests qui appellent un fournisseur payant sont marqués `@ia` et exclus par défaut.

---

## 6. Les 10 moments du spectacle

Chaque moment a sa fiche. Une séquence est un module `front/src/sequences/mXX-nom.js` qui exporte `meta` et `build(ctx)`, et renvoie une timeline GSAP **en pause, étiquetée par temps forts**, pour que fx-lab et les tests puissent sauter à une étiquette.

Replis communs : en **repli**, l'interface HTML seule fait le travail (listes, barres, cadran SVG) ; en **basse**, effets simplifiés ; en **mouvement réduit**, pas de vol de caméra, fondus courts.

### M1 : Ouverture (palier 3)

- **Déclencheur** : première page vue de la session (drapeau `sessionStorage`).
- **Déroulé** (≤ 4,5 s, bouton « Passer » visible après 1 s, touche Échap) :
  1. 0 à 0,6 s : noir, grain léger ;
  2. un fil de lumière entre dans le cadre ; sa longueur suit la **vraie progression** du chargement des assets du monde ;
  3. il frappe le prisme, se décompose en rayons colorés ;
  4. les rayons dessinent le logo TEKKOS (MorphSVG en HTML, ou texte 3D) ;
  5. l'interface apparaît.
- **Données** : progression du `LoadingManager`. **Assets** : prisme, HDRI, logo SVG.
- **Repli** : logo en fondu CSS. Mouvement réduit : logo fixe, fondu 300 ms.
- **Acceptation** : jamais plus de 4,5 s ; passable ; une fois par session ; le contenu HTML est dans le DOM dès le départ (lecteurs d'écran) ; aucun décalage de mise en page.

### M2 : Récit de la page d'accueil (palier 3)

- **Déclencheur** : défilement de la page d'accueil.
- **Déroulé** : cinq chapitres épinglés (ScrollTrigger scrubé, Lenis), le monde en fond, le texte en HTML :
  1. « Vos documents » : des feuilles entrent dans le prisme ;
  2. « Découpés en passages » : une feuille se fend en bandes (1 000 caractères, chevauchement de 150 montré) ;
  3. « Une étoile par passage » : les bandes deviennent des constellations ;
  4. « Une question devient une sonde » : onde, distances, K étoiles ;
  5. « Une réponse qui cite ses sources » : fils, capsule, réponse ; appel à créer un compte ou à se connecter.
- **Données** : jeu de démonstration local (fixtures), **annoncé comme exemple**. Aucun appel serveur.
- **Repli** : une illustration fixe par chapitre, même texte. Mobile : épingles plus courtes (`gsap.matchMedia`). Mouvement réduit : pas de scrub, fondus à l'entrée.
- **Acceptation** : texte lisible et accessible sans JS ; 60 i/s en haute ; aucune section cassée sur mobile ; les chiffres affichés (1 000, 150, K) viennent de la configuration réelle.

### M3 : Plongée après connexion (palier 3)

- **Déclencheur** : arrivée sur le tableau de bord juste après une connexion réussie (navigation htmx).
- **Déroulé** (≤ 1,8 s) : les étoiles d'exemple se dispersent ; la caméra plonge de la station « accueil » vers la station « tableau de bord » ; les étoiles **réelles** de l'utilisateur apparaissent (leur nombre est le vrai nombre de passages) ; les cartes du tableau de bord entrent en cascade.
- **Données** : `galaxy_data.php`, compteurs (documents, passages, crédits).
- **Repli** : rien. Mouvement réduit : fondu.
- **Acceptation** : le tableau de bord est utilisable tout de suite (le vol est décoratif) ; toute action utilisateur interrompt le vol ; jamais d'étoiles d'exemple mélangées aux vraies.

### M4 : Dépôt (palier 2)

- **Déclencheur** : glisser un fichier sur la fenêtre, ou choisir un fichier.
- **Déroulé** :
  1. la zone de dépôt s'éclaire ; une feuille (PaperSheet, teinte du type) apparaît sous le curseur ;
  2. envoi : la progression **réelle** de l'XHR remplit la feuille de lignes de lumière ;
  3. traitement côté serveur (extraction, découpage, vecteurs) : un balayage lumineux boucle sur la feuille ;
  4. réponse : la feuille se dissout en **N particules, N = `chunk_count` réel**, qui suivent des courbes vers leurs places dans la constellation du document ; chaque étoile qui arrive flashe doucement ;
  5. compteur « N passages ajoutés » qui défile jusqu'à N ; le document apparaît dans la liste HTML sans rechargement.
- **Erreurs** : la feuille se froisse et rougit ; message humain (CONTRACTS §7).
- **Données** : progression XHR, réponse de `upload.php`. **Assets** : procéduraux.
- **Repli** : barre de progression et mise à jour de la liste. Basse : 800 particules au plus (au-delà, une particule représente plusieurs passages, et l'interface le dit). Mouvement réduit : les étoiles apparaissent en place.
- **Acceptation** : N affiché = `chunk_count` du serveur ; dépôt possible au clavier ; erreurs humaines ; la liste HTML est juste même sans monde.

### M5 : Question (palier 2, le cœur)

- **Déclencheur** : envoi d'une question.
- **Déroulé** :
  1. 0 à 0,6 s : les lettres de la question (SplitText) se détachent du champ et se condensent en sonde (Probe) ;
  2. 0,6 à 1,6 s : la sonde file vers la galaxie ; la caméra avance. Si `retrieval` n'est pas encore arrivé, la sonde pulse en attente (délai maximal 15 s, puis état d'erreur) ;
  3. à `retrieval` : une onde de choc part de la sonde (1,2 s) ; en passant, elle colore chaque étoile selon sa **distance réelle** (proche : chaud et brillant ; au-delà du seuil : froid et terne ; absente de `field` : terne) ;
  4. les K étoiles du top s'allument une à une par distance croissante (décalage 0,12 s), avec leur distance en étiquette (`0,43`) ; leurs échos tombent sur le **cadran des distances** (SVG à côté du chat : anneaux de distance, anneau du seuil en pointillé, un point par passage du top) ;
  5. des fils de lumière relient la sonde aux K étoiles, puis convergent en une capsule (le prompt) qui rejoint le prisme ;
  6. le prisme s'illumine ; la réponse s'écrit dans le panneau HTML au rythme des `token` ; chaque marqueur `[n]` devient une puce reliée à l'étoile n (survol d'une puce : le fil n pulse ; survol d'une étoile : la phrase se surligne) ;
  7. à `answer-done` : coût et crédits restants s'affichent (défilement de nombres).
- **Règle** : la réponse n'est jamais retenue plus de 800 ms pour attendre l'animation.
- **Données** : `retrieval`, `token`, `answer-done` (CONTRACTS §5).
- **Repli** : liste HTML des sources avec barres de distance et cadran SVG (utiles à tous, donc toujours présents). Basse : pas d'étiquettes 3D, fils simplifiés. Mouvement réduit : pas de mouvement de caméra.
- **Acceptation** : distances affichées = valeurs du serveur (2 décimales, virgule) ; les K étoiles allumées sont exactement les sources listées en HTML ; zone `aria-live="polite"` mise à jour par phrase (pas par morceau) ; nouvelle question pendant une réponse : l'ancienne est annulée proprement (AbortController, timeline tuée) ; une question multi-documents allume des étoiles dans plusieurs segments de l'anneau.

### M6 : Source en 3D (palier 2)

- **Déclencheur** : clic sur une puce de citation ou sur une étoile.
- **Déroulé** : la caméra rejoint l'étoile (1 s) ; une page se déplie depuis l'étoile (0,7 s). Pour un PDF : PDF.js rend la page qui contient le passage (recherche du début du passage, normalisé, dans le texte de chaque page) et le passage est surligné. Pour un DOCX ou un TXT : une page typographiée à partir du texte du passage. Panneau HTML à côté : texte du passage, document, position, lien « Ouvrir le document ». Échap : retour.
- **Données** : `source.php`, `file.php` (après contrôle du propriétaire). PDF.js chargé à la demande.
- **Repli** : fenêtre HTML avec le passage et le lien. Si la page du PDF n'est pas trouvée : carte du passage, « page non localisée ».
- **Acceptation** : Bruno ne peut ouvrir ni passage ni fichier d'Alice (404) ; le worker PDF.js est servi par notre domaine ; le surlignage correspond au passage ; Échap ramène la caméra.

### M7 : Introuvable mis en scène (palier 2)

- **Déclencheur** : événement `notfound`.
- **Déroulé** : l'onde passe ; les échos des meilleurs passages tombent **hors** de l'anneau du seuil sur le cadran ; la sonde vire au bleu froid et s'éteint ; message : « Je ne trouve pas cette information dans vos documents. Passage le plus proche : distance 0,58 (seuil 0,50). » Actions : « Reformuler », « Voir le passage le plus proche ».
- **Données** : `best_distance`, `threshold`, `top`. Si C confirme la règle, aucun appel au LLM et aucun crédit consommé : l'interface l'indique.
- **Acceptation** : aucune réponse inventée ; meilleure distance et seuil affichés ; crédits inchangés si la règle est confirmée.

### M8 : Voix du prisme (palier 4)

- **Déclencheur** : bouton « Écouter la réponse » (jamais de lecture automatique).
- **Déroulé** : synthèse vocale du navigateur (`speechSynthesis`, voix `fr-FR`) ; à chaque mot (`boundary`), le prisme pulse et un anneau spectral s'étend. Si la voix n'émet pas d'événements de mot, pulsation à cadence estimée. Le texte lu est la réponse sans les marqueurs `[n]`.
- **Pas de serveur** : aucun service TTS payant. Une voix de service (audio + AnalyserNode) ne serait possible qu'avec une fonction de C, en bonus.
- **Acceptation** : bouton Arrêter ; arrêt à la navigation ; respecte la sourdine.

### M9 : Panne et bascule (palier 4)

- **Déclencheur** : événement `incident` (le fournisseur principal a échoué, C bascule sur le secours). Pour la démo : interrupteur « Simuler une panne » dans `/admin/status.php`, réservé aux admins, journalisé, qui appelle la fonction de C prévue (CONTRACTS C-05).
- **Déroulé** : le prisme est remplacé par sa version fracturée (même position) ; les éclats s'écartent en tournant ; lueur rouge (≤ 3 clignements par seconde) ; brouillage (aberration chromatique, bruit) ; bandeau « Fournisseur principal indisponible, bascule vers le secours ». Quand les `token` du secours arrivent : les éclats se réassemblent (1,2 s) ; pastille « Secours : nom du fournisseur ».
- **Acceptation** : la réponse arrive bien par le secours ; un utilisateur normal ne voit jamais l'interrupteur ; l'interrupteur se coupe tout seul après 10 min.

### M10 : Carte et finale (palier 4)

- **Page** `galaxy.php` : orbite libre (OrbitControls, amortissement, limites de zoom) sur toute la galaxie de l'utilisateur ; noms des documents près de leur segment de l'anneau ; filtres par type ; recherche par titre ; clic sur une étoile : M6. Panneau HTML : liste des documents (nombre de passages), clic : centrer le segment du document.
- **Finale** : bouton « Finale » : les étoiles migrent vers des points tirés sur la surface du logo 3D (MeshSurfaceSampler, 8 000 au plus), tiennent 2 s, puis reviennent.
- **Option carte sémantique** : bascule « Constellations / Carte du sens » si B fournit les coordonnées (R-B-09).
- **Repli** : la liste seule.
- **Acceptation** : 20 000 étoiles à 50 i/s au moins en haute ; navigation au clavier possible via la liste.

---

## 7. Backlog des paliers 1 à 4

Les estimations sont pour Antoine avec Claude Code (relecture et tests compris).

### Palier 1 : fondations du monde (≈ 10 h, prompt 04)

| Id | Tâche | Dépend de | Agent |
|---|---|---|---|
| P1-01 | Dépendances 3D et animation, alias Vite, plugin GLSL, assets importés avec `?url` et `server.origin` de Vite (`BASE_URL` seul ne marche qu'au build : en dev, le HTML vient d'Apache sur :8080 et les assets de Vite sur :5173) | P0-03 | three-engineer |
| P1-02 | Bus `bridge/events.js` : noms, `emit`, `on`, `once(name, {timeout})`, types JSDoc, tests | | motion-director |
| P1-03 | `boot/quality.js` : détection, gouverneur, préférence, menu « Effets », tests | | three-engineer |
| P1-04 | `World.js` : renderer, scène, caméra, boucle unique sur `gsap.ticker`, redimensionnement, pause quand l'onglet est caché, perte et restauration de contexte, `dispose` ; `camera-rig.js` (stations par page) | P1-01 | three-engineer |
| P1-05 | `assets.js` : GLTFLoader + MeshoptDecoder, HDRI ou `RoomEnvironment` en repli, cache, progression | P1-04 | three-engineer |
| P1-06 | `postfx.js` par niveau de qualité | P1-04 | three-engineer |
| P1-07 | Prisme v0 (géométrie procédurale en attendant le GLB) et matériau verre | P1-05 | three-engineer |
| P1-08 | Galaxie v0 : `Points` + shader, disposition constellations, couleurs par type ; `galaxy_data.php` avec repli | P1-04, R-B-01 | three-engineer, php-integrator |
| P1-09 | fx-lab : page PHP, `lab/fx-lab.js`, préréglages, fixtures, `t` et `freeze`, API de debug | P1-04 | three-engineer |
| P1-10 | Captures Playwright des images fx-lab et références visuelles | P1-09 | visual-qa |
| P1-11 | `bridge/pages.js` : cycle de vie htmx, persistance du canvas vérifiée par un test | P1-04 | motion-director |

### Palier 2 : cœur RAG visuel (25 à 30 h, prompts 05a, 05b, 05c)

| Id | Tâche | Dépend de |
|---|---|---|
| P2-01 | `chat_stream.php` + `src/web/sse.php` + `bridge/sse.js` (parseur, annulation), tests | C-01 |
| P2-02 | Chat amélioré : formulaire intercepté si JS, POST classique conservé en repli | P2-01 |
| P2-M4-01 | `ui/upload.js` : XHR, progression, glisser-déposer accessible | P0-06 |
| P2-M4-02 | `upload.php` : réponse JSON avec `chunk_count` et `chunks` | R-B-01, R-B-02 |
| P2-M4-03 | `PaperSheet` + shader de dissolution | P1-04 |
| P2-M4-04 | Séquence `m04-depot` + erreurs | P2-M4-01..03 |
| P2-M5-01 | `Probe` + condensation SplitText | P1-04 |
| P2-M5-02 | `Shockwave` + coloration par distance dans le shader de la galaxie | P1-08 |
| P2-M5-03 | Allumage du top-K + étiquettes (troika) | P2-M5-02 |
| P2-M5-04 | `Threads` + `Capsule` + lueur du prisme | P2-M5-03 |
| P2-M5-05 | Cadran des distances (`ui/dial.js`, SVG accessible) | |
| P2-M5-06 | Citations : parseur `[n]`, puces, liens phrase et étoile | P2-01 |
| P2-M5-07 | Séquence `m05-question` pilotée par événements, délais, annulation | tout M5 |
| P2-M6-01 | `source.php` et `file.php` | R-B-03, R-B-04 |
| P2-M6-02 | `PdfPage` : pdfjs-dist, worker, recherche de la page, surlignage | P2-M6-01 |
| P2-M6-03 | Séquence `m06-source` + panneau HTML | P2-M6-02 |
| P2-M7-01 | Séquence `m07-introuvable` + `ThresholdRing` + messages | P2-M5-05 |

### Palier 3 : mise en scène (20 à 25 h, prompt 06)

| Id | Tâche |
|---|---|
| P3-M1-01 | Préchargeur relié au chargement réel, séquence `m01-ouverture`, bouton Passer |
| P3-M2-01 | Fixtures de démonstration (annoncées), contenu des 5 chapitres |
| P3-M2-02 | Séquence `m02-recit` : ScrollTrigger + Lenis, variantes mobile et mouvement réduit |
| P3-M3-01 | Séquence `m03-plongee` : dispersion des étoiles d'exemple, vol, apparition des vraies |
| P3-SON-01 | `audio/sound.js` (Howler, sprite, sourdine), sons branchés aux séquences |
| P3-IMG-01 | Images de repli par chapitre (niveau repli) |

### Palier 4 : démesure (20 à 30 h, prompt 07)

| Id | Tâche |
|---|---|
| P4-M8-01 | Voix du prisme (Web Speech API) |
| P4-M9-01 | Prisme fracturé (asset A2), séquence `m09-panne`, interrupteur admin (via C) |
| P4-M10-01 | Page carte, OrbitControls, filtres, liste accessible |
| P4-M10-02 | Finale : logo 3D (asset A3), MeshSurfaceSampler |
| P4-VID-01 | Vidéo héro rendue dans Blender (asset A7) |
| P4-SEM-01 | Carte du sens (si R-B-09 livré) |

---

## 8. Méthode de travail avec Claude Code

- **Modèle par défaut** : Opus 5.5, effort `xhigh` (réglé dans `.claude/settings.local.json`). Fable 5.2 pour le prompt 01 (cadrage) et éventuellement pour le shader de M5, en sachant que son usage peut être facturé sur des crédits d'usage. L'effort `max` n'est pas recommandé (rendements décroissants, tendance à trop réfléchir) ; `/effort high` suffit pour les petites tâches.
- **Une session par prompt**, `/clear` entre deux. Mode plan d'abord, lecture du plan proposé, puis exécution.
- **Orchestration** : la session principale découpe et intègre ; les agents spécialisés prennent des parties à fichiers disjoints :
  - `three-engineer` : `front/src/world`, `objects`, `shaders` ;
  - `motion-director` : `front/src/sequences`, animations de `front/src/ui` ;
  - `php-integrator` : `public/`, `src/web/`, `templates/` ;
  - `visual-qa` : captures, console, accessibilité, mesures ;
  - `security-reviewer` : relecture sécurité, sans modifier ;
  - `asset-pipeline` : Blender MCP et optimisation ;
  - `docs-writer` : notice, guide, explications de soutenance.
  Jamais deux agents en parallèle sur les mêmes fichiers. Les « agent teams » expérimentales ne sont pas nécessaires ici.
- **Boucle de vérification** à chaque tâche : lint, tests, `php -l`, captures Playwright (390, 820, 1440 px), console propre, CSP stricte en build, mesure au niveau haute pour le monde.
- **Git** : pour l'instant, **une seule branche `front`** pour tout le travail de A (pas de branche par prompt, pas de PR). Commits petits et fréquents ; la branche `anna-documents` (partie B) y a été fusionnée. La PR vers `main` et la relecture croisée par une coéquipière (règle du prof : la personne qui relit doit pouvoir expliquer le code en soutenance) se feront à chaque jalon. `/relecture` sert quand Antoine relit le travail d'une autre.
- **Bloqué par B ou C** : `/demande`, puis repli. Ne jamais attendre sans rien faire.

---

## 9. Définition de « terminé »

Une tâche est terminée quand :
1. ses critères d'acceptation sont vérifiés et le rapport dit comment ;
2. la page marche en repli (sans WebGL), en mouvement réduit, et aux 3 largeurs ;
3. la console est vide d'erreurs ; lint et tests passent ; `php -l` passe sur les PHP touchés ;
4. la CSP stricte ne signale rien en build ;
5. aucun secret, aucune donnée personnelle de test réelle dans le dépôt ;
6. les actions sont journalisées quand le cahier le demande ;
7. la checklist sécurité est appliquée aux PHP touchés ;
8. `docs/BACKLOG.md` est à jour, et `docs/CONTRACTS.md` si une interface a changé ;
9. toute séquence a son préréglage fx-lab ;
10. les budgets de la section 4.8 sont tenus au niveau haute, ou l'écart est chiffré dans le rapport.

---

## 10. Stratégie de test

| Type | Outil | Quoi | Quand |
|---|---|---|---|
| Unitaires JS | Vitest | bus, qualité, parseur SSE, parseur de citations, disposition, formats français, rng | à chaque commit |
| Unitaires PHP | petit lanceur sans dépendance (`tests/web/run.php`), pas de PHPUnit | csrf, `e()`, `json_script()`, validation, jetons | à chaque commit |
| Bout en bout | Playwright | parcours complets, Mailpit pour les e-mails, droits Alice contre Bruno | avant chaque PR |
| Accessibilité | @axe-core/playwright | pages principales | avant chaque PR |
| Visuel | Playwright + fx-lab (`freeze`) | une image par temps fort de chaque séquence | sur la machine d'Antoine (GPU), pas en CI |
| Performance | Chrome DevTools MCP, skill `/perf` | i/s, appels de dessin, mémoire, tâches longues | fin de chaque palier |
| Sécurité | agent `security-reviewer`, `infra/checks/smoke.sh` | checklist, en-têtes, fichiers exposés | fin de chaque palier |

Les tests qui appellent un fournisseur payant portent l'étiquette `@ia` et ne tournent pas par défaut. Si B et C fournissent un mode `fake` (CONTRACTS R-B-10, C-07), les tests du chat tournent sans coût.

---

## 11. Risques et parades

| Risque | Parade |
|---|---|
| Le temps (95 à 125 h de travail A contre 15 h de cours) | socle d'abord, paliers, ordre de coupe (section 0) |
| B ou C en retard sur une fonction | contrats écrits tôt, demandes datées, replis dans le périmètre A |
| GPU faible sur la machine de soutenance ou projecteur | niveaux de qualité, test sur la vraie machine, vidéo de secours |
| Quota Cohere d'essai (1 000 appels par mois) | fixtures pour fx-lab, pas de dépôts en boucle, mode `fake` demandé |
| Clé LLM épuisée ou fournisseur en panne le jour J | fournisseur de secours (C), vidéo de secours |
| La CSP casse une bibliothèque | CSP active en build local dès le palier 0 |
| Safari et iOS : transmission coûteuse | niveau basse automatique sur mobile |
| Page PDF introuvable par PDF.js | carte du passage en repli |
| Le jury voit la 3D comme un gadget | principe « tout est vrai » : chaque effet porte une donnée réelle du RAG, à dire en soutenance |
| Sur-ingénierie | règle 7 de la section 0 : Claude signale avant de commencer |
| Conflits Git avec B et C | propriété des fichiers, hook, branches courtes, fusion à chaque jalon |

---

## 12. Ordre d'exécution

| Moment | Prompt | Contenu | Jalon visé |
|---|---|---|---|
| maintenant | 00 | installer le kit | |
| maintenant | 01 | cadrage, architecture, backlog, demandes à B et C | |
| cours H0 → H1 | 02 | HTTPS, vhost, Docker local | H1 |
| cours H1 → H5 | 03a, 03b | socle, connexion, documents, chat de base | H5 |
| hors cours | 04 | fondations du monde | |
| cours H5 → H9 | 03c | comptes complets, profil, jetons, droits | H9 |
| hors cours | 05a, 05b, 05c | M4, M5, M6, M7 | |
| cours H9 → H12 | 03d | crédits, achats, factures, administration | H12 |
| hors cours | 06 | M1, M2, M3, son | |
| cours H12 → H15 | 03e, 08 | finition, accessibilité, sécurité, notice, guide, tests | H15 |
| hors cours, si le temps le permet | 07 | M8, M9, M10, vidéo | |
| 24 h avant la soutenance | 09 | répétition, vidéo de secours, gel | soutenance |

---

## 13. Glossaire

- **Passage (chunk)** : morceau de texte de 1 000 caractères au plus, chevauchement de 150, découpé par B.
- **Embedding (vecteur)** : 1 024 nombres qui représentent le sens d'un passage (Cohere `embed-multilingual-v3.0`).
- **Distance cosinus** : `VEC_DISTANCE_COSINE` de MariaDB ; 0 = même direction. Ordres de grandeur observés : passage pertinent 0,41 à 0,49 ; hors sujet au-delà de 0,5.
- **Top-K** : les K passages les plus proches de la question (`RAG_TOP_K`, 5 par défaut).
- **Seuil** : `RAG_MAX_DISTANCE` (0,50 proposé) ; au-delà, on répond « introuvable ».
- **SSE** : Server-Sent Events, flux texte du serveur vers le navigateur.
- **Station** : position de caméra associée à une page.
- **fx-lab** : page de laboratoire qui joue ou fige une séquence avec des données d'exemple.
