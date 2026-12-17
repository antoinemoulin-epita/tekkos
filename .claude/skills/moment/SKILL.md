---
name: moment
description: "Crée ou complète l'ossature d'un moment du spectacle « Le Prisme » (M1 à M10) à partir de sa fiche dans docs/THE_PLAN.md §6 : séquence GSAP étiquetée, préréglage fx-lab, capture Playwright, variantes mouvement réduit et mobile."
argument-hint: "<m01 à m10>"
disable-model-invocation: true
---

# Ossature du moment $0

1. **Lire** la fiche du moment `$0` dans `docs/THE_PLAN.md` §6 (déroulé, données, assets, replis, critères d'acceptation), §3.4 (règles de mouvement), et les événements concernés dans `docs/CONTRACTS.md` §6. Si le moment appartient à un palier dont les prérequis ne sont pas faits (voir `docs/BACKLOG.md`), le dire et s'arrêter.

2. **Lister** ce qui existe déjà : objets 3D nécessaires dans `front/src/objects/`, API publiques disponibles, fixtures dans `front/src/lab/fixtures/`. Ce qui manque côté objets va à l'agent three-engineer, pas dans la séquence.

3. **Créer** `front/src/sequences/$0-<nom-court>.js` :
   - `export const meta = { id: '$0', titre, palier, labels: [...] }` avec une étiquette par temps fort de la fiche ;
   - `export function build(ctx)` qui renvoie une `gsap.timeline({ paused: true })` portant ces étiquettes ;
   - les attentes d'événements serveur via `ctx.bus.once(nom, { timeout })` avec un état d'erreur ;
   - la variante mouvement réduit et, si besoin, la variante mobile (`gsap.matchMedia`) ;
   - en tête de fichier, en commentaire, la liste des critères d'acceptation de la fiche.

4. **Enregistrer** la séquence dans `front/src/sequences/index.js` et ajouter un préréglage dans `front/src/lab/presets.js` (données de démonstration, caméra, niveau par défaut).

5. **Test de capture** `tests/e2e/lab/$0.spec.js` : une capture par étiquette via `/fx-lab.php?play=$0&seed=1&quality=haute&data=demo&t=<instant>&freeze=1`, plus une vérification sans erreur console.

6. **Vérifier** : `npm run lint`, `npm run test`, lecture du préréglage dans fx-lab, saut à chaque étiquette, mouvement réduit émulé, interruption au milieu.

7. **Rendre** : fichiers créés, étiquettes avec leurs instants, ce qui manque (objets, données, fonctions de B ou C avec la demande créée), critères d'acceptation déjà satisfaits et restants.
