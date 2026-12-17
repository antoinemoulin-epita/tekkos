# ASSETS : modèles 3D, images, sons, vidéo

Principe : **peu d'assets, très soignés**. Tout ce qui peut être procédural l'est : prisme, galaxie, sonde, onde, fils, capsule, feuille de papier. Les assets ne servent que là où un modèle fait vraiment mieux que le code.

**Décembre 2026 : prisme de lumière en particules.** Le prisme n'est plus un objet en verre : c'est un nuage de grains tiré sur la surface d'un prisme aux arêtes arrondies (`front/src/objects/prism-sampling.js`, THE_PLAN §3.1), et sa panne (M9) écarte ces grains par éclats calculés en code (cellules de Voronoï). Le GLB du prisme (A1), celui du prisme fracturé (A2) et l'HDRI de ses reflets (A6) ne sont donc **plus nécessaires** ; leurs fiches sont gardées ci-dessous pour mémoire, et ne sont pas à produire. Le prompt de la vidéo héro (A7) doit partir d'un prisme de particules (instances ou système de particules dans Blender) plutôt que d'un prisme de verre.

## 1. Liste et budgets

| Id | Fichier final | Usage | Budget | Palier |
|---|---|---|---|---|
| A1 | ~~`front/public/models/prism.glb`~~ | abandonné : prisme de lumière en particules (procédural) | | |
| A2 | ~~`front/public/models/prism-shards.glb`~~ | abandonné : éclats de grains calculés en code (M9) | | |
| A3 | `front/public/models/logo.glb` | logo 3D : fin de M1, finale de M10 | un seul mesh, ≤ 15 000 triangles, ≤ 300 Ko | 3 |
| A4 | procédural | feuille de papier (`PlaneGeometry` 20 × 28 segments), M4 | | 2 |
| A5 | `front/public/models/rings.glb` | anneaux d'astrolabe autour de la carte (option) | ≤ 8 000 triangles | 4, option |
| A6 | ~~`front/public/hdri/studio-1k.hdr`~~ | abandonné : plus de verre, donc plus de reflets ni de carte d'environnement | | |
| A7 | `front/public/video/hero.mp4` et `hero.webm` | page d'accueil en niveau repli, ouverture de la démo | 1080p, 8 à 12 s en boucle, ≤ 6 Mo chacun | 4 |
| A8 | `front/public/audio/tekkos-sprite.webm`, `.mp3`, `.json` | sons | ≤ 1,5 Mo au total | 3 |
| A9 | `front/public/img/repli-*.webp` | une image par chapitre de M2 en niveau repli | ≤ 150 Ko chacune | 3 |

Totaux : modèles ≤ 3 Mo. Rien n'entre dans `front/public/` sans être optimisé et listé dans `assets/LICENCES.md`.

## 2. Installer Blender MCP (une fois, par Antoine)

Prérequis : Blender 3.0 ou plus récent (4.x conseillé), Python 3.10+, `uv` installé avec l'installeur officiel (pas `pip install uv`).

1. Installer le module complémentaire : `uvx mcp-for-blender install-addon`, puis dans Blender : Edit > Preferences > Add-ons, activer « Interface: MCP for Blender ».
2. Dans la vue 3D de Blender : touche N, onglet « MCP for Blender », choisir les fonctions voulues, puis « Connect to Claude ».
3. Ajouter le serveur à Claude Code **pour toi seulement** (pas dans le `.mcp.json` du dépôt) :
   ```bash
   claude mcp add blender uvx mcp-for-blender
   ```
4. Vérifier : dans Claude Code, `/mcp` doit lister `blender` comme connecté.

