# 06 : mise en scène, M1 M2 M3 et le son (palier 3)

| | |
|---|---|
| Branche | `a/p3-mise-en-scene` |
| Modèle et effort | Opus 5.5, `xhigh` |
| Durée | 15 à 20 h, en plusieurs sessions (une par moment) |
| Prérequis | palier 2 complet et fusionné ; socle P0 du jalon en cours fait ; sons (A8) et images de repli (A9) prêts ou à produire |

## Prompt

```text
Session palier 3 : ouverture (M1), récit de la page d'accueil (M2), plongée après connexion (M3), son. Rôle A. Crée la branche a/p3-mise-en-scene depuis main à jour.
Vérifie d'abord dans docs/BACKLOG.md que le palier 2 est complet et que le socle du jalon en cours est fait ; sinon, dis-le et attends.
Rappel de l'ordre de coupe (THE_PLAN §0) : si le temps manque, M2 saute en premier, puis M3, puis M1, et le son en dernier. Traite donc dans l'ordre inverse, pour avoir le plus de valeur tôt : le son (sound.js, bouton, branchement sur M4, M5 et M7 déjà faits), puis M1, puis M3, puis M2.

Lis d'abord : docs/THE_PLAN.md §3 (direction artistique), §6 M1, M2, M3, §3.5 (son), §7 palier 3 ; docs/ASSETS.md A8, A9.

M1 (skill /moment m01) :
- préchargeur dont le fil de lumière suit la vraie progression du LoadingManager (world/assets.js) ; rayons colorés ; logo TEKKOS dessiné en SVG (MorphSVG ou DrawSVG) en HTML ; bouton « Passer » visible après 1 s et touche Échap ; une fois par session (sessionStorage) ; 4,5 s au plus ;
- le contenu HTML est dans le DOM dès le départ (lecteurs d'écran) ; aucun décalage de mise en page ;
- repli : fondu CSS du logo ; mouvement réduit : logo fixe, fondu 300 ms.

M3 (skill /moment m03) :
- après une connexion réussie suivie d'une navigation htmx vers le tableau de bord (détection : drapeau posé par login.php dans la session, lu une fois) : dispersion des étoiles d'exemple, vol de caméra de la station accueil à la station tableau de bord (1,8 s au plus), apparition des étoiles réelles (galaxy_data.php), cartes du tableau de bord en cascade ;
- toute action utilisateur interrompt le vol ; jamais d'étoiles d'exemple mélangées aux vraies.

M2 (skill /moment m02) :
- page d'accueil publique en cinq chapitres (texte HTML de THE_PLAN §6 M2, en français, accessible sans JS) ; ScrollTrigger scrubé avec Lenis ; le monde en fond avec les fixtures de démonstration, annoncées « exemple » à l'écran ;
- chiffres réels de la configuration (1 000 caractères, chevauchement 150, K) injectés par PHP (json_script), pas écrits en dur ;
- variante mobile (épingles plus courtes) ; mouvement réduit : pas de scrub, fondus à l'entrée ; repli : une image par chapitre (A9) ;
- n'affirme jamais « placées par le sens » si la carte sémantique n'existe pas.

Son (motion-director, à faire en premier) :
- front/src/audio/sound.js avec Howler : sprite A8 (sinon : sons provisoires générés et listés comme tels) ; désactivé par défaut ; bouton « Son » dans l'en-tête, préférence mémorisée ; jamais avant une action utilisateur ;
- branchement aux séquences existantes (M4, M5, M7) par des repères (labels) de leurs timelines, puis à M1, M3 (et M9 plus tard) au fur et à mesure.

Assets : si A8 ou A9 manquent, liste précisément ce qu'il faut (durée, ambiance, format) et propose /asset ou une source CC0 ; ne télécharge rien sans accord.

Tests : préréglages fx-lab m01, m02, m03 ; Playwright : M1 passable et unique par session, M2 lisible sans JS, M3 interrompu par un clic ; captures ; mesure /perf sur la page d'accueil (défilement) au niveau haute et basse.
Critères : ceux de M1, M2, M3 dans THE_PLAN §6.
Fin : rapport, BACKLOG à jour, message de commit proposé.
```

## Vérifications d'Antoine

- [ ] Ouvre le site dans une fenêtre privée : ouverture, puis défilement de l'accueil sur ordinateur et sur téléphone.
- [ ] Connexion : la plongée est fluide et s'arrête si tu cliques.
- [ ] Son coupé par défaut ; activé, il reste discret.
