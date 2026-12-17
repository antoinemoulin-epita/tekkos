---
paths:
  - "public/**/*.php"
  - "src/web/**/*.php"
  - "templates/**/*.php"
  - "bin/create-user.php"
---

# Règles PHP de la partie A (pages, comptes, contrôleurs minces)

## Structure d'une page `public/x.php`
1. `require_once __DIR__ . '/../src/web/bootstrap.php';` (ou `/../../src/web/` dans `public/admin/`)
2. Garde d'accès : `require_login()` ou `require_admin()`.
3. POST : `csrf_check()` puis validation, appel d'**une** fonction (A, B ou C), `log_action()` si l'action est à journaliser, redirection avec message flash (motif POST, redirection, GET).
4. GET : `render('pages/x', [...])`. Aucun `echo` de HTML dans la page elle-même.

Une page ne contient pas de logique de B ou de C. Si elle en a besoin, la fonction est demandée (`/demande`) et la page affiche un état « bientôt disponible ».

## Base de données
- `db()` d'Anna, requêtes **préparées** uniquement, jamais de concaténation ni d'interpolation de valeurs dans le SQL. Les noms de colonnes ou l'ordre de tri dynamiques passent par une liste blanche.
- A n'écrit du SQL que sur `users` (comptes). Documents, passages, jetons : fonctions de B. Requêtes IA, achats, journaux : fonctions de C.

## Affichage
- Toute valeur affichée passe par `e()` (`htmlspecialchars` avec `ENT_QUOTES | ENT_SUBSTITUTE`, UTF-8), attributs compris. Jamais `<?= $x ?>` sans `e()`.
- Données vers le JS : `json_script('id', $data)` (balise `<script type="application/json">` avec `JSON_HEX_TAG | JSON_HEX_AMP | JSON_HEX_APOS | JSON_HEX_QUOT`). Jamais de variable PHP collée dans du JS.
- Pas d'attribut `style=""` ni de `<script>` en ligne dans les gabarits : la CSP les bloque.
- URL construites à partir de données : `rawurlencode` pour les segments, `http_build_query` pour les paramètres.

## CSRF
- Toute requête qui modifie quelque chose (POST, et les points d'entrée JSON et SSE) vérifie le jeton : champ `_csrf` ou en-tête `X-CSRF-Token`, comparaison `hash_equals`.
- Jamais d'action qui modifie en GET (déconnexion comprise : POST).
- Jeton absent ou faux : 419 avec un message humain (« Votre session a expiré. Rechargez la page. »).

## Validation côté serveur
- Toujours côté serveur, même si le navigateur valide aussi.
- `trim`, longueurs maximales (titre 255, description 2 000, nom 100, e-mail 255), e-mail avec `filter_var(…, FILTER_VALIDATE_EMAIL)` puis mis en minuscules, entiers avec `filter_var(…, FILTER_VALIDATE_INT)`.
- Mot de passe : 12 caractères au moins, 128 au plus.
- En cas d'erreur : réafficher le formulaire avec les valeurs saisies (sauf mots de passe) et un message par champ, lié au champ (`aria-describedby`).

## Droits
- Chaque ressource est chargée par une fonction qui filtre sur l'utilisateur de la session ; un identifiant venu du navigateur ne suffit jamais.
- Ressource d'un autre utilisateur ou inexistante : **404**, pas 403 (on ne confirme pas qu'elle existe).
- Pages `/admin/` : `require_admin()`, 403 pour un utilisateur connecté non admin.
- Compte désactivé (`is_active = 0`) : session refusée à la prochaine requête.

## Comptes, mots de passe, jetons
- `password_hash($mdp, PASSWORD_DEFAULT)`, `password_verify`, `password_needs_rehash` à la connexion.
- Jetons envoyés par e-mail : `bin2hex(random_bytes(32))` ; en base, seulement `hash('sha256', $jeton)` ; comparaison `hash_equals` ; expiration (validation 48 h, réinitialisation 1 h) ; usage unique (effacé après usage).
- `session_regenerate_id(true)` à la connexion, à la déconnexion et au changement de mot de passe.
- Messages neutres : « mot de passe oublié » répond toujours « Si un compte existe pour cette adresse, un e-mail vient d'être envoyé. » ; l'inscription avec une adresse déjà prise répond le même message que pour une nouvelle adresse, et un e-mail prévient le titulaire.
- Limitation des tentatives de connexion (colonnes de R-B-08 ; à défaut, compteur en session) : délai croissant après 5 échecs.

## Erreurs
- Jamais de message d'exception, de chemin, de requête SQL ou de trace à l'écran. `human_error($code)` traduit les codes (CONTRACTS §7) ; le détail technique part dans `error_log`.
- `APP_DEBUG` ne vaut `true` qu'en local.

## Fichiers et réponses spéciales
- `file.php`, `invoice.php` : contrôle du propriétaire, type MIME venu de la base, `X-Content-Type-Options: nosniff`, `Content-Disposition` avec `filename*=UTF-8''…`, `Cache-Control: private`, puis `readfile`. Jamais de chemin construit à partir d'une donnée du navigateur.
- JSON : `header('Content-Type: application/json; charset=utf-8')`, `json_encode(…, JSON_UNESCAPED_UNICODE | JSON_THROW_ON_ERROR)`, code HTTP juste (201, 404, 419, 422).
- SSE (`chat_stream.php`) : voir CONTRACTS §5 ; `session_write_close()` avant l'appel à C.

## Interdits dans le code A
`eval`, `exec`, `shell_exec`, `system`, `passthru`, `proc_open`, `unserialize` sur une donnée du navigateur, `include` ou `require` d'un chemin variable, `extract($_POST)`, `@` pour masquer une erreur (sauf `@unlink` documenté).

## Style
`declare(strict_types=1);` en tête des fichiers de `src/web/` ; paramètres et retours typés ; petites fonctions ; un docblock en français qui explique **pourquoi** quand ce n'est pas évident. Formatage : Pint (préréglage PSR-12) si installé.
