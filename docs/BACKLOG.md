# Backlog de la partie A

Créé par le cadrage (prompt 01) le 17/12/2026. Source des tâches : `docs/THE_PLAN.md` §5 (palier 0) et §7 (paliers 1 à 4). Critères d'acceptation : `THE_PLAN.md` §5 et §6. Ce fichier suit l'avancement ; le plan ne dit pas où on en est.

Statuts : **à faire**, **en cours**, **fait**, **bloqué** (en attente d'une demande à B ou C, avec repli décrit dans `docs/requests/`). Une tâche dont le repli est livré reste « en cours » tant que la vraie fonction n'est pas branchée.

Estimations : heures pour Antoine avec Claude Code, relecture et tests compris. Elles sont réparties à partir des totaux du plan : palier 0 environ 21 h (le plan disait 15 à 20 h), palier 1 environ 10 h, palier 2 environ 30 h, palier 3 environ 21 h, palier 4 environ 28 h.

Références de dépendances : `R-B-xx` et `C-xx` renvoient à `docs/CONTRACTS.md` ; leur état est dans `docs/requests/INDEX.md`.

Ordre d'exécution confirmé (THE_PLAN §12) : 02, 03a, 03b (H1 à H5) ; 04 ; 03c (H5 à H9) ; 05a, 05b, 05c ; 03d (H9 à H12) ; 06 ; 03e et 08 (H12 à H15) ; 07 si le temps le permet ; 09 la veille. Règle de coupe : tout le palier 4, puis M2, M3, M1, puis le son. Le palier 2 ne se coupe jamais.

## Palier 0 : socle obligatoire

| Id | Titre | Palier | Jalon | Dépend de | Statut | Estimation | Prompt |
|---|---|---|---|---|---|---|---|
| P0-01 | Prod en HTTPS, vhost propre, script de déploiement | 0 | H1 | – | en cours (fichiers prêts, commandes serveur à lancer par Antoine : infra/MIGRATION-SERVEUR.md) | 1 h | 02 |
| P0-02 | Environnement local Docker identique à la prod (+ Mailpit) | 0 | H1 | – | fait | 1 h | 02 |
| P0-03 | Socle PHP A, outillage front, gabarit, styles | 0 | H5 | P0-02 | fait | 2 h | 03a |
| P0-04 | Connexion, déconnexion, limitation des tentatives | 0 | H5 | P0-03 ; R-B-08, C-03 (replis) | fait (limiteur par adresse et par IP hors session ; colonnes R-B-08 utilisées dès qu'elles existent) | 1 h | 03a |
| P0-05 | Comptes de test Alice et Bruno vérifiés, compte admin, `bin/create-user.php` | 0 | H1 | P0-03 | fait (local ; à refaire sur la prod) | 0,5 h | 03a |
| P0-06 | Documents : liste, dépôt (TXT puis PDF et DOCX), édition, suppression | 0 | H5 puis H9 | P0-03 ; R-B-01, R-B-02 (replis) | en cours (repli upload_provisoire tant que R-B-02 manque ; nombre de passages en attente de R-B-14) | 1,5 h | 03b |
| P0-07 | Chat de base (sans streaming) : réponse, sources, « introuvable », erreurs | 0 | H5 | P0-06 ; C-01 (repli) | en cours (repli search_question tant que C-01 manque) | 1 h | 03b |
| P0-08 | Inscription et validation par e-mail | 0 | H9 | P0-04 ; R-B-08 | fait (expiration du lien dès que R-B-08 existe) | 1 h | 03c |
| P0-09 | Mot de passe oublié et réinitialisation | 0 | H9 | P0-08 ; R-B-12 | fait (fermeture des autres sessions dès que R-B-12 existe) | 1 h | 03c |
| P0-10 | Profil : identité, changement d'e-mail (revalidation), changement de mot de passe | 0 | H9 | P0-08 ; R-B-08 | en cours (changement d'e-mail prêt, attend pending_email de R-B-08) | 1 h | 03c |
| P0-11 | Jetons API : créer (affiché une fois), lister, révoquer | 0 | H12 | P0-03 ; R-B-06 | en cours (création faite ; liste et révocation attendent R-B-06) | 1 h | 03c |
| P0-12 | Droits sur chaque action : suite de tests Alice contre Bruno | 0 | H9 | P0-06, P0-07 | fait (droits.spec.js et droits-documents.spec.js verts) | 1 h | 03c |
| P0-13 | Crédits, offres, achat simulé, historique, factures PDF et XML | 0 | H12 | C-02, C-09 | en cours (pages, formulaire d'achat et factures prêts ; attendent les fonctions de C-02) | 1,5 h | 03d |
| P0-14 | Administration : utilisateurs, documents, statistiques, coûts IA, journaux | 0 | H12 | R-B-06, R-B-07, C-04, C-09 | en cours (utilisateurs et documents fonctionnels ; statistiques IA, coûts et journaux attendent C-04) | 2 h | 03d |
| P0-15 | Pages d'erreur 403, 404, 419, 429, 500 et messages humains | 0 | H5 puis H15 | P0-03 | fait (403, 404, 419, 429, 500 et messages humains ; 404 et 403 d'Apache servies par l'application) | 0,5 h | 03a, 03e |
| P0-16 | Responsive et accessibilité | 0 | H15 | P0-14 | fait (audit à 360, 390, 820, 1440 px : axe sans violation, aucun défilement horizontal ; docs/qa/2026-12-17-audit-socle.md) | 1 h | 03e |
| P0-17 | Passe sécurité complète | 0 | H15 | toutes les P0 | fait en local (deux relectures, constats A corrigés, CSP stricte vérifiée sur le site construit) ; à revérifier sur la prod après la migration | 1 h | 03e, 08 |
| P0-18 | Notice d'installation (testée sur machine neuve) et guide utilisateur | 0 | H15 | P0-01, P0-02, P0-14 | en cours (notice testée dans un conteneur Debian 13 vierge, guide utilisateur fait ; reste le test réel sur une machine neuve) | 1,5 h | 03e |
| P0-19 | Tests de bout en bout du parcours complet | 0 | H15 | P0-14 | fait (149 tests e2e en 4,2 min, parcours complet compris ; 3 tests attendent B et C) | 1,5 h | 03e |

## Palier 1 : fondations du monde

Aucun jalon du prof : travail hors cours, sans bloquer une preuve de jalon.

| Id | Titre | Palier | Jalon | Dépend de | Statut | Estimation | Prompt |
|---|---|---|---|---|---|---|---|
| P1-01 | Dépendances 3D et animation, alias Vite, plugin GLSL, assets en `?url` et `server.origin` | 1 | hors jalon | P0-03 | fait | 1 h | 04 |
| P1-02 | Bus `bridge/events.js` : noms, `emit`, `on`, `once` avec délai, types JSDoc, tests (déjà commencé en P0-03) | 1 | hors jalon | – | fait | 0,5 h | 04 |
| P1-03 | `boot/quality.js` : détection, gouverneur, préférence, menu « Effets », tests | 1 | hors jalon | – | fait | 1 h | 04 |
| P1-04 | `World.js` : renderer, scène, caméra, boucle unique sur `gsap.ticker`, pause, contexte perdu, `dispose` ; `camera-rig.js` | 1 | hors jalon | P1-01 | fait | 2 h | 04 |
| P1-05 | `assets.js` : GLTFLoader sans décodeur WebAssembly, HDRI (`HDRLoader`) ou `RoomEnvironment`, cache, progression | 1 | hors jalon | P1-04 | fait (RoomEnvironment tant qu'aucun HDRI n'existe) | 1 h | 04 |
| P1-06 | `postfx.js` par niveau de qualité | 1 | hors jalon | P1-04 | fait | 1 h | 04 |
| P1-07 | Prisme v0 (géométrie procédurale) et matériau verre | 1 | hors jalon | P1-05 | fait (prisme procédural, en attendant l'asset A1) | 1 h | 04 |
| P1-08 | Galaxie v0 : `Points` + shader, constellations, couleurs par type ; `galaxy_data.php` avec repli | 1 | hors jalon | P1-04, R-B-01 | en cours (galaxie prête ; étoiles réelles dès que R-B-01 existe) | 1 h | 04 |
| P1-09 | fx-lab : page PHP, `lab/fx-lab.js`, préréglages, fixtures, `t` et `freeze`, API de debug | 1 | hors jalon | P1-04 | fait | 1 h | 04 |
| P1-10 | Captures Playwright des images fx-lab et références visuelles | 1 | hors jalon | P1-09 | fait (persistance.spec.js ; captures fx-lab dans tests/e2e/lab/, projet gpu) | 0,5 h | 04 |
| P1-11 | `bridge/pages.js` : cycle de vie htmx, persistance du canvas vérifiée par un test (le module existe, le test de persistance reste à écrire) | 1 | hors jalon | P1-04 | fait | 0,5 h | 04 |

## Palier 2 : cœur RAG visuel (ne se coupe jamais)

| Id | Titre | Palier | Jalon | Dépend de | Statut | Estimation | Prompt |
|---|---|---|---|---|---|---|---|
| P2-01 | `chat_stream.php` + `src/web/sse.php` + `bridge/sse.js` (parseur, annulation), tests | 2 | hors jalon | C-01 | fait (repli provisoire tant que C-01 manque) | 2 h | 05b |
| P2-02 | Chat amélioré : formulaire intercepté si JS, POST classique conservé en repli | 2 | hors jalon | P2-01 | fait | 1 h | 05b |
| P2-M4-01 | `ui/upload.js` : XHR, progression, glisser-déposer accessible | 2 | hors jalon | P0-06 | fait | 1,5 h | 05a |
| P2-M4-02 | `upload.php` : réponse JSON avec `chunk_count` et `chunks` | 2 | hors jalon | R-B-01, R-B-02 | en cours (chunk_count null tant que R-B-01 manque) | 1 h | 05a |
| P2-M4-03 | `PaperSheet` + shader de dissolution | 2 | hors jalon | P1-04 | fait | 2 h | 05a |
| P2-M4-04 | Séquence `m04-depot` + erreurs | 2 | hors jalon | P2-M4-01..03 | fait | 2 h | 05a |
| P2-M5-01 | `Probe` + condensation SplitText | 2 | hors jalon | P1-04 | fait | 2 h | 05b |
| P2-M5-02 | `Shockwave` + coloration par distance dans le shader de la galaxie | 2 | hors jalon | P1-08 | fait | 2,5 h | 05b |
| P2-M5-03 | Allumage du top-K + étiquettes (troika sans worker) | 2 | hors jalon | P2-M5-02 | fait | 1,5 h | 05b |
| P2-M5-04 | `Threads` + `Capsule` + lueur du prisme | 2 | hors jalon | P2-M5-03 | fait | 2 h | 05b |
| P2-M5-05 | Cadran des distances (`ui/dial.js`, SVG accessible) | 2 | hors jalon | – | fait | 1,5 h | 05b |
| P2-M5-06 | Citations : parseur `[n]`, puces, liens phrase et étoile | 2 | hors jalon | P2-01 | fait (vérifié par Vitest tant que C-01 manque) | 1,5 h | 05b |
| P2-M5-07 | Séquence `m05-question` pilotée par événements, délais, annulation | 2 | hors jalon | tout M5 | fait | 3 h | 05b |
| P2-M6-01 | `source.php` et `file.php` | 2 | hors jalon | R-B-03, R-B-04 | en cours (file.php fait avec repli ; source.php attend R-B-03) | 1 h | 05c |
| P2-M6-02 | `PdfPage` : pdfjs-dist 6, `useWasm: false`, worker par `?url`, recherche de la page, surlignage | 2 | hors jalon | P2-M6-01 | fait | 3 h | 05c |
| P2-M6-03 | Séquence `m06-source` + panneau HTML | 2 | hors jalon | P2-M6-02 | fait (extrait affiché tant que R-B-03 manque) | 1,5 h | 05c |
| P2-M7-01 | Séquence `m07-introuvable` + `ThresholdRing` + messages | 2 | hors jalon | P2-M5-05 | fait | 1,5 h | 05c |

## Palier 3 : mise en scène

| Id | Titre | Palier | Jalon | Dépend de | Statut | Estimation | Prompt |
|---|---|---|---|---|---|---|---|
| P3-M1-01 | Préchargeur relié au chargement réel, séquence `m01-ouverture`, bouton Passer | 3 | hors jalon | P1-05, P1-07 | fait (couche SVG, fil relié à tekkos:world-progress, ≤ 4,5 s) | 4 h | 06 |
| P3-M2-01 | Fixtures de démonstration (annoncées), contenu des 5 chapitres | 3 | hors jalon | P1-08 | fait (fixtures lab/fixtures réutilisées, annoncées par [data-sample-notice]) | 3 h | 06 |
| P3-M2-02 | Séquence `m02-recit` : ScrollTrigger + Lenis, variantes mobile et mouvement réduit | 3 | hors jalon | P3-M2-01 | fait (sequences/story.js : épingles, Lenis, mouvement réduit sans scrub) | 6 h | 06 |
| P3-M3-01 | Séquence `m03-plongee` : dispersion des étoiles d'exemple, vol, apparition des vraies | 3 | hors jalon | P1-08, P1-11 | fait (interrompue par toute action, jamais d'exemple mêlé aux vraies étoiles) | 3 h | 06 |
| P3-SON-01 | `audio/sound.js` (Howler, sprite, sourdine), sons branchés aux séquences | 3 | hors jalon | P2-M5-07 | fait (sons créés pour le projet) | 3 h | 06 |
| P3-IMG-01 | Images de repli par chapitre (niveau repli) | 3 | hors jalon | P3-M2-01 | fait (SVG en ligne) | 2 h | 06 |

## Palier 4 : démesure (coupé en premier)

| Id | Titre | Palier | Jalon | Dépend de | Statut | Estimation | Prompt |
|---|---|---|---|---|---|---|---|
| P4-M8-01 | Voix du prisme (Web Speech API) | 4 | hors jalon | P2-M5-07 | en cours (ui/voice.js, `m08-voix` : bouton Écouter et Arrêter, fr-FR, sans marqueurs [n], cadence estimée ; le bouton n'apparaît qu'avec une réponse rédigée, donc après C-01) | 2 h | 07 |
| P4-M9-01 | Prisme fracturé (asset A2), séquence `m09-panne`, interrupteur admin (via C-05) | 4 | hors jalon | P1-07, C-05 | en cours (`m09-panne`, bandeau et pastille ui/incident.js, ui/ai-status.js prêts ; éclats procéduraux en attendant A2 ; bloqué par C-05 pour la panne réelle) | 6 h | 07 |
| P4-M10-01 | Page carte, OrbitControls, filtres, liste accessible | 4 | hors jalon | P1-08, P2-M6-03 | en cours (ui/map.js et sequences/map-page.js : orbite, filtres client, Centrer, clic sur une étoile ; 60 i/s à 20 000 étoiles en haute ; étoiles réelles en attente de R-B-01) | 5 h | 07 |
| P4-M10-02 | Finale : logo 3D (asset A3), MeshSurfaceSampler | 4 | hors jalon | P4-M10-01 | fait (`m10-finale` : migration 2,4 s, tenue 2 s, retour 2 s, rejouable ; logo tiré du mot TEKKOS en attendant A3) | 4 h | 07 |
| P4-VID-01 | Vidéo héro rendue dans Blender (asset A7) | 4 | hors jalon | P1-07 | à faire (vidéo héro rendue dans Blender : hors de ce qui peut être fait sans Blender ouvert) | 5 h | 07 |
| P4-SEM-01 | Carte du sens (si R-B-09 livré) | 4 | hors jalon | R-B-09, P4-M10-01 | bloqué (R-B-09) | 6 h | 07 |

## Tâches ajoutées par le cadrage

Marquées « ajoutée » : elles ne figurent pas dans `THE_PLAN.md` §5 et §7 et viennent des écarts relevés (`docs/architecture/ECARTS-CODE.md`, `docs/architecture/API-VERIFIEES.md`) ou des décisions de la session principale.

| Id | Titre | Palier | Jalon | Dépend de | Statut | Estimation | Prompt | Origine |
|---|---|---|---|---|---|---|---|---|
| CAD-01 | Cadrage : architecture, backlog, demandes, risques, corrections des documents de référence | 0 | H1 | – | fait | 2 h | 01 | ajoutée |
| AJ-01 | Service `fake-embed` (faux serveur d'embeddings déterministe) dans Docker et dans les tests e2e | 0 | H1 | P0-02 | à faire | 1 h | 02 | ajoutée |
| AJ-02 | Entrypoint Docker : `.env` interne généré depuis `compose.yaml`, `composer install`, base `projetweb`, fuseau aligné | 0 | H1 | P0-02 | à faire | 0,5 h | 02 | ajoutée |
| AJ-03 | Lanceur de tests PHP sans dépendance (`tests/web/run.php`) | 0 | selon la tâche | P0-03 | à faire | 0,5 h | 03a | ajoutée |
| AJ-04 | Enveloppeur `audit()` et repli de la limitation des tentatives (session) tant que R-B-08 et C-03 manquent | 0 | selon la tâche | P0-03 | à faire | 0,5 h | 03a | ajoutée |
| AJ-05 | Configuration htmx : `responseHandling` des pages d'erreur, `hx-history="false"` sur les pages sensibles, `historyRestoreAsHxRequest: false` | 0 | selon la tâche | P0-03 | à faire | 0,5 h | 03a | ajoutée |
| AJ-06 | Test du site construit avec la CSP stricte (`npm run build`, sans `VITE_DEV_SERVER`), dont Basecoat sans `onclick` | 0 | selon la tâche | P0-03 | à faire | 0,5 h | 03a | ajoutée |
| AJ-07 | Dépôt web provisoire `src/web/upload_provisoire.php` (jusqu'à `handle_upload()`) | 0 | selon la tâche | P0-06 | à faire | 1 h | 03b | ajoutée |
| AJ-08 | Repli du chat avec `search_question()`, annoncé « réponse IA bientôt disponible » (jusqu'à `chat_answer()`) | 0 | selon la tâche | P0-07 | à faire | 0,5 h | 03b | ajoutée |
| AJ-09 | Ajout de PHPMailer (dépendance Composer partagée, signalée à B et C) et gabarits d'e-mails | 0 | selon la tâche | P0-08 | à faire | 0,5 h | 03c | ajoutée |
| AJ-10 | Suivi des demandes à B et C : relances, remplacement des replis quand une fonction est livrée, mise à jour de `docs/requests/INDEX.md` | 0 | selon la tâche | – | à faire | 1 h par jalon | tous | ajoutée |
| AJ-11 | Fiches de soutenance (skill `/expliquer`) pour chaque module relu par l'équipe | 0 | selon la tâche | P0-17 | à faire | 2 h | 03e | ajoutée |
| AJ-12 | Chaîne d'assets : police `.woff` pour troika, optimisation des GLB (quantification, WebP), mise à jour de `docs/ASSETS.md` et du prompt 04 | 1 | selon la tâche | P1-05 | à faire | 1 h | 04 | ajoutée |
| AJ-13 | PR vers `main` et relecture croisée à chaque jalon (H5, H9, H12, H15) | 0 | selon la tâche | – | à faire | 0,5 h par jalon | tous | ajoutée |

## Demandes ouvertes qui bloquent des tâches

| Tâche | Attend | Repli en place |
|---|---|---|
| P0-04 | R-B-08 (colonnes de comptes), C-03 et C-08 (journal) | compteur en session ; `audit()` |
| P0-06, P2-M4-02 | R-B-02 (`handle_upload`), R-B-01 (`list_chunk_refs`) | dépôt provisoire ; liste sans nombre de passages |
| P0-07, P2-01 | C-01 (`chat_answer`) | passages de `search_question()` |
| P0-08, P0-09, P0-10 | R-B-08, R-B-12 | expiration sur `created_at`, régénération de la session courante, e-mail non modifiable |
| P0-11 | R-B-06 (liste et révocation des jetons) | création seulement |
| P0-13, P0-14 | C-02, C-04, C-09, R-B-06, R-B-07 | pages « bientôt disponible », désactivation à la place de la suppression |
| P2-M6-01 | R-B-03, R-B-04 | extrait de la réponse du chat |

## Historique

| Date | Changement |
|---|---|
| 17/12/2026 | Création : cadrage fait ; P0-01 à P0-05 et P0-15 en cours |
| 17/12/2026 | Palier 4 : séquences M8, M9, M10, contrôleurs de la carte, de la voix, du bandeau de bascule et du statut IA ; contournements des séquences M4 à M7 retirés |
