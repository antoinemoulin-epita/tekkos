---
name: asset
description: "Produit un asset de docs/ASSETS.md (A1 prisme, A2 prisme fracturé, A3 logo 3D, A5 anneaux, A6 HDRI, A7 scène de la vidéo héro) avec Blender MCP, l'exporte, l'optimise avec gltf-transform, vérifie budgets et licence."
argument-hint: "<A1 à A9>"
disable-model-invocation: true
context: fork
agent: asset-pipeline
background: false
---

# Production de l'asset $0

1. Vérifier que le serveur MCP `blender` est connecté (`/mcp`). S'il ne l'est pas : s'arrêter et renvoyer Antoine à `docs/ASSETS.md` §2.
2. Lire la ligne de `$0` dans `docs/ASSETS.md` §1 (fichier final, usage, budget) et son prompt en §5.
3. **Enregistrer le fichier Blender courant avant toute action**, sous le nom prévu dans `assets/blender/`.
4. Construire l'asset par étapes en suivant le prompt ; regarder le résultat après chaque étape importante.
5. Contrôler : triangles, noms des objets, origines, échelle appliquée, normales.
6. Exporter en GLB dans `assets/export/` (conventions §3), puis optimiser vers `front/public/` (§4) et lancer `inspect` avant et après.
7. Mettre à jour `assets/LICENCES.md`.
8. Rendre : fichiers, tailles, triangles, comparaison au budget, captures ou descriptions des vues, écarts.

Ne jamais lancer de rendu Cycles long ni utiliser un générateur externe sans accord explicite d'Antoine.
