# 03a : socle PHP, outillage front, connexion (P0-03, P0-04, P0-05, P0-15)

| | |
|---|---|
| Jalon | H1 → H5 (première moitié) |
| Branche | `a/p0-socle` |
| Modèle et effort | Opus 5.5, `xhigh` |
| Durée | 3 à 4 h |
| Prérequis | prompt 02 (Docker local opérationnel) |

## Prompt

```text
Session palier 0, partie a. Rôle A. Crée la branche a/p0-socle depuis main à jour.
Objectif : un site PHP propre, stylé et sûr, où Alice et Bruno se connectent et se déconnectent. Aucune 3D dans cette session.

Lis d'abord : docs/THE_PLAN.md §0, §2, §3.2 et §3.3 (palette, typographie), §4.4 (PHP côté A), §4.5 (seulement la navigation htmx et la structure #page / #world), §4.7 (CSP), et les critères de P0-03, P0-04, P0-05, P0-15 en §5 ; .claude/rules/php-web.md et .claude/rules/ui-templates.md ; le code de src/db.php (env, db) en lecture seule.

Délègue : php-integrator pour le PHP et les gabarits ; toi, la session principale, pour l'outillage front ; visual-qa pour la vérification finale. Pas deux agents sur les mêmes fichiers.

Tâches :
1. Outillage front. Avant toute installation, liste les paquets (une ligne de raison chacun) et attends l'accord :
   vite, tailwindcss et son plugin Vite, basecoat-css, htmx.org, polices @fontsource (Instrument Serif, Inter, JetBrains Mono ou équivalents libres), eslint, prettier, vitest, @playwright/test, @axe-core/playwright.
   Puis : package.json (scripts dev, build, preview, lint, format, test, e2e) ; vite.config.js (entrée front/src/main.js, sortie public/build, manifest, base /build/ en production, publicDir front/public) ; front/src/styles/tokens.css (palette §3.2) et app.css ; front/src/main.js minimal (styles, configuration htmx, jeton CSRF ajouté aux requêtes htmx) ; configuration ESLint et Prettier. Vérifie chaque API avec Context7.
2. src/web/ : bootstrap.php, session.php, csrf.php, view.php (render, e, json_script, flash), headers.php (CSP de §4.7 en production, version assouplie seulement si VITE_DEV_SERVER est défini), vite.php (vite_tags), auth.php (current_user, require_login, require_admin, login, logout), errors.php (pages 403, 404, 419, 429, 500 sans détail technique ; détail dans error_log), format.php (dates et nombres en français). Les variables APP_* sont lues avec env() d'Anna.
3. templates/ : layout.php (structure <body hx-boost> avec #page pour le contenu, canvas #world vide hors de #page, en-tête, navigation responsive avec menu mobile accessible, zone flash, pied, lien d'évitement, meta htmx-config et meta csrf-token), pages/login.php, pages/dashboard.php (minimal : bonjour, liens vers documents et chat), pages/errors/*.php.
4. Pages : public/index.php (connecté : redirection vers /dashboard.php ; sinon page d'accueil sobre provisoire avec lien de connexion), public/login.php (GET formulaire, POST connexion), public/logout.php (POST et CSRF), public/dashboard.php (require_login).
5. Connexion : e-mail et mot de passe ; password_verify ; message unique « E-mail ou mot de passe incorrect » ; compte désactivé refusé ; compte non validé refusé avec lien de renvoi ; password_needs_rehash ; session_regenerate_id(true) ; log_action() de C si function_exists, sinon rien (note-le dans le rapport) ; limitation des tentatives : avec les colonnes de R-B-08 si elles existent, sinon compteur en session et une ligne dans la demande existante à Anna.
6. bin/create-user.php (CLI) : crée ou met à jour un compte (e-mail, prénom, nom, rôle user ou admin, compte validé), mot de passe demandé sans écho, password_hash. Aucun mot de passe dans le dépôt. Vérifie en local que les comptes Alice et Bruno ont un hachage password_hash valide ; sinon, propose de les recréer en local avec ce script. Crée un compte admin local.
7. Tests : tests/web/ (PHPUnit si Antoine accepte la dépendance de dev, sinon petit lanceur PHP) pour csrf, e(), json_script ; tests/e2e/auth.spec.js : connexion d'Alice, mauvais mot de passe, déconnexion, /dashboard.php sans session vers la connexion, POST sans jeton CSRF en 419.
8. Vérification : npm run build ; php -l sur chaque fichier PHP créé ; npm run test et npm run e2e ; captures (visual-qa) de la connexion et du tableau de bord à 390, 820 et 1440 px ; console sans erreur ; curl -sI http://localhost:8080/login.php pour les en-têtes ; site construit (sans VITE_DEV_SERVER) sans violation de CSP.

Critères d'acceptation : ceux de P0-03, P0-04, P0-05 et la partie « pages d'erreur » de P0-15 (THE_PLAN §5).
Fin : fichiers créés ; vérifications et résultats ; fonctions de B ou C manquantes et demandes créées ; message de commit proposé. Ne pousse pas.
```

## Vérifications d'Antoine

- [ ] Connexion et déconnexion d'Alice et de Bruno en local, sur mobile et ordinateur.
- [ ] Une erreur provoquée (mauvaise base dans `.env` local par exemple) affiche une page 500 humaine, sans détail technique.
- [ ] `git diff --stat` : aucun fichier de B ou C modifié.
- [ ] Tu sais expliquer : CSRF, régénération de session, pourquoi le message d'erreur de connexion est unique.
