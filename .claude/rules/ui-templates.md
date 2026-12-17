---
paths:
  - "templates/**"
  - "front/src/ui/**"
  - "front/src/styles/**"
  - "front/src/bridge/**"
---

# Règles d'interface (HTML, CSS, JS d'interface)

## Fonctionne sans JS, s'améliore avec
- Chaque formulaire marche en POST classique. htmx (`hx-boost`) et les modules de `front/src/ui/` ne font qu'améliorer.
- Le contenu de la page est dans `#page` ; le canvas `#world` est hors de `#page` et n'intercepte pas les clics (`pointer-events: none`), sauf sur la page carte.
- Aucune information n'existe seulement dans la 3D : sources, distances, nombre de passages, erreurs sont toujours aussi en HTML.

## Accessibilité
- Un `h1` par page ; après une navigation htmx, le focus va sur le `h1` (ou sur le message flash s'il y en a un).
- Lien d'évitement vers le contenu ; navigation au clavier complète ; anneau de focus visible (`--c-focus`).
- Chaque champ a un `label` ; les erreurs sont liées par `aria-describedby` ; `aria-invalid="true"` sur les champs en erreur.
- Contraste du texte ≥ 4,5:1 ; cibles tactiles ≥ 44 × 44 px.
- La couleur ne porte jamais seule une information (types de documents : couleur + étiquette + icône).
- Réponse du chat : zone `aria-live="polite"` mise à jour par phrase terminée, pas à chaque morceau.
- Animations : respecter `prefers-reduced-motion` (géré par `boot/quality.js` et `gsap.matchMedia`).

## Responsive
- Conception mobile d'abord ; vérification à 360, 390, 820 et 1440 px.
- Aucun défilement horizontal ; les tableaux deviennent des listes empilées sous 640 px.
- Navigation mobile : menu accessible (bouton avec `aria-expanded`, Échap ferme).

## Styles
- Composants Basecoat d'abord, utilitaires Tailwind ensuite ; jetons de `front/src/styles/tokens.css` (palette de THE_PLAN §3.2).
- Pas de style en ligne dans les gabarits (CSP) ; les styles dynamiques passent par des classes ou par `element.style` en JS.
- Polices auto-hébergées uniquement.

## Textes
- Français clair et court, vouvoiement. Pas de message technique.
- Nombres et dates au format français avec `Intl` : `0,43`, `10 Mo`, `17 déc. 2026`.
- États prévus pour chaque liste et chaque action : vide, chargement, succès, erreur.

## Sécurité côté navigateur
- Texte venant du serveur, des documents ou du modèle : `textContent` ou nœuds construits. **Jamais `innerHTML`** avec ces données.
- Chaque requête htmx ou fetch qui modifie envoie l'en-tête `X-CSRF-Token` (lu dans la balise meta).
- Configuration htmx : `allowEval: false`, `includeIndicatorStyles: false`, `selfRequestsOnly: true`.
- Le flux du chat utilise `fetch` en POST avec `AbortController` ; une nouvelle question annule la précédente.

## Événements
L'interface communique avec le monde uniquement par les événements `tekkos:*` de `bridge/events.js` (liste : CONTRACTS §6). Pas d'import direct de modules de `front/src/world/` depuis `front/src/ui/`.
