---
paths:
  - "assets/**"
  - "front/public/**"
---

# Règles des assets

Référence complète : `docs/ASSETS.md`.

- Rien n'entre dans `front/public/` sans être optimisé (`npx @gltf-transform/cli optimize … --compress meshopt --texture-compress webp` pour les GLB) et listé dans `assets/LICENCES.md` (source, auteur, licence, lien, modifications).
- Budgets : modèles ≤ 3 Mo au total ; prisme ≤ 150 Ko ; HDRI ≤ 1,5 Mo ; sons ≤ 1,5 Mo ; vidéo ≤ 6 Mo par format.
- Noms de nœuds stables (`Prism`, `shard_01`…, `Logo`) : les séquences les utilisent. Les renommer impose de mettre à jour le code.
- Fichiers de travail dans `assets/blender/` (versionnés sous 25 Mo) ; exports bruts dans `assets/export/` (non versionné).
- Avant toute action Blender MCP : enregistrer le `.blend`. Pas de générateur externe payant ou sous licence douteuse sans accord d'Antoine.
- Après chaque nouvel asset : `inspect` avant et après optimisation, aperçu dans fx-lab, taille notée dans le rapport.
