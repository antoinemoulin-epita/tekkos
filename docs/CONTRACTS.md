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
| `ingest_document(int $userId, string $path, string $filename, string $mime, string $title, string $description = ''): int` | id du document créé | `RuntimeException` : `document_vide`, `format_non_supporte`, `docx_illisible`, `embed_failed_<code http>` (dont `embed_failed_0` : erreur réseau ou délai de 30 s) ; `Exception` de smalot/pdfparser (PDF chiffré ou corrompu, message technique en anglais : ne jamais l'afficher) ; `PDOException` | `public/upload.php`, `public/documents.php` |
| `list_documents(int $userId): array` | lignes `id, title, description, filename, mime_type, created_at`, plus récentes d'abord | | `documents.php`, `galaxy_data.php`, `dashboard.php` |
| `update_document(int $userId, int $docId, string $title, string $description): bool` | `true` si une ligne a changé (renvoie `false` si les valeurs sont identiques : voir R-B-05) | `PDOException` si titre > 255 | `documents.php` |
| `delete_document(int $userId, int $docId): bool` | `false` si le document n'est pas à lui | | `documents.php` |
| `detect_mime(string $path, string $originalName): string` | type MIME | | en attendant `handle_upload()` |
| `search_question(int $userId, string $question, ?int $k = null): array` | lignes `chunk_id, document_id, titre_document, position, texte, distance` triées par distance | `RuntimeException` `embed_failed_*` (embedding de la question) | C (et le repli de P0-07 chez A) |
| `search(int $userId, array $queryVector, ?int $k = null): array` | mêmes colonnes | | C |
| `create_api_token(int $userId): string` | jeton en clair, à afficher une seule fois | | `tokens.php` |
| `embed(array $texts, string $inputType = 'search_document'): array` | liste de vecteurs (1 024 flottants chacun), 96 textes par appel au plus | `RuntimeException` `embed_failed_*` | C (`field` de C-01 : une seule mise en vecteur de la question, puis `search($userId, $vecteur, 500)`) |
| constante `MIME_DOCX` | | | `upload.php` |

Remarques : `search()` renvoie des clés en français (`titre_document`, `texte`) ; C les convertit au format de C-01 (charge utile de `on_retrieval`). `position` commence à 1. `search()` ne renvoie pas `mime_type` : voir C-01. Autres fonctions publiques de B hors contrat (A n'en déclare aucune de même nom) : `chunk_text()`, `extract_docx()`, `extract_text()`, `bearer_token()`, `api_user()`, `json_out()` (dans `public/api.php`), `env()`, `db()`.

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
  ADD COLUMN last_login_at DATETIME NULL,
  ADD COLUMN password_changed_at DATETIME NULL,
  ADD UNIQUE INDEX idx_users_verify_token (verify_token),
  ADD UNIQUE INDEX idx_users_reset_token (reset_token);
```
`password_changed_at` sert à invalider les sessions ouvertes après une réinitialisation ou un changement de mot de passe : A garde en session l'heure de connexion et la compare à cette colonne. Les index uniques servent à retrouver un compte par le haché d'un jeton (colonnes de 64 caractères, plusieurs `NULL` autorisés).
Rappel : `verify_token` et `reset_token` stockent le **haché sha256** du jeton (64 caractères), jamais le jeton envoyé par e-mail. Bonus 2FA plus tard : `totp_secret VARBINARY(64) NULL`.

**R-B-09 Carte du sens** (optionnel, palier 4)
Table `chunk_coords (chunk_id PK → chunks.id ON DELETE CASCADE, x FLOAT, y FLOAT, z FLOAT, method ENUM('umap','pca','knn'), computed_at DATETIME)`, un calcul par lot (UMAP ou ACP à 3 dimensions sur les vecteurs d'un utilisateur), placement des nouveaux passages par moyenne de leurs k plus proches voisins, et :
```php
function get_chunk_coords(int $userId): array   // [['chunk_id', 'x', 'y', 'z'], ...]
```

**R-B-10 Mode de test** (optionnel) : `EMBED_PROVIDER=fake` qui renvoie des vecteurs déterministes (haché du texte), pour tester sans quota.

**R-B-11 `mime_type` dans la recherche et tri stable** (priorité moyenne, palier 2)
1. `search()` et `search_question()` ajoutent la clé `mime_type` (jointure sur `documents`) à chaque ligne. C en a besoin pour `top[].mime_type` (C-01), A pour l'icône de la source.
2. `list_documents()` : tri secondaire `id DESC` (deux dépôts dans la même seconde ont aujourd'hui un ordre instable).
3. Confirmer la signature de `embed()` (section 2.1) : C l'appelle pour `field`.

**R-B-12 Colonnes de comptes et connexion à la base** (priorité haute, H9 ; complète R-B-08)
1. `users.password_changed_at DATETIME NULL` et index uniques sur `verify_token` et `reset_token` (SQL dans R-B-08).
2. `db()` : lire `DB_PORT` (3306 par défaut) et fixer le fuseau de la session MariaDB (`SET time_zone = '+01:00'` ou le fuseau de PHP), pour que `created_at` et les dates comparées par A soient dans le même fuseau.
3. `db()` : accepter `DB_NAME` absent (valeur par défaut `projetweb`, nom créé par `sql/schema.sql`).

**R-B-13 Erreurs d'extraction en codes courts** (priorité moyenne, H9)
1. Une `Exception` de smalot/pdfparser (PDF chiffré, corrompu) devient `RuntimeException('pdf_illisible')`. Nouveau code, traduit par A.
2. `ingest_document()` : en cas d'échec, ne rien laisser à moitié écrit (c'est déjà le cas pour la base) et documenter que l'appelant supprime le fichier stocké.
3. `api_user()` refuse aussi les comptes non validés (`is_verified = 1`), comme le fait le web.

**R-B-14 Un document et son nombre de passages** (priorité moyenne, H9)
```php
/** Un document de l'utilisateur, ou null s'il n'existe pas ou n'est pas à lui. */
function get_document(int $userId, int $docId): ?array
// ['id', 'title', 'description', 'filename', 'mime_type', 'created_at', 'chunk_count']
```
Et la colonne `chunk_count` dans chaque ligne de `list_documents()` (même requête, `LEFT JOIN` et `COUNT`). Pourquoi : la page Documents affiche le nombre de passages (P0-06) et A cherche aujourd'hui un document en parcourant toute la liste. Repli A : recherche dans `list_documents()`, nombre de passages non affiché.

**R-B-15 Sécurité de l'extraction et des jetons** (priorité moyenne, H12)
1. `extract_docx()` refuse un `word/document.xml` de plus de 20 Mo décompressé (`docx_illisible`), contrôlé par `ZipArchive::statName()` avant la lecture.
2. `function revoke_all_api_tokens(int $userId): int` : supprime tous les jetons de l'utilisateur ; A l'appelle après une réinitialisation ou un changement de mot de passe.
3. `ingest_document()` et `embed()` traitent les passages par lots (embeddings puis insertion), sans garder tous les vecteurs en mémoire : un TXT de 10 Mo épuise aujourd'hui `memory_limit`.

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
`mime_type` : `search()` de B ne le renvoie pas. C le complète en le demandant à B (ajout d'une colonne `mime_type` dans le retour de `search()` ou de `search_question()`, demande R-B-11) ; tant que ce n'est pas fait, A le déduit de `list_documents()` à partir de `document_id`.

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
// [PROPOSÉ par A, 17/12] lignes plus récentes d'abord : ['id', 'created_at', 'type' => 'pack'|'subscription', 'label',
//   'credits', 'amount' (ou 'price_ttc'), 'currency', 'invoice_number'] ; A tolère l'absence de label, currency et invoice_number
function get_invoice_file(int $userId, int $purchaseId, string $format): ?array   // 'pdf' | 'xml'
// ['path', 'mime_type', 'download_name'] ou null
```
`$billing` : `['name', 'address', 'postcode', 'city', 'country']`, demandé par A dans le formulaire d'achat si C en a besoin pour la facture électronique (stockage à convenir entre B et C).

### C-03 Journal
```php
function log_action(?int $userId, string $action, array $context = []): void
```
Nommée `log_action` et non `log` : `log()` existe déjà en PHP (logarithme), la redéclarer provoque une erreur fatale.
Actions écrites par A : `login`, `login_failed`, `logout`, `register`, `email_verified`, `password_reset_request`, `password_reset`, `password_change`, `email_change`, `profile_update`, `document_upload`, `document_update`, `document_delete`, `api_token_create`, `api_token_revoke`, `purchase`, `admin_user_disable`, `admin_user_enable`, `admin_user_delete`, `admin_document_delete`, `chaos_on`, `chaos_off`. Colonne `action` : 50 caractères au plus. L'adresse IP est lue par C (`$_SERVER['REMOTE_ADDR']`). `logs.ip` est `NOT NULL` dans le schéma de B et `REMOTE_ADDR` n'existe pas en ligne de commande : en CLI, C écrit la valeur `cli` (ou `0.0.0.0` si la colonne reste de type adresse). Voir la demande `docs/requests/2026-12-17-C-journal-cli-et-contexte.md`.

### C-04 Administration
```php
function admin_stats(): array            // utilisateurs, documents, passages, requêtes IA, coût total, par jour
function admin_costs(array $filters): array   // par utilisateur, par modèle, par période ; pagination
function admin_logs(array $filters): array    // filtres : utilisateur, action, période ; pagination
```
Format attendu par les pages de A [PROPOSÉ par A, 17/12] :
- `admin_stats()` : `['users' => int, 'documents' => int, 'chunks' => int, 'ai_requests' => int, 'cost_total' => float, 'per_day' => [['day' => 'Y-m-d', 'ai_requests' => int, 'cost' => float], ...]]`.
- `$filters` (validés par A en liste blanche avant l'appel) : `user_id` (?int), `from` et `to` (?'Y-m-d', bornes incluses), `limit` (20), `offset` (int) ; plus `model` (?string) et `group` (`user`|`model`|`day`) pour `admin_costs()`, `action` (?string, une action de C-03) pour `admin_logs()`.
- Retour de `admin_costs()` et `admin_logs()` : `['rows' => [...], 'total' => int]` (une simple liste est tolérée, sans nombre de pages). Lignes de coûts : `day`, `email`, `model`, `requests`, `tokens_in`, `tokens_out`, `cost` (selon le regroupement) ; lignes de journal : `created_at`, `user_id`, `email`, `action`, `ip`, plus récentes d'abord.

### C-05 Statut des fournisseurs et panne simulée (palier 4, optionnel)
```php
function ai_status(): array              // [['provider', 'model', 'ok' => bool, 'latency_ms'], ...]
function chaos_set(bool $on): void       // force l'échec du fournisseur principal (démo), expire après 10 min
function chaos_status(): array           // [PROPOSÉ par A, 17/12] ['on' => bool, 'until' => ?string 'Y-m-d H:i:s']
```
Page `/admin/status.php` (A) : sans ces fonctions, état « bientôt disponible » ; sans `chaos_status()`, état de la panne « inconnu » (demande `docs/requests/2026-12-17-C-etat-panne-simulee.md`).
Pendant une bascule, `chat_answer()` appelle `on_incident(['from' => 'cohere', 'to' => 'mistral', 'reason' => 'fournisseur_indisponible'])`.

### C-06 Historique des questions (optionnel côté web)
```php
function list_ai_requests(int $userId, int $limit = 20, int $offset = 0): array
```

### C-07 Mode de test (optionnel)
`LLM_PROVIDER=fake` : réponse fixe qui cite `[1]` et `[2]`, sans appel réseau.

### C-08 Journal : exécution en ligne de commande et contexte (priorité haute, H1 à H5)
- `logs.ip` est `NOT NULL` dans le schéma de B et `$_SERVER['REMOTE_ADDR']` n'existe pas en CLI : `log_action()` lève une exception dans `bin/create-user.php`. Attendu : en CLI, écrire `cli` (colonne `VARCHAR(45)`) ou `NULL` si la colonne devient nullable ; ne jamais lever d'exception pour un échec de journal (le journal ne doit pas casser l'action).
- `log_action()` prend `$context` (tableau) : il faut une colonne `logs.context JSON NULL` (à convenir avec B qui possède le schéma).

### C-09 Colonnes de crédits, d'abonnement et de factures (priorité haute, H9 à H12)
À convenir entre B (schéma) et C. Ce que les pages de A affichent :
- quota gratuit restant (`free_left` de `get_credit_status()`) et abonnement (`plan`, `until`) : colonnes ou table dédiée ;
- `ai_requests` : `provider`, `status`, `latency_ms`, `best_distance` (page de coûts de l'administration) ;
- `purchases` : offre, statut, adresse de facturation, montants HT et TTC, devise, numéro de facture ;
- conservation légale des factures : aujourd'hui `purchases` part en `ON DELETE CASCADE` avec le compte. Décider entre conserver les achats (clé `SET NULL` et copie de l'e-mail) ou interdire la suppression d'un compte qui a des achats.

### C-10 Limitation des tentatives par adresse IP (priorité basse, H5)
```php
/** Nombre d'entrées du journal pour cette action et cette adresse depuis $seconds secondes. */
function count_recent_logs(string $action, string $ip, int $seconds): int
```
Sert à A pour limiter les tentatives de connexion par adresse IP (`login_failed`), en plus de la limite par compte (R-B-08). Repli A : limite par compte seulement, plus un compteur en session.

---

## 4. Points d'entrée web de A

Tous exigent une session ; ceux qui modifient exigent le jeton CSRF (champ `_csrf` ou en-tête `X-CSRF-Token`).

| Point d'entrée | Méthode | Entrée | Sortie | Appelle |
|---|---|---|---|---|
| `/upload.php` | POST multipart | `file`, `title`, `description` | 201 `{document: {id, title, type, created_at}, chunk_count, chunks: [{chunk_id, position}]}` ; 422 `{error, message}` | B : `handle_upload`, `ingest_document`, `list_chunk_refs` |
| `/galaxy_data.php` | GET | | `{version, layout: "constellations"\|"semantic", stars_available, documents: [{id, title, type}], stars: [{chunk_id, document_id, position, x?, y?, z?}]}` ; 401 JSON sans session ; `stars_available` vaut false tant que `list_chunk_refs()` manque | B : `list_documents`, `list_chunk_refs`, `get_chunk_coords` |
| `/galaxy.php` | GET `type[]`, `q` | filtres (liste blanche pdf, docx, txt ; titre, 255 caractères) | page « Carte de vos documents » (`data-page="map"`), liste filtrée côté serveur | B : `list_documents` |
| `/chat.php` | POST | `question` | page HTML (repli sans JS) | C : `chat_answer` |
| `/chat_stream.php` | POST | `question` | `text/event-stream` (section 5) | C : `chat_answer` |
| `/source.php?chunk=ID` | GET | | `{chunk_id, document_id, title, type, position, text, file_url}` | B : `get_chunk` |
| `/file.php?doc=ID` | GET | | fichier original (`inline`, `nosniff`, `private`) ou 404 | B : `get_document_file` |
| `/invoice.php?purchase=ID&format=pdf\|xml` | GET | | fichier ou 404 | C : `get_invoice_file` |
| `/admin/status.php` | GET, POST `state=on\|off` | interrupteur de panne (admin, CSRF) | page, ou JSON si `Accept: application/json` : `{providers: [{provider, model, ok, latency_ms}] \| null, providers_error, chaos: {on: ?bool, until: ?string ISO 8601, available: bool}}` ; 403, 419, 422 (`etat_invalide`, JSON), 501 (`bientot_disponible`) | C : `ai_status`, `chaos_set`, `chaos_status` |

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
| `tekkos:world-progress` | `boot/world-loader.js` | `ui/opening.js` (fil de M1) | `{progress}` : 0 à 1, étapes réelles du chargement du monde (détection, morceau du monde, `init()`) et progression du `LoadingManager` |
| `tekkos:quality` | `boot/quality.js`, menu Effets | monde | `{quality, reason}` |
| `tekkos:galaxy` | `bridge/data.js` | `Galaxy` | réponse de `galaxy_data.php` |
| `tekkos:upload-start` | `ui/upload.js` | `m04` | `{name, size, type, mime, file, title}` : `file` est l'objet File du navigateur (rendu de la première page sans réseau) |
| `tekkos:upload-progress` | `ui/upload.js` | `m04` | `{loaded, total}` |
| `tekkos:document-preview` | `ui/documents-preview.js` | `sequences/documents-preview.js` | `{document_id, file, type, title}` ou `{document_id: null}` pour refermer l'aperçu |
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
| `tekkos:speak` | `ui/voice.js` (bouton Écouter) | `m08` | `{text, rate}` : texte lu, sans marqueurs `[n]` |
| `tekkos:speak-word` | `ui/voice.js` (événement `boundary`) | `m08` | `{charIndex}` : position du mot dans le texte lu |
| `tekkos:speak-end` | `ui/voice.js` | `m08` | `{reason}` : `end`, `stopped` ou `error` |
| `tekkos:finale` | `ui/map.js` (bouton Finale) | `m10` | `{}` |
| `tekkos:map-filter` | `ui/map.js` | `sequences/map-page.js` | `{types, query, ids}` : types visibles (`null` : tous), recherche, documents affichés dans la liste |
| `tekkos:map-focus` | `ui/map.js` (Centrer, clic sur un document) | `sequences/map-page.js` | `{document_id}` |
| `tekkos:map-ready` | `sequences/map-page.js` | `ui/map.js` | `{ready}` : carte 3D prête (Finale et Centrer affichés) ou retirée |
| `tekkos:map-star` | `sequences/map-page.js` (clic sur une étoile) | `ui/map.js` | `{chunk_id, document_id}` |
| `tekkos:sound` | séquences | `audio/sound.js` (ignoré si le son est coupé) | `{name, volume?, rate?}` : `name` parmi `ambient`, `probe`, `shock`, `ignite`, `dissolve`, `shatter`, `recompose` (`front/src/audio/sprite.json`) ; `volume` 0 à 1, `rate` 0,5 à 2 |

---

## 7. Codes d'erreur et messages humains (A)

| Code | Message affiché |
|---|---|
| `fichier_manquant` | Aucun fichier reçu. Choisissez un fichier TXT, PDF ou DOCX. |
| `fichier_trop_gros` | Ce fichier dépasse 10 Mo. |
| `format_non_supporte` | Format non pris en charge. Formats acceptés : TXT, PDF (texte) et DOCX. |
| `document_vide` | Aucun texte n'a pu être extrait. S'il s'agit d'un PDF scanné, il n'est pas pris en charge. |
| `docx_illisible` | Ce fichier DOCX est illisible ou endommagé. |
| `pdf_illisible` | Ce fichier PDF est protégé ou endommagé : il n'a pas pu être lu. |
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
| `aucun_document` | Déposez d'abord un document : les réponses viennent uniquement de vos documents. |
| `introuvable` | Ce passage ou ce document est introuvable. |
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

- `users` : A lit et écrit (comptes). Les changements de colonnes passent par B (R-B-08). **Exception : A n'écrit jamais `users.credits`**, colonne de C dans une table lue par A (le solde se lit et se modifie par les fonctions de C).
- `documents`, `chunks`, `api_tokens` : jamais en SQL direct par A, toujours par les fonctions de B.
- `ai_requests`, `pricing`, `purchases`, `logs` : jamais en SQL direct par A, toujours par les fonctions de C.

---

## 10. Historique

| Date | Qui | Changement |
|---|---|---|
| 17/12/2026 | A | Version 1 : fonctions existantes de B relevées, propositions R-B-01 à R-B-10 et C-01 à C-07 |
| 17/12/2026 | A | Corrections issues de la comparaison avec le code de B (`docs/architecture/ECARTS-CODE.md`, partie 4) : `embed()` ajoutée en 2.1 ; erreurs de `ingest_document()` et `search_question()` complétées ; R-B-08 : `password_changed_at` et index uniques sur les jetons ; C-01 : origine de `mime_type` (nouvelle demande R-B-11) ; C-03 : valeur de `logs.ip` en ligne de commande ; §9 : A n'écrit jamais `users.credits`. Nouvelles demandes : R-B-11 à R-B-13 (B), C-08 à C-10 (C), voir `docs/requests/INDEX.md` |
| 17/12/2026 | A | §4 : `/galaxy_data.php` renvoie aussi `stars_available` et répond 401 en JSON sans session |
| 17/12/2026 | A | Nouvelle demande R-B-14 : `get_document()` et `chunk_count` dans `list_documents()` |
| 17/12/2026 | A | Nouvelle demande R-B-15 (relecture sécurité) : taille du DOCX décompressé, `revoke_all_api_tokens()` |
| 17/12/2026 | A | C-02 et C-04 : formats de retour attendus par les pages crédits, achats et administration (03d) ; statut inchangé : aucune fonction de C-02, C-03, C-04, R-B-06 (partie administration) ni R-B-07 n'existe encore dans le code |
| 17/12/2026 | A | Palier 2, points d'entrée (fichier partagé) : `upload.php` renvoie `chunk_count: null` et `chunks: []` tant que R-B-01 manque (aucun nombre inventé), codes 413 (taille), 422 (fichier ou champ refusé), 429 (limite), 503 (`embed_failed_*`, `stockage_impossible`) ; `chat_stream.php` accepte `question` en champ ou en JSON, répond en JSON `{error, message}` avant l'ouverture du flux (401, 405, 419, 422 `question_invalide` ou `aucun_document`, 429), envoie toujours `retrieval` avant `done` ou `notfound`, et sans `chat_answer()` utilise un repli de A (recherche seule : `retrieval` avec `field` de 500, puis `notfound`, ou `done` avec `answer: ""` et `ai_available: false`) ; `done` porte `ai_available` et `sources[].type` ; `source.php` répond 501 `bientot_disponible` pour tout identifiant tant que R-B-03 manque ; `file.php` sert le fichier par un repli de A tant que R-B-04 manque. Nouveaux codes §7 : `aucun_document`, `introuvable` |
| 17/12/2026 | A | §6 (fichier partagé) : nouvel événement `tekkos:sound {name, volume?, rate?}`, émis par les séquences et joué par `audio/sound.js` |
| 17/12/2026 | A | Palier 4 (fichier partagé) : C-05 complété par `chaos_status()` [PROPOSÉ] ; §4 : format JSON et codes de `/admin/status.php` ; nouvelle page `/galaxy.php` (liste HTML de la carte, filtres GET `type[]` et `q`). Demande `2026-12-17-C-etat-panne-simulee.md` |
| 17/12/2026 | A | §6 (fichier partagé) : nouvel événement `tekkos:world-progress {progress}`, émis pendant le chargement du monde pour le fil de l'ouverture (M1) |
| 17/12/2026 | A | §6 : événements du palier 4 côté front (`speak-word`, `speak-end`, `map-filter`, `map-focus`, `map-ready`, `map-star`) ; `speak` porte aussi `rate` |
| 18/12/2026 | A | §6 : `upload-start` transmet aussi le fichier et le titre ; nouvel événement `tekkos:document-preview` (aperçu d'une page en particules sur la page Documents) |