Sécurité, à respecter :
- le serveur exécute du Python arbitraire dans Blender et sa connexion n'a ni authentification ni chiffrement : uniquement sur ta machine, jamais exposé sur un réseau public ;
- **toujours enregistrer le fichier `.blend` avant** de laisser Claude agir (le module le recommande lui-même) ;
- désactiver la télémétrie (outil `disable_telemetry`) ;
- les générateurs externes (Tripo, Hunyuan3D, Hyper3D, Meshy, images, vidéo, rendu cloud) peuvent coûter ou imposer une licence : ne pas les utiliser sans accord d'Antoine, et noter toute source dans `assets/LICENCES.md`.

## 3. Conventions Blender vers GLB

- Unités : 1 unité = 1 m. Le prisme mesure environ 1 m de haut. Échelle et rotation appliquées (Ctrl+A).
- Axe vertical : +Y à l'export (réglage par défaut de l'exporteur glTF).
- Modificateurs appliqués à l'export, normales propres, biseaux plutôt qu'arêtes vives (le verre a besoin d'arêtes qui accrochent la lumière).
- Noms explicites : `Prism`, `shard_01` à `shard_48`, `Logo`.
- Origines : prisme au centre de masse ; **chaque éclat à son propre centre** (Object > Set Origin > Origin to Geometry), pour animer l'explosion depuis le centre.
- Ni caméra ni lumière dans les GLB.
- Matériaux : un matériau `Glass` simple, seulement comme repère. Le vrai verre est défini en code (`MeshPhysicalMaterial` : transmission, épaisseur, IOR, dispersion).
- Export : glTF Binary (`.glb`), sélection seule, modificateurs appliqués, sans animation (sauf demande), sans compression (on compresse ensuite).
- Fichiers de travail : `assets/blender/*.blend` (versionnés s'ils font moins de 25 Mo, sinon stockés sur le Drive de l'équipe avec le lien dans `assets/README.md`) ; exports bruts dans `assets/export/` (non versionné).

## 4. Optimisation

```bash
npx @gltf-transform/cli inspect assets/export/prism.glb
npx @gltf-transform/cli optimize assets/export/prism.glb front/public/models/prism.glb \
  --compress quantize --texture-compress webp
npx @gltf-transform/cli inspect front/public/models/prism.glb
```
**Pas de meshopt ni de draco.** Leurs décodeurs sont en WebAssembly, que la CSP stricte de production bloque (`script-src 'self'`, sans `'wasm-unsafe-eval'` : voir `docs/architecture/API-VERIFIEES.md` §3.5). On garde donc la quantification seule (`--compress quantize`, extension `KHR_mesh_quantization`, lue nativement par `GLTFLoader`) et des textures WebP. Côté three : `GLTFLoader` simple, sans `setMeshoptDecoder` ni `setDRACOLoader` (`front/src/world/assets.js`).

Vérifier les options avec `npx @gltf-transform/cli optimize --help` (elles évoluent), en particulier la simplification appliquée par défaut, qui ne doit pas abîmer les biseaux du prisme. Les GLB sont importés dans le code avec le suffixe `?url` de Vite (pas avec `import.meta.env.BASE_URL` seul, qui ne marche qu'au build).

Contrôles après optimisation : nombre de triangles, taille du fichier, noms des nœuds conservés (les séquences les utilisent), bornes (`inspect`), aperçu dans fx-lab.

## 5. Prompts Blender MCP

À utiliser dans une session Claude Code avec l'agent `asset-pipeline`, ou avec le skill `/asset <id>`.

### A1 : prisme (abandonné, gardé pour mémoire)
```text
Avant toute action, enregistre le fichier courant sous assets/blender/prism.blend.
Crée un prisme triangulaire droit en verre : hauteur 1,0 m, base en triangle équilatéral de 0,62 m de côté,
centré à l'origine, axe vertical +Z dans Blender (deviendra +Y à l'export).
Biseau sur toutes les arêtes : 2 segments, 4 mm. Ombrage lisse avec normales automatiques, sans artefacts sur les faces planes.
Moins de 5 000 triangles. Matériau « Glass » : Principled BSDF, transmission 1, IOR 1,5, rugosité 0,02.
Nomme l'objet « Prism ». Applique échelle et rotation.
Prends trois vues (face, trois-quarts, dessus) pour vérifier les biseaux.
Exporte en GLB dans assets/export/prism.glb selon docs/ASSETS.md §3 (sélection seule, modificateurs appliqués,
sans caméra ni lumière, sans compression). Donne le nombre de triangles final.
```

### A2 : prisme fracturé (abandonné, gardé pour mémoire)
```text
Enregistre d'abord sous assets/blender/prism-shards.blend (copie du prisme).
Duplique « Prism » en « PrismShards ». Fracture-le en 40 éclats environ (extension Cell Fracture de Blender 4.2+,
ou méthode équivalente si elle n'est pas disponible : dis-moi laquelle). Les éclats doivent se recoller parfaitement
dans la forme du prisme. Renomme-les shard_01 à shard_NN dans l'ordre de leur hauteur.
Place l'origine de chaque éclat en son centre géométrique. Supprime l'objet d'origine de cet export.
Moins de 20 000 triangles au total. Vérifie en vue trois-quarts que la forme recollée est identique au prisme.
Exporte en GLB dans assets/export/prism-shards.glb.
```

### A3 : logo 3D
```text
Enregistre d'abord sous assets/blender/logo.blend.
Crée le mot « TEKKOS » en texte 3D avec la police Instrument Serif (fichier .ttf sous licence OFL fourni dans
assets/fonts/ ; arrête-toi et demande-le s'il est absent). Extrusion 0,08 m, biseau 0,01 m, 2 segments.
Convertis en un seul mesh « Logo », centré à l'origine, largeur 2,4 m. Moins de 15 000 triangles, sans faces internes.
Ce mesh sert à tirer des points sur sa surface : surfaces propres, pas de géométrie dupliquée.
Exporte en GLB dans assets/export/logo.glb.
```

### A6 : HDRI (abandonnée, gardée pour mémoire)
```text
Cherche sur Poly Haven (outil search_assets) une HDRI de studio sombre, lumière douce et quelques sources ponctuelles
qui donneront de beaux reflets dans un prisme de verre. Licence CC0 obligatoire. Propose-moi 3 choix avec leur nom
et leur lien avant d'importer quoi que ce soit. Après mon choix : version 1k au format .hdr, copiée dans
front/public/hdri/studio-1k.hdr, et une ligne dans assets/LICENCES.md.
```

### A7 : vidéo héro (rendu lancé par Antoine)
```text
Enregistre d'abord sous assets/blender/hero.blend.
Mets en scène le prisme (A1) dans un espace sombre avec un champ d'étoiles en particules ou instances,
l'HDRI A6 en éclairage, une caméra qui tourne lentement en trois-quarts sur 10 s à 30 i/s, boucle parfaite
(première et dernière image identiques). Cycles, 128 échantillons, débruitage, 1920 × 1080, sortie en séquence PNG
dans assets/export/hero/. Ne lance PAS le rendu : prépare la scène, montre-moi 3 images clés (outil look) et
donne-moi la commande ou le bouton pour lancer le rendu moi-même.
```
Encodage après rendu (par Antoine) :
```bash
ffmpeg -framerate 30 -i assets/export/hero/%04d.png -c:v libx264 -crf 22 -preset medium -pix_fmt yuv420p -movflags +faststart front/public/video/hero.mp4
ffmpeg -framerate 30 -i assets/export/hero/%04d.png -c:v libvpx-vp9 -crf 34 -b:v 0 front/public/video/hero.webm
```

### A8 : sons
Sources possibles : Freesound (filtre CC0), banques libres de droits dont la licence autorise la publication web. Chaque son est noté dans `assets/LICENCES.md` (source, auteur, licence, lien). Assemblage en sprite (un fichier + un JSON de positions) pour Howler.

## 6. Licences

`assets/LICENCES.md` contient un tableau : asset, fichier, source, auteur, licence, lien, modifications. Un asset sans ligne dans ce tableau n'est pas publié.
