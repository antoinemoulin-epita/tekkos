---
paths:
  - "front/src/sequences/**"
  - "front/src/ui/**"
  - "front/src/audio/**"
---

# Règles d'animation (GSAP, Lenis, son)

Vérifier les API de GSAP et Lenis avec Context7 avant usage.

## Installation
- Paquet npm `gsap` unique (les plugins sont inclus et gratuits) ; plugins enregistrés **une seule fois** dans `front/src/sequences/eases.js` (avec les courbes CustomEase nommées `prism.out`, `light.snap`, `drift`).
- Lenis branché sur le ticker de GSAP (une seule boucle), et `ScrollTrigger.update` appelé au défilement de Lenis.

## Une séquence = un module
```js
// front/src/sequences/m05-question.js
export const meta = { id: 'm05', titre: 'Question', palier: 2, labels: ['condense', 'travel', 'shock', 'ignite', 'threads', 'answer'] };
export function build(ctx) { /* renvoie une gsap.timeline({ paused: true }) étiquetée */ }
```
- `build(ctx)` reçoit `{ world, ui, bus, quality, motion }` et renvoie une **timeline en pause**, avec une étiquette par temps fort (celles de `meta.labels`), pour que fx-lab et les tests puissent y sauter.
- Les séquences pilotées par le serveur attendent les événements avec `bus.once(nom, { timeout })` ; à l'expiration, état d'erreur propre (jamais d'attente infinie).

## Contexte et nettoyage
- Chaque contrôleur de page et chaque séquence travaille dans un `gsap.context()` et le `revert()` au démontage.
- `gsap.matchMedia()` pour le mouvement réduit et les points de rupture mobiles.
- Une nouvelle action tue la séquence en cours (`tl.kill()`) et repart d'un état stable : aucune animation fantôme.

## Ce qu'on anime
- Interface : `transform` et `opacity` uniquement (pas `width`, `height`, `top`, `left`).
- Monde : uniquement par les API publiques des objets (voir three-webgl.md).
- SplitText : rétablir le texte d'origine après l'animation (`revert()`), et garder le texte lisible par les lecteurs d'écran (vérifier l'option d'accessibilité de SplitText dans la doc).

## Règles de mise en scène (THE_PLAN §3.4)
- La mise en scène ne retarde jamais une information de plus de 800 ms.
- Une seule chose spectaculaire à la fois ; l'interface reste lisible.
- Pas plus de 3 flashs par seconde.
- Mouvement réduit : pas de vol de caméra ni de défilement scrubé, fondus de 200 ms au plus, mêmes informations.

## Son
- Uniquement via `front/src/audio/sound.js` (Howler) ; désactivé par défaut ; jamais avant une action de l'utilisateur ; respecte la sourdine.
