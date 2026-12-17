# CONTRATS entre A (Antoine), B (Anna) et C (Isa)

Version 1 du 17/12/2026, rédigée par A à partir du code de la branche `anna-documents` (commit `2d21897`).

Statuts utilisés :
- **[EXISTE]** : présent dans le code, signature recopiée telle quelle ;
- **[PROPOSÉ]** : proposition de A, à valider par la personne concernée ;
- **[VALIDÉ]** : accepté par la personne concernée (date dans l'historique, section 10).

Ce fichier est partagé. Toute modification d'une interface se fait ici d'abord, avec une ligne dans l'historique.

---

## 1. Conventions communes

- PHP 8.4, fonctions en `snake_case`, inclusion par `require_once __DIR__ . '/…'`. Pas de framework.
- Connexion à la base : `db()` ; configuration : `env('CLE')` (B, `src/db.php`).
- Les fonctions qui touchent aux données d'un utilisateur prennent `int $userId` en premier paramètre et filtrent dessus. A ne passe jamais un identifiant venu du navigateur sans l'avoir comparé à la session.
- Erreurs métier : `RuntimeException` dont le message est un **code court** (`document_vide`, `quota_epuise`…). A traduit les codes en messages humains (section 7). Jamais de message technique à l'écran.
- Journalisation : chaque point d'entrée journalise ses propres actions avec `log_action()` de C : le web par A, l'API REST par B, les requêtes IA par C.
- Le texte venant des documents et des réponses du modèle est **non fiable** : il est stocké tel quel et échappé à l'affichage par A.

---

## 2. Fonctions de B utilisées par A

### 2.1 Existantes [EXISTE]

| Fonction | Retour | Erreurs | Utilisée par A dans |
|---|---|---|---|
| `ingest_document(int $userId, string $path, string $filename, string $mime, string $title, string $description = ''): int` | id du document créé | `RuntimeException` : `document_vide`, `format_non_supporte`, `docx_illisible`, `embed_failed_<code http>` ; `PDOException` | `public/upload.php`, `public/documents.php` |
| `list_documents(int $userId): array` | lignes `id, title, description, filename, mime_type, created_at`, plus récentes d'abord | | `documents.php`, `galaxy_data.php`, `dashboard.php` |
| `update_document(int $userId, int $docId, string $title, string $description): bool` | `true` si une ligne a changé (renvoie `false` si les valeurs sont identiques : voir R-B-05) | `PDOException` si titre > 255 | `documents.php` |
| `delete_document(int $userId, int $docId): bool` | `false` si le document n'est pas à lui | | `documents.php` |
| `detect_mime(string $path, string $originalName): string` | type MIME | | en attendant `handle_upload()` |
| `search_question(int $userId, string $question, ?int $k = null): array` | lignes `chunk_id, document_id, titre_document, position, texte, distance` triées par distance | | C (et le repli de P0-07 chez A) |
| `search(int $userId, array $queryVector, ?int $k = null): array` | mêmes colonnes | | C |
| `create_api_token(int $userId): string` | jeton en clair, à afficher une seule fois | | `tokens.php` |
| constante `MIME_DOCX` | | | `upload.php` |

Remarques : `search()` renvoie des clés en français (`titre_document`, `texte`) ; C les convertit au format de C-01 (charge utile de `on_retrieval`). `position` commence à 1.

### 2.2 Demandées à B [PROPOSÉ]

**R-B-01 Références des passages** (priorité haute, palier 1)
```php
/** Passages d'un utilisateur (ou d'un document), sans le texte ni le vecteur. */
function list_chunk_refs(int $userId, ?int $docId = null): array
// [['chunk_id' => int, 'document_id' => int, 'position' => int], ...] trié par document puis position
```
Pourquoi : une étoile par passage (galaxie), et M4 (N particules = N passages réels). Repli A : constellations vides annoncées.

**R-B-02 Réception d'un fichier déposé** (priorité bloquante, correction de l'audit)
```php
/** Valide et range un fichier de $_FILES. Sert à l'API (B) et au web (A). */
function handle_upload(array $file): array
// ['path' => chemin absolu stocké, 'filename' => nom stocké, 'mime' => type, 'original_name' => nom d'origine]
// RuntimeException : fichier_manquant, fichier_trop_gros, format_non_supporte, stockage_impossible
```
Attendu : nom stocké entièrement aléatoire avec une extension **déduite du type MIME** (pas du nom d'origine), dossier `storage/` hors `public/`, retour de `move_uploaded_file` vérifié, codes `UPLOAD_ERR_INI_SIZE` et `UPLOAD_ERR_FORM_SIZE` traduits en `fichier_trop_gros`.

**R-B-03 Un passage** (priorité moyenne, palier 2, M6)
```php
function get_chunk(int $userId, int $chunkId): ?array
// ['chunk_id', 'document_id', 'position', 'text', 'document_title', 'mime_type'] ou null
```

**R-B-04 Fichier original d'un document** (priorité moyenne, palier 2, M6)
```php
function get_document_file(int $userId, int $docId): ?array
// ['path' => chemin absolu, 'mime_type' => …, 'download_name' => titre nettoyé + extension] ou null
```

**R-B-05 Corrections issues de l'audit du 17/12** (A fait sa part dans `infra/`)
1. `Authorization` : A ajoute `SetEnvIf` dans le vhost ; B ajoute un repli `getallheaders()` dans `bearer_token()`.
2. Nom de fichier stocké aléatoire et extension tirée du MIME (voir R-B-02).
3. Retour de `move_uploaded_file` vérifié : `stockage_impossible`.
4. `PDO::MYSQL_ATTR_FOUND_ROWS => true` dans `db()` (sinon `update_document()` renvoie `false` quand rien ne change).
5. `parse_ini_file(…, false, INI_SCANNER_RAW)` (un mot de passe contenant `!`, `(` ou `;` casse la lecture du `.env` aujourd'hui).
6. `RAG_TOP_K` vide : valeur par défaut 5 (aujourd'hui `LIMIT 0`).
7. `EMBED_PROVIDER` (exigé par le cahier §10) et contrôle de `EMBED_DIM`.
8. Plafond de longueur du texte extrait (≈ 300 000 caractères) : `document_trop_long`.
9. Validation des longueurs avant insertion (titre ≤ 255).
10. Un saut de page DOCX (`<w:br w:type="page"/>`) colle les mots : le traiter comme un saut de ligne.
11. Mineur : docblocks, `composer.json` (`php >= 8.4`, `ext-pdo`, `ext-mbstring`, `ext-curl`, `ext-zip`, `ext-fileinfo`).

**R-B-06 Administration et jetons** (priorité palier 0, H12)
```php
function admin_list_documents(?int $userId = null, int $limit = 50, int $offset = 0): array
// lignes + owner_email + chunk_count
function admin_delete_document(int $docId): bool
function list_api_tokens(int $userId): array      // ['id', 'created_at'] (jamais le jeton)
function revoke_api_token(int $userId, int $tokenId): bool
```

**R-B-07 Fichiers d'un utilisateur supprimé** (priorité palier 0, H12)
```php
/** Supprime du disque les fichiers de l'utilisateur. Les lignes partent par ON DELETE CASCADE. */
function delete_user_files(int $userId): void
```
A l'appelle avant de supprimer un compte (administration).

**R-B-08 Colonnes de `users` pour les comptes** (priorité palier 0, H9 ; le schéma est à B)
```sql
ALTER TABLE users
  ADD COLUMN verify_expires DATETIME NULL AFTER verify_token,
  ADD COLUMN pending_email VARCHAR(255) NULL AFTER email,
  ADD COLUMN failed_logins INT NOT NULL DEFAULT 0,
  ADD COLUMN locked_until DATETIME NULL,
  ADD COLUMN last_login_at DATETIME NULL;
```
Rappel : `verify_token` et `reset_token` stockent le **haché sha256** du jeton (64 caractères), jamais le jeton envoyé par e-mail. Bonus 2FA plus tard : `totp_secret VARBINARY(64) NULL`.

**R-B-09 Carte du sens** (optionnel, palier 4)
Table `chunk_coords (chunk_id PK → chunks.id ON DELETE CASCADE, x FLOAT, y FLOAT, z FLOAT, method ENUM('umap','pca','knn'), computed_at DATETIME)`, un calcul par lot (UMAP ou ACP à 3 dimensions sur les vecteurs d'un utilisateur), placement des nouveaux passages par moyenne de leurs k plus proches voisins, et :
```php
function get_chunk_coords(int $userId): array   // [['chunk_id', 'x', 'y', 'z'], ...]
```

**R-B-10 Mode de test** (optionnel) : `EMBED_PROVIDER=fake` qui renvoie des vecteurs déterministes (haché du texte), pour tester sans quota.

---

## 3. Fonctions de C utilisées par A [PROPOSÉ]

Les noms de fichiers de C sont à confirmer par Isa (`src/ai/…` proposé) ; A n'a besoin que des noms de fonctions.

### C-01 Répondre à une question
```php
/**
 * Répond à partir des documents de l'utilisateur : recherche (fonctions de B), seuil,
 * appel du LLM, coûts, crédits, journal. N'écrit rien sur la sortie : il appelle les hooks.
 *
 * @param array{
 *   on_retrieval?: callable(array $retrieval): void,
 *   on_token?: callable(string $text): void,
 *   on_incident?: callable(array $incident): void,
 * } $hooks
 * @throws RuntimeException quota_epuise | credits_insuffisants | delai_depasse
 *         | fournisseur_indisponible | erreur_reseau | reponse_invalide
 */
function chat_answer(int $userId, string $question, array $hooks = []): array
```

**Charge utile de `on_retrieval`** (appelé une fois, dès la recherche faite) :
```php
[
  'k' => 5,
  'threshold' => 0.50,                  // RAG_MAX_DISTANCE
  'best_distance' => 0.43,
  'top' => [                            // les K meilleurs, même si au-delà du seuil
    ['n' => 1, 'chunk_id' => 812, 'document_id' => 34, 'title' => 'Procédure remboursement',
     'mime_type' => 'application/pdf', 'position' => 7, 'excerpt' => '… 300 caractères …',
     'distance' => 0.4312],
  ],
  'field' => [[812, 0.4312], [815, 0.4790], ...],   // optionnel : 500 plus proches, pour colorer la galaxie
]
```
Pour `field` sans second appel de modèle : embarquer la question une seule fois, puis `search($userId, $vecteur, 500)` ; le top est le début de cette liste.

**Résultat final** :
```php
[
  'status' => 'answered' | 'not_found',
  'question_id' => int,                 // id dans ai_requests
  'answer' => string,                   // texte brut ; citations [1]..[K] = index dans 'sources'
  'sources' => [...],                   // même format que 'top', limité aux passages envoyés au LLM
  'best_distance' => float, 'threshold' => float,
  'model' => string, 'provider' => string,
  'tokens_in' => int, 'tokens_out' => int, 'cost' => float,
  'credits_left' => int,
  'latency_ms' => int,
]
```

Règles proposées :
- si `best_distance > threshold` : `status = not_found`, **pas d'appel au LLM, pas de crédit consommé** (à valider par C) ;
- le prompt demande au modèle de citer ses passages sous la forme `[n]` et de ne rien inventer ;
- la réponse est du texte brut (pas de HTML ni de Markdown) ;
- si C ne fait pas de streaming, `on_token` n'est jamais appelé : A affiche la réponse finale progressivement côté navigateur.

### C-02 Crédits, offres, achats, factures
```php
function get_credit_status(int $userId): array
// ['credits' => int, 'free_left' => int, 'subscription' => null | ['plan' => string, 'until' => 'Y-m-d']]
function list_offers(): array
// [['id' => 'pack-50', 'type' => 'pack'|'subscription', 'label', 'credits', 'price_ht', 'price_ttc', 'currency' => 'EUR'], ...]
function purchase_offer(int $userId, string $offerId, array $billing): array
// ['purchase_id' => int, 'credits_added' => int] ; RuntimeException offre_inconnue | paiement_refuse | facturation_incomplete
function list_purchases(int $userId): array
function get_invoice_file(int $userId, int $purchaseId, string $format): ?array   // 'pdf' | 'xml'
// ['path', 'mime_type', 'download_name'] ou null
```
`$billing` : `['name', 'address', 'postcode', 'city', 'country']`, demandé par A dans le formulaire d'achat si C en a besoin pour la facture électronique (stockage à convenir entre B et C).

### C-03 Journal
```php
function log_action(?int $userId, string $action, array $context = []): void
```
Nommée `log_action` et non `log` : `log()` existe déjà en PHP (logarithme), la redéclarer provoque une erreur fatale.
Actions écrites par A : `login`, `login_failed`, `logout`, `register`, `email_verified`, `password_reset_request`, `password_reset`, `password_change`, `email_change`, `profile_update`, `document_upload`, `document_update`, `document_delete`, `api_token_create`, `api_token_revoke`, `purchase`, `admin_user_disable`, `admin_user_enable`, `admin_user_delete`, `admin_document_delete`, `chaos_on`, `chaos_off`. Colonne `action` : 50 caractères au plus. L'adresse IP est lue par C (`$_SERVER['REMOTE_ADDR']`).

### C-04 Administration
```php
function admin_stats(): array            // utilisateurs, documents, passages, requêtes IA, coût total, par jour
function admin_costs(array $filters): array   // par utilisateur, par modèle, par période ; pagination
function admin_logs(array $filters): array    // filtres : utilisateur, action, période ; pagination
```

### C-05 Statut des fournisseurs et panne simulée (palier 4, optionnel)
```php
function ai_status(): array              // [['provider', 'model', 'ok' => bool, 'latency_ms'], ...]
function chaos_set(bool $on): void       // force l'échec du fournisseur principal (démo), expire après 10 min
```
Pendant une bascule, `chat_answer()` appelle `on_incident(['from' => 'cohere', 'to' => 'mistral', 'reason' => 'fournisseur_indisponible'])`.

### C-06 Historique des questions (optionnel côté web)
```php
function list_ai_requests(int $userId, int $limit = 20, int $offset = 0): array
```

### C-07 Mode de test (optionnel)
`LLM_PROVIDER=fake` : réponse fixe qui cite `[1]` et `[2]`, sans appel réseau.

---

## 4. Points d'entrée web de A

Tous exigent une session ; ceux qui modifient exigent le jeton CSRF (champ `_csrf` ou en-tête `X-CSRF-Token`).

| Point d'entrée | Méthode | Entrée | Sortie | Appelle |
|---|---|---|---|---|
| `/upload.php` | POST multipart | `file`, `title`, `description` | 201 `{document: {id, title, type, created_at}, chunk_count, chunks: [{chunk_id, position}]}` ; 422 `{error, message}` | B : `handle_upload`, `ingest_document`, `list_chunk_refs` |
| `/galaxy_data.php` | GET | | `{version, layout: "constellations"\|"semantic", documents: [{id, title, type}], stars: [{chunk_id, document_id, position, x?, y?, z?}]}` | B : `list_documents`, `list_chunk_refs`, `get_chunk_coords` |
| `/chat.php` | POST | `question` | page HTML (repli sans JS) | C : `chat_answer` |
| `/chat_stream.php` | POST | `question` | `text/event-stream` (section 5) | C : `chat_answer` |
| `/source.php?chunk=ID` | GET | | `{chunk_id, document_id, title, type, position, text, file_url}` | B : `get_chunk` |
| `/file.php?doc=ID` | GET | | fichier original (`inline`, `nosniff`, `private`) ou 404 | B : `get_document_file` |
| `/invoice.php?purchase=ID&format=pdf\|xml` | GET | | fichier ou 404 | C : `get_invoice_file` |
| `/admin/status.php` | GET, POST | interrupteur de panne | page ou JSON | C : `ai_status`, `chaos_set` |

`type` vaut `pdf`, `docx` ou `txt`, déduit de `mime_type` par A.

---

## 5. Flux SSE de `chat_stream.php`

Format : `event: <nom>\ndata: <json sur une ligne>\n\n`. Le client lit le flux avec `fetch` (POST + CSRF), pas avec `EventSource`.

| Événement | `data` | Quand |
|---|---|---|
| `retrieval` | charge utile de `on_retrieval` (C-01), `top[].type` ajouté par A | dès la recherche faite |
| `token` | `{"t": "morceau de texte"}` | à chaque morceau de réponse |
| `incident` | `{"from", "to", "reason"}` | bascule de fournisseur |
| `done` | résultat final de `chat_answer()` (`status: answered`) | fin normale |
| `notfound` | `{"question_id", "best_distance", "threshold", "top"}` | aucun passage sous le seuil |
| `error` | `{"code", "message"}` (message humain, section 7) | erreur |

Règles serveur : `Content-Type: text/event-stream; charset=utf-8`, `Cache-Control: no-cache, no-transform`, `X-Accel-Buffering: no`, tampons PHP vidés, compression Apache désactivée pour cette URL, `session_write_close()` avant l'appel à C, commentaire `: ping` toutes les 15 s, 90 s au plus.

---

## 6. Événements internes du front de A (`tekkos:*`)

Événements `CustomEvent` sur `window`. Ils sont « tirer et oublier » : un écouteur absent (monde non chargé, niveau repli) ne casse rien.

| Événement | Émis par | Écouté par | `detail` |
|---|---|---|---|
| `tekkos:navigate` | `bridge/pages.js` | monde (caméra), son | `{page, from}` |
| `tekkos:world-ready` | `world/World.js` | séquences, interface | `{quality}` |
| `tekkos:quality` | `boot/quality.js`, menu Effets | monde | `{quality, reason}` |
| `tekkos:galaxy` | `bridge/data.js` | `Galaxy` | réponse de `galaxy_data.php` |
| `tekkos:upload-start` | `ui/upload.js` | `m04` | `{name, size, type}` |
| `tekkos:upload-progress` | `ui/upload.js` | `m04` | `{loaded, total}` |
| `tekkos:ingested` | `ui/upload.js` | `m04`, `Galaxy` | réponse 201 de `upload.php` |
| `tekkos:upload-error` | `ui/upload.js` | `m04` | `{code, message}` |
| `tekkos:ask` | `ui/chat.js` | `m05` | `{question}` |
| `tekkos:retrieval` | `bridge/sse.js` | `m05`, `m07`, `ui/dial.js`, `ui/chat.js` | événement SSE `retrieval` |
| `tekkos:token` | `bridge/sse.js` | `ui/chat.js` | `{t}` |
| `tekkos:citation` | `ui/citations.js` | `m05` | `{n, chunk_id}` |
| `tekkos:answer-done` | `bridge/sse.js` | `m05`, interface | événement SSE `done` |
| `tekkos:notfound` | `bridge/sse.js` | `m07`, interface | événement SSE `notfound` |
| `tekkos:incident` | `bridge/sse.js` | `m09` | événement SSE `incident` |
| `tekkos:error` | tous | `ui/toasts.js`, séquences (abandon propre) | `{code, message, source}` |
| `tekkos:source-open` | `ui/citations.js`, clic sur une étoile | `m06` | `{chunk_id}` |
| `tekkos:source-close` | interface (Échap) | `m06` | `{}` |
| `tekkos:speak` | bouton Écouter | `m08` | `{text}` |
| `tekkos:finale` | bouton Finale | `m10` | `{}` |

---

## 7. Codes d'erreur et messages humains (A)

| Code | Message affiché |
|---|---|
| `fichier_manquant` | Aucun fichier reçu. Choisissez un fichier TXT, PDF ou DOCX. |
| `fichier_trop_gros` | Ce fichier dépasse 10 Mo. |
| `format_non_supporte` | Format non pris en charge. Formats acceptés : TXT, PDF (texte) et DOCX. |
| `document_vide` | Aucun texte n'a pu être extrait. S'il s'agit d'un PDF scanné, il n'est pas pris en charge. |
| `docx_illisible` | Ce fichier DOCX est illisible ou endommagé. |
| `document_trop_long` | Ce document est trop long pour être analysé (environ 300 000 caractères au plus). |
| `stockage_impossible` | Le fichier n'a pas pu être enregistré. Réessayez plus tard. |
| `embed_failed_*` | Le service d'analyse des documents est momentanément indisponible. Réessayez dans quelques minutes. |
| `quota_epuise`, `credits_insuffisants` | Vous n'avez plus de crédits. (lien vers l'achat) |
| `delai_depasse` | La réponse a pris trop de temps. Réessayez. |
| `fournisseur_indisponible` | Le service d'IA est indisponible pour le moment. Réessayez plus tard. |
| `erreur_reseau` | Problème de connexion au service d'IA. Réessayez. |
| `reponse_invalide` | La réponse reçue était inutilisable. Réessayez. |
| `offre_inconnue` | Cette offre n'existe plus. |
| `paiement_refuse` | Le paiement simulé a été refusé. |
| `facturation_incomplete` | Complétez l'adresse de facturation. |
| `csrf` | Votre session a expiré. Rechargez la page. |
| tout autre code | Une erreur est survenue. Réessayez. |

---

## 8. Variables d'environnement

| Variable | Rôle | Statut |
|---|---|---|
| `DB_HOST`, `DB_NAME`, `DB_USER`, `DB_PASS` | base | B, existe |
| `EMBED_API_URL`, `EMBED_API_KEY`, `EMBED_MODEL`, `EMBED_DIM` | embeddings | B, existe |
| `EMBED_PROVIDER` | fournisseur d'embeddings (cahier §10) | B, manque |
| `RAG_TOP_K` | K (5 par défaut, cahier §10) | B, existe (vide) |
| `RAG_MAX_DISTANCE` | seuil « introuvable » (0.50 proposé) | C, proposé |
| `LLM_PROVIDER`, `LLM_API_URL`, `LLM_API_KEY`, `LLM_MODEL` | génération (cahier §10) | C, manque |
| `LLM_FALLBACK_PROVIDER`, `LLM_FALLBACK_API_URL`, `LLM_FALLBACK_API_KEY`, `LLM_FALLBACK_MODEL`, `LLM_TIMEOUT` | secours | C, proposé |
| `APP_ENV` (`local`\|`production`), `APP_DEBUG` (`false` en prod), `APP_URL` | application | A, proposé |
| `MAIL_HOST`, `MAIL_PORT`, `MAIL_USER`, `MAIL_PASS`, `MAIL_ENCRYPTION`, `MAIL_FROM`, `MAIL_FROM_NAME` | e-mails | A, proposé |
| `SESSION_LIFETIME` (7200) | inactivité en secondes | A, proposé |
| `VITE_DEV_SERVER` (`http://localhost:5173`, local seulement) | serveur Vite | A, proposé |

`.env` n'est jamais versionné ; `.env.example` contient toutes les clés avec des valeurs vides.

---

## 9. Données de la base utilisées par A

- `users` : A lit et écrit (comptes). Les changements de colonnes passent par B (R-B-08).
- `documents`, `chunks`, `api_tokens` : jamais en SQL direct par A, toujours par les fonctions de B.
- `ai_requests`, `pricing`, `purchases`, `logs` : jamais en SQL direct par A, toujours par les fonctions de C.

---

## 10. Historique

| Date | Qui | Changement |
|---|---|---|
| 17/12/2026 | A | Version 1 : fonctions existantes de B relevées, propositions R-B-01 à R-B-10 et C-01 à C-07 |
