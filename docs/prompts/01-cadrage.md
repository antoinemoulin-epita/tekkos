# 01 : cadrage (architecture, backlog, demandes)

| | |
|---|---|
| Branche | `a/cadrage` |
| Modèle et effort | Fable 5.2 (`/model fable`) ou Opus 5.5, effort `xhigh` |
| Mode | plan, puis acceptation des écritures **uniquement dans `docs/`** |
| Durée | 1 à 2 h |
| Prérequis | kit installé (prompt 00) |

## Prompt

```text
Session de cadrage pour la partie A de Tekkos (rôle A, Antoine). Tu ne modifies aucun code : tu produis seulement des documents dans docs/.

1. Lis dans cet ordre : CLAUDE.md, CLAUDE.local.md, docs/THE_PLAN.md (en entier), docs/CONTRACTS.md, docs/ASSETS.md, docs/DEMO.md, docs/requests/INDEX.md et les deux demandes du 17/12, docs/private/cahier-des-charges.txt. Regarde la slide 7 de docs/private/PROJET_WEB.pdf (jalons par rôle) et docs/private/partie-B-recap.pdf (récap d'Anna).

2. Lis tout le code existant du dépôt, sur main et sur les branches des autres (git fetch puis git show <branche>:<fichier>, sans changer de branche). Relève chaque écart entre le code et docs/CONTRACTS.md (signatures, retours, codes d'erreur, schéma).

3. Vérifie avec Context7 les points d'API qui conditionnent l'architecture, et note la version de chaque bibliothèque :
   - htmx 2 : hx-boost avec hx-target et hx-select, hx-preserve, événements afterSettle et historyRestore, options allowEval, includeIndicatorStyles, selfRequestsOnly ;
   - GSAP : paquet unique avec plugins (ScrollTrigger, SplitText et son option d'accessibilité, Flip, MorphSVG, CustomEase, DrawSVG), intégration avec Lenis ;
   - three : MeshPhysicalMaterial (transmission, thickness, ior, dispersion), mise à jour partielle d'attributs, MeshSurfaceSampler, chargement GLB avec MeshoptDecoder ;
   - postprocessing (pmndrs) : où se fait le tone mapping, bloom, aberration chromatique ;
   - troika-three-text ; pdfjs-dist (worker avec Vite, isEvalSupported) ;
   - Vite (intégration à un backend : manifest, base, publicDir) ; Tailwind 4 avec Vite ; Basecoat (import CSS et JS).
   Si une hypothèse de THE_PLAN.md est fausse ou obsolète, signale-la avec la source.

4. Produis :
   a. docs/architecture/ARCHITECTURE.md : architecture réelle de la partie A. Arborescence finale ; rôle de chaque module ; API publiques prévues des objets 3D et des séquences ; flux page par page ; diagrammes Mermaid : cycle de vie d'une page htmx avec le canvas persistant, parcours d'une question (interface, SSE, monde), parcours d'un dépôt. Une section « Écarts avec THE_PLAN » (décision, raison) et une section « Questions ouvertes ».
   b. docs/BACKLOG.md : toutes les tâches de THE_PLAN §5 et §7 dans un tableau (id, titre, palier, jalon, dépend de, statut « à faire », estimation, prompt), plus celles que tu ajoutes, marquées « ajoutée ».
   c. Pour chaque fonction de B ou C nécessaire à A qui n'est pas déjà couverte par les deux demandes existantes : une demande avec le skill /demande.
   d. docs/architecture/RISQUES.md : les 10 risques principaux (probabilité, impact, parade), à partir de THE_PLAN §11 et de ce que tu as découvert.

5. Termine par un résumé court : écarts trouvés, hypothèses corrigées, décisions qu'Antoine doit prendre (chaque option décrite concrètement : ce qu'elle change, à quoi ressemble le résultat, ce qu'elle coûte), demandes créées, ordre d'exécution confirmé ou corrigé.

Contraintes : aucune écriture hors de docs/ ; aucune installation de paquet ; quand une information manque, écris-la dans « Questions ouvertes » au lieu de l'inventer.
```

## Vérifications d'Antoine

- [ ] `docs/architecture/ARCHITECTURE.md`, `docs/BACKLOG.md`, `docs/architecture/RISQUES.md` existent et sont lisibles.
- [ ] Les écarts relevés avec le code d'Anna sont réels (ouvre les fichiers cités).
- [ ] Tu as tranché les décisions listées à la fin, et le plan est mis à jour si tu as changé quelque chose.
- [ ] Les nouvelles demandes (s'il y en a) sont envoyées.
- [ ] `git diff --stat` : seuls des fichiers de `docs/` ont changé.
