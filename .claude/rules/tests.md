---
paths:
  - "tests/**"
  - "playwright.config.*"
  - "vitest.config.*"
---

# Règles de tests

## Playwright (`tests/e2e/`)
- Trois projets de fenêtre : 390 × 844 (mobile), 820 × 1180 (tablette), 1440 × 900 (bureau).
- Connexions préparées une fois (`storageState` dans `tests/e2e/.auth/`, non versionné) pour Alice, Bruno et l'admin. Mots de passe lus dans des variables d'environnement de test, jamais écrits dans le dépôt.
- E-mails : lus dans Mailpit (API HTTP sur `http://localhost:8025`, vérifier les routes dans sa documentation).
- Suite des droits (obligatoire) : pour chaque point d'entrée qui prend un identifiant, Bruno reçoit 404 sur les ressources d'Alice ; un utilisateur reçoit 403 sur `/admin/`.
- Chaque test vérifie aussi l'absence d'erreur console (écouteur `page.on('console')` et `pageerror`).
- Accessibilité : `@axe-core/playwright` sur les pages principales, aucune violation `serious` ou `critical`.
- Tests qui appellent un fournisseur payant (LLM, embeddings) : étiquette `@ia`, exclus par défaut (`--grep-invert @ia`).

## Captures fx-lab (`tests/e2e/lab/`)
- URL : `/fx-lab.php?play=<id>&seed=1&quality=haute&data=demo&t=<s>&freeze=1`, une capture par étiquette de séquence.
- Références visuelles produites sur la machine d'Antoine (GPU réel), pas en CI. Seuil de différence toléré, documenté dans le test.

## Vitest (`tests/front/`)
- Logique pure : bus, détection de qualité, parseur SSE, parseur de citations, disposition des constellations, formats français, rng.
- Pas de WebGL dans Vitest : tester les objets 3D par leur logique (création, `dispose` qui appelle bien `dispose` des ressources), avec des doublures.

## PHP (`tests/web/`)
- PHPUnit si l'équipe accepte la dépendance de dev, sinon un petit lanceur PHP sans dépendance.
- Cibles : CSRF, `e()`, `json_script()`, validation, jetons (génération, hachage, expiration), `human_error()`.

## Données de test
Jamais de données personnelles réelles. Comptes de test : Alice, Bruno, admin. Corpus de test : documents inventés ou libres de droits.
