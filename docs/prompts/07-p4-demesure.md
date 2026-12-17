# 07 : démesure, M8 M9 M10 et la vidéo (palier 4)

| | |
|---|---|
| Branche | `a/p4-demesure` |
| Modèle et effort | Opus 5.5, `xhigh` |
| Durée | 15 à 25 h |
| Prérequis | paliers 0 à 2 complets, palier 3 au moins en partie ; assets A2, A3 (et A7 pour la vidéo) ; C-05 d'Isa pour M9 ; R-B-09 d'Anna pour la carte du sens (optionnelle) |

Ce palier est le premier coupé si le temps manque. Ne le commence que si le socle et le palier 2 sont solides.

## Prompt

```text
Session palier 4 : voix du prisme (M8), panne et bascule (M9), carte et finale (M10), vidéo héro. Rôle A. Crée la branche a/p4-demesure depuis main à jour.
Vérifie d'abord dans docs/BACKLOG.md que P0 et le palier 2 sont complets ; sinon, dis-le et arrête-toi (règle 5 de THE_PLAN §0).
Traite les moments dans cet ordre : M10 (carte et finale), M9 (panne), M8 (voix), vidéo. Fais un point avec Antoine après chacun : il peut décider d'arrêter là.

Lis d'abord : docs/THE_PLAN.md §6 M8, M9, M10, §7 palier 4 ; docs/CONTRACTS.md C-05, R-B-09, §6 ; docs/ASSETS.md A2, A3, A7.

M10 (skill /moment m10) :
- page public/galaxy.php : orbite libre (OrbitControls avec amortissement et limites), noms des documents près des constellations (troika, estompés selon la distance), filtres par type, recherche par titre, panneau HTML (liste des documents avec leur nombre de passages ; clic : centrer la constellation) ; clic sur une étoile : M6 ;
- finale : bouton « Finale » : objects/LogoStars.js tire jusqu'à 8 000 points sur la surface du logo (A3) avec MeshSurfaceSampler ; les étoiles y migrent, tiennent 2 s, reviennent ;
- bascule « Constellations / Carte du sens » seulement si get_chunk_coords() existe (R-B-09) ;
- repli : la liste seule ; clavier : tout est faisable depuis la liste.

M9 (skill /moment m09), seulement si C-05 existe (sinon /demande et passer) :
- interrupteur « Simuler une panne » dans public/admin/status.php (require_admin, CSRF, journal chaos_on et chaos_off, expiration 10 min côté C) et statut des fournisseurs (ai_status) ;
- sur tekkos:incident : remplacement du prisme par la version fracturée (A2, même position), écartement des éclats, lueur rouge (3 clignements par seconde au plus), brouillage (aberration chromatique, bruit), bandeau ; au retour des tokens du secours : recomposition (1,2 s), pastille « Secours : <fournisseur> ».

M8 (skill /moment m08) :
- bouton « Écouter la réponse » ; speechSynthesis avec une voix fr-FR ; pulsation du prisme et anneau spectral à chaque événement boundary ; repli à cadence estimée si la voix n'en émet pas ; texte lu sans les marqueurs [n] ; bouton Arrêter ; arrêt à la navigation ; respect de la sourdine ; jamais de lecture automatique.

Vidéo héro (A7) : skill /asset A7 pour préparer la scène ; Antoine lance le rendu et l'encodage (docs/ASSETS.md §5) ; intégration comme fond de la page d'accueil en niveau repli et comme ouverture de la démo.

Tests : préréglages fx-lab m08, m09, m10 ; Playwright : carte utilisable au clavier, finale qui revient à l'état initial, interrupteur de panne absent pour un utilisateur normal (403) ; /perf m10 avec 20 000 étoiles (fixtures) au niveau haute.
Critères : ceux de M8, M9, M10 dans THE_PLAN §6.
Fin : rapport, BACKLOG à jour, message de commit proposé.
```

## Vérifications d'Antoine

- [ ] Carte : tourne autour de la galaxie d'Alice, filtre, ouvre une source.
- [ ] Finale : les étoiles forment le logo puis reviennent.
- [ ] Panne simulée en admin : la réponse arrive quand même, par le secours.
