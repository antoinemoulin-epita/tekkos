---
name: objet-3d
description: "Crée l'ossature d'un objet 3D de « Le Prisme » dans front/src/objects avec le contrat commun (constructeur à contexte, update, setQuality, dispose, API animable), ses shaders, son réglage de debug et ses tests."
argument-hint: "<NomEnPascalCase> [rôle de l'objet]"
disable-model-invocation: true
---

# Nouvel objet 3D : $0

Rôle demandé : $ARGUMENTS

1. Lire `.claude/rules/three-webgl.md`, le moment de `docs/THE_PLAN.md` §6 qui utilise cet objet, et les budgets §4.8. Vérifier via Context7 les API de three utilisées.

2. Créer `front/src/objects/$0.js` :
   - classe `$0` ; `constructor(ctx)` avec `ctx = { renderer, scene, camera, quality, assets, rng, bus }` ;
   - `object3d` (groupe racine ajouté à la scène par `World`), `update(dt, t)`, `setQuality(level)`, `dispose()` ;
   - API publique animable documentée en JSDoc (accesseurs ou objet `params`), utilisée par les séquences ;
   - aucune allocation dans `update()` ; aucune écoute du DOM ; aucun appel réseau.

3. Si l'objet a des shaders : `front/src/shaders/<nom>.vert.glsl` et `.frag.glsl`, morceaux communs dans `shaders/chunks/`.

4. Réglages de debug : dossier lil-gui affiché seulement avec `?debug`.

5. Enregistrer l'objet dans `World.js` (création selon la page ou à la demande) et ajouter un préréglage fx-lab qui le montre seul.

6. Test Vitest `tests/front/objects/$0.test.js` : création sans WebGL (doublures), `setQuality` sur chaque niveau, `dispose()` qui libère chaque géométrie, matériau et texture créés.

7. Vérifier dans fx-lab aux niveaux ultra, haute, basse ; mesurer appels de dessin, triangles, mémoire avant et après `dispose()`.

8. Rendre : fichiers, API publique (signatures), mesures comparées aux budgets.
