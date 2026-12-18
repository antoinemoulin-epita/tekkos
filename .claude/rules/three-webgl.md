---
paths:
  - "front/src/world/**"
  - "front/src/objects/**"
  - "front/src/shaders/**"
  - "front/src/lab/**"
---

# Règles Three.js et WebGL

Vérifier toute API de three, postprocessing, troika-three-text ou pdfjs-dist avec Context7 avant de l'utiliser : les noms et réglages changent d'une version à l'autre.

## Rendu
- **Un seul** `WebGLRenderer` (créé par `World.js`), **une seule** boucle : `gsap.ticker`. Aucun objet ne lance son propre `requestAnimationFrame`.
- Gestion des couleurs : sortie sRGB ; les couleurs de la palette sont des valeurs sRGB passées à `Color` (three gère la conversion). Le tone mapping se règle selon la documentation de postprocessing (en général dans le composer, pas sur le renderer) : vérifier.
- DPR plafonné par niveau : 2 (ultra), 1,5 (haute), 1 (basse).
- Pas de matériau en transmission (verre) : le prisme est un prisme de lumière en particules fines (décision du 17/12/2026, le verre rendait comme un bloc opaque). Tout le monde suit la même facture : particules de 1 à 2,5 px, nettes, mélange additif, silhouette née de la densité.
- Une seule lumière directionnelle (`world/light.js`, fixée dans le repère de la caméra) et une seule rampe chaude (`shaders/chunks/warm-light.glsl`) pour tout le décor et le prisme. Pas de bleu-vert dans le décor : le bleu froid est réservé à « introuvable » (M7), le rouge à la panne (M9).
- Pause quand l'onglet est caché (`visibilitychange`) ; gestion de `webglcontextlost` et `webglcontextrestored`.
- Compiler les shaders avant la première séquence (`renderer.compile(scene, camera)`), pour éviter une saccade au premier effet.

## Objets (`front/src/objects/*.js`)
- Constructeur : `new X(ctx)` avec `ctx = { renderer, scene, camera, quality, assets, rng, bus }`.
- Exposent : `object3d`, `update(dt, t)`, `setQuality(level)`, `dispose()`, et une API publique de paramètres animables (accesseurs ou objet proxy) que les séquences utilisent. Les séquences ne touchent jamais directement aux uniforms ni aux internes.
- Aucune allocation dans `update()` : vecteurs, couleurs et matrices de travail créés une fois au niveau du module.
- `dispose()` libère géométries, matériaux, textures et cibles de rendu ; vérifier avec `renderer.info.memory` que les compteurs reviennent à leur valeur de départ.
- Pas d'écoute du DOM dans un objet : les événements arrivent par le bus, via `World`.

## Galaxie
- Un seul `Points` (ou un `InstancedMesh` de quads) pour toutes les étoiles et le décor (orbe, bande de l'anneau, halo) : **un appel de dessin**.
- Attributs : `position`, `aType` (0 pdf, 1 docx, 2 txt), `aSeed`, `aDist` (distance à la question, 1 par défaut), `aHit` (rang dans le top-K, 0 sinon).
- Mélange additif, `depthWrite: false`. Mise à jour partielle des attributs (`addUpdateRange` ou équivalent selon la version).
- Disposition déterministe en anneau (`world/layout.js`) : mêmes positions à chaque visite pour les mêmes données ; quand les segments changent (dépôt, suppression), les étoiles glissent le long de l'anneau, jamais par un saut.

## Shaders
- Fichiers `.vert.glsl` et `.frag.glsl` importés avec vite-plugin-glsl ; morceaux communs dans `shaders/chunks/` (`#include`).
- Noms : uniforms `uTime`, `uShockRadius`… ; attributs `aDist`… ; varyings `vColor`….
- Pas de boucles longues ni de branches coûteuses dans le fragment shader des étoiles.

## Données et hasard
- Aucun appel réseau depuis `world/` ou `objects/` : tout arrive par les événements (`tekkos:galaxy`, `tekkos:retrieval`…).
- Tirages aléatoires via `rng.js` (semé par `?seed=`), pour que fx-lab et les captures soient reproductibles.

## Qualité et budgets
- Chaque objet sait se dégrader (`setQuality`) : nombre de particules, post-traitement, interaction du pointeur, étiquettes.
- Budgets : THE_PLAN §4.8. Mesurer avec `renderer.info` et stats-gl (`?debug`).
- Tester chaque changement dans fx-lab aux niveaux ultra, haute et basse, et vérifier que la page fonctionne en repli (sans monde).

## URL d'assets
Toujours construites avec `import.meta.env.BASE_URL` (les assets de `front/public/` sont servis sous `/build/` en production).
