# Fiche de soutenance : CSRF, XSS, en-têtes et pages d'erreur

Rôle A. Fichiers : `src/web/csrf.php`, `view.php`, `headers.php`, `errors.php`, `json.php`, `config.php`, `bootstrap.php`, `templates/layout.php`, `front/src/main.js`, `front/src/bridge/csrf.js`.

## En une phrase

Chaque action qui modifie quelque chose exige un jeton secret de la session (CSRF), tout texte affiché est échappé (XSS), le navigateur reçoit une politique stricte qui interdit les scripts venus d'ailleurs (CSP), et une erreur n'affiche jamais de détail technique.

## Le parcours

### CSRF

1. À chaque page, `layout.php:40` appelle `csrf_token()` (`csrf.php:17`). Le jeton est 32 octets aléatoires en hexadécimal, gardés dans `$_SESSION['csrf']`. Il est créé une fois par session.
2. Le jeton est mis à trois endroits : champ caché `_csrf` dans chaque formulaire (`csrf_field()`, `csrf.php:29`), balise `<meta name="csrf-token">` (`layout.php:53`), attribut `data-csrf` sur `#page` (`layout.php:59`).
3. Avec htmx, `main.js:22-26` ajoute l'en-tête `X-CSRF-Token` à chaque requête (`htmx:configRequest`). `csrfToken()` (`bridge/csrf.js`) lit d'abord `#page[data-csrf]`, remplacé à chaque navigation, puis la balise meta. Le dépôt XHR (`ui/upload.js:141`) et le flux du chat (`bridge/sse.js:210`) envoient le même en-tête.
4. Côté serveur, `csrf_check()` (`csrf.php:55`) lit le champ `_csrf` ou l'en-tête (`csrf_from_request`, `csrf.php:43`) et compare avec `hash_equals` (`csrf.php:39`, temps constant). Échec : page 419, sans détail.
5. Les points d'entrée JSON (`upload.php`, `chat_stream.php`) répondent en JSON `{error: "csrf"}` avec 419 (`upload.php:37`, `chat_stream.php:33`).
6. Les actions qui modifient sont toutes en POST : déconnexion (`logout.php:11`), suppression de document, validation d'adresse (le GET ne fait rien, `verify.php`). Les pages de confirmation « sans JS » en GET n'écrivent rien.

### XSS

1. `e()` (`view.php:15`) = `htmlspecialchars` avec `ENT_QUOTES | ENT_SUBSTITUTE | ENT_HTML5`, UTF-8. Les gabarits l'appellent sur tout ce qui vient d'un utilisateur ou de la base. Les rares `<?= ... ?>` sans `e()` sont des textes fixes choisis par le code (par exemple `'Actif'` ou `'Désactivé'`) ou du HTML déjà construit avec échappement (`$content`, `layout.php:74`).
2. Réponse de l'IA affichée sans JS : `chatview_cite_html` (`documents_view.php:325`) échappe tout le texte avec `e()`, puis remplace seulement `[n]` par un lien. Le remplacement vient après l'échappement, il ne peut pas réintroduire du HTML.
3. Côté navigateur, le texte de la réponse est ajouté avec `textContent` et des nœuds construits (`ui/chat.js:84-138`, `ui/citations.js`), jamais `innerHTML`. Le front n'a aucun `innerHTML` hors du laboratoire d'effets.
4. Passer des données au JavaScript : `json_script()` (`view.php:25`). Elle écrit `<script type="application/json" id="...">` avec les drapeaux `JSON_HEX_TAG | JSON_HEX_AMP | JSON_HEX_APOS | JSON_HEX_QUOT`. Une donnée ne peut pas fermer la balise avec `</script>`. Le JS lit `JSON.parse(element.textContent)`. Cette balise n'est pas exécutée par le navigateur, donc la CSP n'a pas besoin de `'unsafe-inline'` pour les scripts.
5. Les e-mails : prénom limité à une ligne de 50 caractères (`mail.php:108`), gabarits HTML échappés.
6. Les fichiers servis (`files.php:47-50`) : TXT et DOCX avec `sandbox; default-src 'none'`, `X-Content-Type-Options: nosniff`, type MIME venu de la base.

### En-têtes et CSP

`send_security_headers()` (`headers.php:69`), appelée par `bootstrap.php:43`, envoie à chaque page :

