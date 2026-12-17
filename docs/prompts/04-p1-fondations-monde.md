# 04 : fondations du monde 3D (palier 1)

| | |
|---|---|
| Branche | `a/p1-monde` |
| Modèle et effort | Opus 5.5, `xhigh` |
| Durée | 8 à 10 h (en plusieurs sessions si besoin : reprendre avec `claude --continue`) |
| Prérequis | 03b fusionné ; P0 du jalon en cours terminées ; assets A1 et A6 facultatifs (prisme procédural et `RoomEnvironment` sinon) |

## Prompt

```text
Session palier 1, rôle A. Crée la branche a/p1-monde depuis main à jour.
Avant tout : vérifie dans docs/BACKLOG.md que les tâches P0 du jalon en cours sont faites. Sinon, dis-le à Antoine et attends sa décision (règle 7 de THE_PLAN §0).

Objectif : le monde 3D persistant, mesurable et pilotable, sans aucun moment pour l'instant. À la fin : derrière l'interface, un prisme de verre et la galaxie des constellations d'Alice (données réelles), qui survivent à la navigation htmx, avec quatre niveaux de qualité, le mouvement réduit, et un fx-lab.

Lis d'abord : docs/THE_PLAN.md §3 (direction artistique), §4 en entier, §7 (palier 1) ; docs/CONTRACTS.md §4 (galaxy_data.php) et §6 (événements) ; .claude/rules/three-webgl.md, gsap-motion.md, ui-templates.md.

Répartition (fichiers disjoints ; ne lance en parallèle que des agents qui ne partagent aucun fichier) :
- three-engineer : P1-01, P1-03, P1-04, P1-05, P1-06, P1-07, P1-08 (partie monde), P1-09 (partie JS) ;
- motion-director : P1-02 (bus), P1-11 (cycle de vie des pages), front/src/sequences/eases.js ;
- php-integrator : public/galaxy_data.php, public/fx-lab.php ;
- visual-qa : P1-10 et la vérification finale.
Ordre : (1) P1-01 et P1-03 (three-engineer) en parallèle de P1-02 (motion-director) ; (2) P1-04 à P1-07, en parallèle de galaxy_data.php et fx-lab.php (php-integrator) ; (3) P1-08, P1-09, P1-11 ; (4) P1-10 et vérification.

Détail :
- P1-01 Dépendances (liste avec raisons, attendre l'accord) : three, postprocessing, troika-three-text, gsap, lenis, vite-plugin-glsl ; en dev : stats-gl, lil-gui. Alias Vite si utiles. URL d'assets via import.meta.env.BASE_URL.
- P1-02 front/src/bridge/events.js : noms d'événements de CONTRACTS §6 en constantes ; emit(nom, detail) ; on(nom, fn) qui renvoie la fonction de désabonnement ; once(nom, { timeout }) qui renvoie une promesse rejetée à l'expiration ; types JSDoc des detail ; tests Vitest.
- P1-03 front/src/boot/quality.js : algorithme de THE_PLAN §4.5 sous forme de fonction pure (profil vers niveau) testée avec Vitest ; gouverneur d'images par seconde ; préférence mémorisée ; menu « Effets » dans le pied de page (ui/quality-toggle.js) ; drapeau de mouvement réduit.
- P1-04 front/src/world/World.js, loop.js, camera-rig.js : renderer unique, scène, caméra, boucle sur gsap.ticker, redimensionnement, pause quand l'onglet est caché, perte et restauration du contexte, dispose ; stations de caméra par valeur de data-page (accueil, tableau de bord, documents, chat, carte) avec transition douce sur tekkos:navigate (fondu en mouvement réduit). Monde importé dynamiquement après le premier affichage ; jamais en niveau repli.
- P1-05 world/assets.js : GLTFLoader + MeshoptDecoder, HDRI (RGBE ou HDR selon la version de three) ou RoomEnvironment en repli, cache, progression (servira à M1).
- P1-06 world/postfx.js : bloom, aberration chromatique légère, bruit, vignette, anticrénelage, selon le niveau (rien en basse). Tone mapping au bon endroit selon la doc de postprocessing.
- P1-07 objects/Prism.js : prisme procédural tant que A1 n'existe pas (prisme triangulaire à arêtes biseautées), MeshPhysicalMaterial (transmission, épaisseur, IOR 1,5, dispersion si la version la gère, rugosité faible) ; en basse, verre simulé sans transmission ; légère rotation de dérive ; API publique : glow, pulse(), setState('idle'|'thinking'|'answer'|'alert').
- P1-08 world/layout.js (constellations, déterministe, testé avec Vitest) ; objects/Galaxy.js (un seul Points, shader : couleur par type, scintillement semé, taille selon le DPR ; attributs aType, aSeed, aDist, aHit prêts pour M5) ; public/galaxy_data.php (A) : list_documents() et list_chunk_refs() si elle existe, sinon documents sans étoiles et champ "stars": [] ; front/src/bridge/data.js (récupère et émet tekkos:galaxy) ; fixtures de démonstration front/src/lab/fixtures/demo-galaxy.json (20 documents fictifs, environ 1 500 passages).
- P1-09 public/fx-lab.php (404 si APP_ENV n'est pas local) et front/src/lab/fx-lab.js : paramètres play, seed, quality, data, t, freeze, debug ; presets.js (préréglages « prisme », « galaxie ») ; window.__tekkos (quality, setQuality, play, seek, stats, info) en local seulement.
- P1-10 (visual-qa) tests/e2e/lab/monde.spec.js : captures figées (freeze) du prisme et de la galaxie aux niveaux ultra, haute, basse ; tests/e2e/persistance.spec.js : après trois navigations htmx, le canvas est le même élément et son contexte WebGL n'a pas été perdu.
- P1-11 front/src/bridge/pages.js : cycle de vie de THE_PLAN §4.5 (afterSettle, historyRestore, data-page, montage et démontage des contrôleurs, gsap.context, ScrollTrigger.refresh, focus sur le h1, tekkos:navigate).

Critères d'acceptation du palier :
- le canvas survit aux navigations (test vert) ; en niveau repli, aucun canvas et site intact ; en mouvement réduit, monde immobile ;
- au niveau haute, budgets de THE_PLAN §4.8 tenus sur la machine d'Antoine (mesures dans le rapport) ;
- dispose() ramène la mémoire GPU à son niveau de départ ;
- site construit avec la CSP stricte : aucune violation (le worker de troika passe par blob:) ;
- console vide ; lint et tests verts ;
- si list_chunk_refs() existe : la galaxie d'Alice a exactement autant d'étoiles que de passages (vérifié par une requête de comparaison dans le test).

Fin : rapport (fichiers, mesures par niveau, captures, écarts, demandes), mise à jour de docs/BACKLOG.md, message de commit proposé.
```

## Vérifications d'Antoine

- [ ] Navigue entre les pages : le monde ne se recharge jamais, la caméra glisse d'une station à l'autre.
- [ ] `?quality=repli` : site normal sans 3D. Mouvement réduit activé dans ton système : plus rien ne bouge.
- [ ] `?debug` : stats-gl affiche environ 60 i/s en haute sur ton ordinateur.
- [ ] fx-lab répond en local et 404 en prod (après déploiement).