| En-tête | Valeur |
|---|---|
| `Content-Security-Policy` | `default-src 'self'`, `script-src 'self'`, `style-src 'self'` (en local avec le serveur Vite seulement : origine de Vite et `'unsafe-inline'` pour les styles qu'il injecte), `img-src 'self' data: blob:`, `connect-src 'self'`, `object-src 'none'`, `base-uri 'self'`, `form-action 'self'`, `frame-ancestors 'none'`, plus `upgrade-insecure-requests` en production (`headers.php:42-66`) |
| `X-Content-Type-Options` | `nosniff` |
| `X-Frame-Options` | `DENY` |
| `Referrer-Policy` | `strict-origin-when-cross-origin` |
| `Permissions-Policy` | caméra, micro, géolocalisation interdits |

Apache ajoute HSTS (`max-age=31536000`), `nosniff` et `Referrer-Policy` pour toutes les réponses, et retire la copie de PHP pour n'avoir qu'un exemplaire (`infra/apache/tekkos.conf:95-100`).

En local, avec `VITE_DEV_SERVER`, l'origine de Vite est ajoutée à la CSP (`vite_origins`, `headers.php:17`). Elle n'accepte qu'une origine http ou https sans chemin. Elle n'est lue qu'en local (`config.php:65`).

### Configuration htmx (`layout.php:21-39`)

Elle part dans `<meta name="htmx-config">` :

- `allowEval: false` : htmx n'exécute pas de code évalué (cohérent avec la CSP sans `unsafe-eval`).
- `selfRequestsOnly: true` : htmx ne contacte que notre origine.
- `historyCacheSize: 0` : htmx ne garde aucune page dans `sessionStorage`. Constat S9 : sinon le bouton Retour réaffichait des pages privées après la déconnexion.
- `attributesToSettle` sans `style` : htmx recopierait l'attribut `style`, ce que la CSP bloquerait.
- `responseHandling` : les pages 4xx et 5xx s'affichent aussi en navigation boostée (un mauvais mot de passe, une page 404).
- Pages sensibles : `hx-history="false"` quand `noHistory` est vrai (`layout.php:59`, utilisé par `verify.php` et `reset.php`).

### Pages d'erreur

- `bootstrap.php:33-37` : `display_errors=0`, `log_errors=1`, gestionnaires d'exception et d'erreur fatale, tampon de sortie. Une exception en cours de page remplace la sortie partielle par la page 500.
- `errors.php` : pages 403, 404, 419, 429, 500 (`ERROR_PAGES`, `errors.php:15`), textes humains. `abort()` (`errors.php:130`) affiche et arrête.
- `handle_uncaught` (`errors.php:151`) écrit le détail dans `error_log`, l'écran montre la page 500 neutre. Le détail ne s'affiche que si `app_debug()` est vrai, donc **en local seulement** (`config.php:59-62` : `APP_ENV=local` et `APP_DEBUG=true`). Même avec `APP_DEBUG=true` en production, rien ne s'affiche.
- `exception_code` (`errors.php:67`) : seule une `RuntimeException` dont le message est un code court (`^[a-z][a-z0-9_]{0,63}$`) devient un message humain via `human_error` (`errors.php:53`). Les `PDOException` et les exceptions d'autres bibliothèques sont ignorées : leur message ne sort jamais.
- Code 419 : Apache le remplace par 500 si PHP n'écrit pas la ligne de statut complète. `send_status` l'écrit à la main (`errors.php:82-92`).
- Si le gabarit d'erreur lui-même plante (base en panne), une page minimale est écrite (`errors.php:123-125`).

## Les choix

| Choix | Alternative écartée | Pourquoi |
|---|---|---|
| Jeton CSRF stable pour la session | Jeton à usage unique | Plusieurs onglets et navigation htmx : un jeton qui tourne casserait les formulaires ouverts. |
| Jeton non renouvelé à la connexion | Renouvellement | `session_regenerate_id` change déjà l'identifiant ; le jeton reste lié à la session. Il change à la déconnexion. |
| En-tête `X-CSRF-Token` pour htmx et fetch | Seulement le champ de formulaire | htmx et `fetch` n'envoient pas toujours un formulaire. Le champ reste pour le repli sans JS. |
| `fetch` en POST pour le chat | `EventSource` | `EventSource` ne fait que des GET sans en-tête : une question payante pourrait partir d'un simple lien. |
| Données au JS en `application/json` | Script en ligne | CSP sans `'unsafe-inline'` pour les scripts. |
| `style-src 'self'` strict en production | `'unsafe-inline'` | Aucun attribut `style` dans les gabarits ; GSAP et three modifient les styles par `element.style` (CSSOM), que la CSP autorise ; htmx ne recopie plus l'attribut `style` (`attributesToSettle`). `'unsafe-inline'` n'existe qu'en développement local, pour les styles injectés par Vite. |
| Message d'erreur à partir d'un code court | Afficher `getMessage()` | Un message d'exception peut contenir un chemin, une requête SQL ou une clé. |

## La sécurité

Cette fiche **est** la sécurité : voir les tableaux ci-dessus. Points de contrôle supplémentaires : cookie de session HttpOnly et SameSite=Lax (une deuxième barrière contre le CSRF, `session.php:41`), `Cache-Control: private, no-store` sur le JSON (`json.php:15`), tests `tests/web/CsrfTest.php`, `HeadersTest.php`, `ErrorsTest.php`, `ViewTest.php` et le test e2e « toute action de compte sans jeton CSRF reçoit 419 » (`tests/e2e/droits.spec.js:110`).

## Les limites connues

- La CSP stricte de production n'a pas encore été vérifiée sur le serveur (seulement en local sur le site construit).
- Pas de nonce ni de `Trusted Types` : ce serait la suite logique de la CSP.
- Le jeton CSRF est lisible par n'importe quel script de la page : si une XSS passait, il serait volé. La première ligne de défense est l'échappement et la CSP.
- `HSTS` sans `includeSubDomains` ni `preload` (choix prudent, à vérifier si le sujet est posé).
- La CSP de production n'a pas été vérifiée en ligne dans la relecture du 17/12 (constat « non vérifié à cette date »). À tester avec `infra/checks/smoke.sh` après déploiement.

## Questions probables du jury

1. **Qu'est-ce qu'une attaque CSRF et comment vous en protégez-vous ?** Un site tiers fait envoyer à votre navigateur une requête vers Tekkos, avec votre cookie. Chaque POST exige un jeton secret de la session, que le site tiers ne peut pas lire. Le cookie est aussi SameSite=Lax.
2. **Pourquoi `hash_equals` ?** Comparaison en temps constant : pas de fuite du jeton par le temps de comparaison.
3. **Comment htmx envoie-t-il le jeton ?** Un écouteur sur `htmx:configRequest` (`main.js:23`) ajoute `X-CSRF-Token`. Le jeton est relu à chaque requête dans `#page[data-csrf]`.
4. **Que fait `e()` et où ne faut-il pas l'oublier ?** Elle convertit `< > & " '` en entités. Il faut l'appeler à chaque affichage d'une donnée de l'utilisateur. Elle est faite pour le contexte HTML (texte et attribut entre guillemets), pas pour du JavaScript : d'où `json_script`.
5. **Pourquoi `json_script` et pas `echo json_encode` dans un script ?** La CSP interdit les scripts en ligne, et les drapeaux `JSON_HEX_*` empêchent une donnée de fermer la balise.
6. **Que bloque votre CSP ?** Tout script venu d'une autre origine, tout script en ligne, les objets embarqués, l'affichage de Tekkos dans une iframe (`frame-ancestors 'none'`), les formulaires vers un autre site.
7. **Que voit un utilisateur quand il y a une erreur PHP ?** Une page 500 avec un texte humain. Le détail est dans `error_log`. Le mode débogage n'existe qu'avec `APP_ENV=local`.
8. **Pourquoi la page 419 et pas 403 ?** Pour distinguer « jeton absent ou expiré » (recharger la page) d'un refus de droits.

## À savoir refaire au tableau

```
Navigateur                              Serveur
GET /profile.php  ───────────────────►  crée $_SESSION['csrf'] = T
   ◄─ HTML : <meta csrf-token=T>, #page[data-csrf=T], <input _csrf=T>
POST (htmx)  en-tête X-CSRF-Token: T ─►  csrf_check() : hash_equals(session, reçu)
                                          oui ► action    non ► page 419
Site pirate : POST sans T (il ne peut pas lire T) ► 419
```

Et la phrase de la CSP : « seulement mon domaine, aucun script en ligne, personne ne m'affiche dans une iframe ».
