# Écarts entre le code et `docs/CONTRACTS.md`

Relevé du 17/12/2026, fait en lecture seule par la session A.

**Code lu**
- `origin/anna-documents` (B, Anna), commit `2d21897`. C'est le commit sur lequel le contrat v1 a été écrit ; aucun commit plus récent. Tous les numéros de ligne ci-dessous renvoient à ce commit.
- `origin/main` : seulement `README.md`. `origin/front` : branche de A, sans code PHP.
- Aucune branche de C (Isa). Aucune fonction de C n'existe.

Valeurs de la colonne « Écart » : **aucun**, **mineur**, **bloquant** (A ne peut pas livrer le point P0 sans repli).

---

## 1. Tableau des écarts

### 1.1 Conventions communes (§1)

| Élément du contrat | État dans le code | Écart | Fichier:ligne | Impact pour A |
|---|---|---|---|---|
| `env('CLE')` | existe : `function env($key)`, sans type ni valeur par défaut. Lit seulement le fichier `.env` avec `parse_ini_file` en mode normal. | mineur | `src/db.php:2-6` | `env()` renvoie `null` (clé absente) ou une chaîne, parfois vide. En mode normal, `true`, `on`, `yes` deviennent `"1"` ; `false`, `off`, `no`, `none`, `null` deviennent `""`. Lire `APP_DEBUG` avec `filter_var(…, FILTER_VALIDATE_BOOL)` et traiter `""` comme absent (`?:` et non `??`). Les variables d'environnement du conteneur ne sont pas lues : le Docker de dev doit monter un fichier `.env`. |
| `db()` | existe, sans type de retour. `ERRMODE_EXCEPTION`, `FETCH_ASSOC`, `charset=utf8mb4`. | mineur | `src/db.php:8-17` | Pas de `DB_PORT`. Pas de `SET time_zone` : `created_at` est à l'heure du serveur MariaDB, alors que A règle PHP sur `Europe/Paris`. Aligner le fuseau dans l'infra (A) ou le demander à B. |
| `int $userId` en premier paramètre, filtre sur l'utilisateur | respecté par toutes les fonctions de B qui touchent aux données | aucun | `src/documents.php:28,54,60,66` ; `src/search.php:4,22` ; `src/api_auth.php:4` | A passe toujours l'id de session. Avec `declare(strict_types=1)` chez A, un id venu de `$_POST` non converti lève `TypeError` : valider (`ctype_digit`), puis convertir en `int`. |
| Erreurs métier en `RuntimeException` à code court | respecté pour `document_vide`, `format_non_supporte`, `docx_illisible`, `embed_failed_<code>`. Mais l'analyse PDF peut lever une `Exception` de smalot/pdfparser (PDF chiffré ou corrompu) avec un message technique en anglais, et la base une `PDOException`. | mineur | `src/extract.php:34` ; `src/documents.php:39-45` | `human_error()` traduit seulement les codes de §7 et renvoie le message générique pour tout le reste. Ne jamais afficher `getMessage()`. |
| L'API REST journalise ses actions (B) | absent : aucun appel de journal dans l'API (`log_action()` de C n'existe pas). | mineur | `public/api.php:13-63` | Aucun pour les pages A. À rappeler à B quand C-03 existera. |
| Texte non fiable stocké tel quel | respecté : titre, description, texte complet et passages stockés bruts. | aucun | `src/documents.php:39-44` | A échappe tout (`e()`, `json_script()`), y compris `filename`, qui contient le nom d'origine du fichier. |

### 1.2 Fonctions existantes de B (§2.1)

| Élément du contrat | État dans le code | Écart | Fichier:ligne | Impact pour A |
|---|---|---|---|---|
| `ingest_document(int $userId, string $path, string $filename, string $mime, string $title, string $description = ''): int` | signature et retour identiques. Embeddings calculés avant la transaction, donc rien n'est écrit en cas d'échec. Texte complet copié dans `documents.content`. | mineur : le contrat oublie l'`Exception` de smalot et `embed_failed_0` (erreur réseau ou délai de 30 s dépassé). Aucun contrôle de longueur du titre. | `src/documents.php:28-52` ; `src/embed.php:11,24-28` | Valider le titre (1 à 255) et la description (≤ 2 000) **avant** l'appel, sinon les embeddings sont payés puis l'insertion échoue. Supprimer le fichier stocké si l'appel échoue (la fonction ne le fait pas). Un gros document fait plusieurs appels de 30 s : prévoir `set_time_limit` sur le dépôt. Le retour ne donne ni `created_at` ni nombre de passages (voir R-B-01). |
| `list_documents(int $userId): array` | identique : `id, title, description, filename, mime_type, created_at`, tri `created_at DESC`. | aucun | `src/documents.php:54-58` | Pas de nombre de passages (P0-06 le veut « si disponible »). Deux dépôts dans la même seconde ont un ordre instable (pas de tri secondaire sur `id`). |
| `update_document(int $userId, int $docId, string $title, string $description): bool` | identique. Renvoie `false` si les valeurs sont inchangées. | confirmé : pas de `PDO::MYSQL_ATTR_FOUND_ROWS` | `src/documents.php:60-64` ; `src/db.php:14` | `false` ne veut pas dire « introuvable ». Repli A : sur `false`, chercher l'id dans `list_documents($userId)` ; présent, succès sans changement ; absent, 404. |
| `delete_document(int $userId, int $docId): bool` | identique. Supprime la ligne puis le fichier, chemin protégé par `basename`. | aucun | `src/documents.php:66-76` | Rien. |
| `detect_mime(string $path, string $originalName): string` | identique. `finfo`, plus l'extension `.docx` quand `finfo` répond `application/zip` ou `application/octet-stream`. | aucun. La liste blanche n'est pas dans la fonction mais dans `api.php`. | `src/extract.php:6-13` ; `public/api.php:43` | En attendant `handle_upload()`, A applique la même liste blanche : `text/plain`, `application/pdf`, `MIME_DOCX`. Un `.txt` qui contient du HTML ou un `.csv` sera détecté `text/html` ou `text/csv`, donc refusé. |
| `search_question(int $userId, string $question, ?int $k = null): array` | identique | mineur : le contrat ne liste aucune erreur ; le code peut lever `embed_failed_*`. | `src/search.php:22-25` | Repli P0-07 : attraper `embed_failed_*`. Refuser une question vide avant l'appel. |
| `search(int $userId, array $queryVector, ?int $k = null): array` | identique : `chunk_id, document_id, titre_document, position, texte, distance`, tri par distance. | mineur : `RAG_TOP_K` vide donne `LIMIT 0`, donc un tableau vide sans erreur. Pas de `mime_type` dans les lignes alors que `top[]` de C-01 en contient un. `$k` non borné. Pas d'index vectoriel (parcours complet). | `src/search.php:4-20` (ligne 5 pour `RAG_TOP_K`) | En local, mettre `RAG_TOP_K=5` dans `.env`, sinon le repli P0-07 répond toujours « introuvable ». `top[].type`, déduit de `mime_type`, dépend de C, qui devra joindre `documents` ou obtenir la colonne de B. |
| `create_api_token(int $userId): string` | identique. 32 octets aléatoires ; seul le haché sha256 est stocké. | aucun | `src/api_auth.php:4-8` | P0-11 : création seulement. Lister et révoquer attendent R-B-06. |
| constante `MIME_DOCX` | existe | aucun. Définie dans `extract.php`, qui charge `vendor/autoload.php`. | `src/extract.php:2,4` | Toute page A qui inclut `documents.php` exige `composer install`, sinon erreur fatale. À écrire dans la notice et dans le Docker de dev. |

### 1.3 Demandes à B (§2.2) : rien n'est encore codé

| Élément du contrat | État dans le code | Écart | Fichier:ligne | Impact pour A |
|---|---|---|---|---|
| R-B-01 `list_chunk_refs()` | absente | bloquant pour M4 et la galaxie, pas pour P0 | | Réponse 201 de `upload.php` sans `chunk_count` ni `chunks` ; galaxie vide annoncée. |
| R-B-02 `handle_upload()` | absente. Une logique proche est écrite en ligne dans l'API ; elle garde l'extension d'origine et ne vérifie pas `move_uploaded_file`. | **bloquant** (P0-06) | `public/api.php:35-48` | Repli prévu : dépôt web seulement en local. A ne recopie pas le bloc de `api.php`. |
| R-B-03 `get_chunk()` | absente | moyen (palier 2) | | Panneau source construit à partir de l'extrait reçu. |
| R-B-04 `get_document_file()` | absente | moyen (palier 2) | | Pas d'ouverture du fichier original. |
| R-B-05.1 repli `getallheaders()` | absent | mineur | `src/api_auth.php:11` | `SetEnvIf Authorization` dans le vhost de A suffit. |
| R-B-05.2 nom aléatoire, extension tirée du MIME | absent : `<16 hex>_<nom d'origine nettoyé>` | **bloquant** (sécurité, voir S1) | `public/api.php:46` | Voir S1. |
| R-B-05.3 retour de `move_uploaded_file` vérifié | absent | mineur | `public/api.php:48` | Une erreur disque devient `document_vide` ou une erreur de lecture. |
| R-B-05.4 `MYSQL_ATTR_FOUND_ROWS` | absent | mineur | `src/db.php:14` | Repli décrit en 1.2. |
| R-B-05.5 `INI_SCANNER_RAW` | absent | mineur | `src/db.php:4` | Voir S3 : mot de passe de base sans caractères spéciaux en attendant. |
| R-B-05.6 `RAG_TOP_K` vide vaut 5 | absent | mineur | `src/search.php:5` | Mettre `RAG_TOP_K=5` dans chaque `.env`. |
| R-B-05.7 `EMBED_PROVIDER` et contrôle de `EMBED_DIM` | absents. Format de requête et de réponse Cohere codé en dur. `EMBED_DIM` figure dans `.env.example` mais n'est lu nulle part. Dimension 1024 figée dans le schéma. | mineur pour A, exigence du cahier §10 non tenue | `src/embed.php:16-21,30` ; `.env.example:4` ; `sql/schema.sql:35` | Aucun pour les pages. Point de soutenance pour B. |
| R-B-05.8 plafond de texte, `document_trop_long` | absent | mineur | `src/documents.php:29-34` | Voir S4. |
| R-B-05.9 validation des longueurs | absente | mineur | `src/documents.php:39,61` ; `public/api.php:49` | A valide de son côté avant chaque appel. |
| R-B-05.10 saut de page DOCX | absent. Les cellules de tableau (`</w:tc>`) sont aussi collées sans espace. | mineur | `src/extract.php:25` | Passages de DOCX parfois mal découpés. |
| R-B-05.11 `composer.json` complet | absent : seulement `smalot/pdfparser ^2.15` | mineur | `composer.json:1-5` | La notice de A doit lister les extensions PHP (pdo_mysql, mbstring, curl, zip, fileinfo). |
| R-B-06 admin des documents, liste et révocation des jetons | absentes | **bloquant** pour P0-11 (lister, révoquer) et P0-14 (documents) | | Jetons : création seulement. Documents de l'admin : « bientôt disponible » (§9 interdit le SQL direct de A sur `documents`). |
| R-B-07 `delete_user_files()` | absente | **bloquant** pour P0-14 (suppression de compte) | | Voir S7. |
| R-B-08 colonnes de `users` | absentes. `users` n'a que les colonnes de base. | **bloquant** pour P0-04 (attente croissante), P0-08 (expiration du lien), P0-10 (changement d'e-mail) | `sql/schema.sql:3-17` | Voir la partie 2. |
| R-B-09 carte du sens, R-B-10 `EMBED_PROVIDER=fake` | absents | optionnel | | Constellations au lieu de la carte ; tests e2e marqués `@ia`. |

### 1.4 Fonctions de C (§3)

| Élément du contrat | État dans le code | Écart | Fichier:ligne | Impact pour A |
|---|---|---|---|---|
| C-01 `chat_answer()` | absente, aucune branche de C | **bloquant** (P0-07) | | Repli : passages de `search_question()` annoncés comme tels. |
| C-02 crédits, offres, achats, factures | absentes | **bloquant** (P0-13) | | Pages « bientôt disponible ». |
| C-03 `log_action()` | absente | **bloquant** pour la preuve du journal (P0-04, P0-14) | | Appels protégés par `function_exists`, signalés. |
| C-04 statistiques, coûts, journaux | absentes | **bloquant** (P0-14) | | Pages admin vides annoncées. |
| C-05, C-06, C-07 | absentes | optionnel | | Pas de panne simulée ; historique seulement par l'API de B. |
| Colonnes dont C aura besoin (schéma de B) | `logs` sans colonne de contexte (C-03 prend `$context`) ; `ai_requests` sans `provider`, `status`, `latency_ms`, `best_distance` (résultat de C-01) ; `purchases` sans offre, statut, adresse de facturation, HT et TTC, devise, numéro de facture ; rien pour l'abonnement (`until`) ni pour le quota gratuit (`free_left`) | à convenir entre B et C | `sql/schema.sql:47-58,64-82` | Les pages crédits et admin de A afficheront ce que C pourra fournir. A ne demande rien de plus. |

### 1.5 Codes d'erreur (§7)

| Élément du contrat | État dans le code | Écart | Fichier:ligne | Impact pour A |
|---|---|---|---|---|
| `fichier_manquant` | seulement dans l'API, pour toute erreur d'envoi | mineur : `UPLOAD_ERR_INI_SIZE` et `UPLOAD_ERR_FORM_SIZE` donnent `fichier_manquant` au lieu de `fichier_trop_gros` | `public/api.php:36-37` | A traduit lui-même ces deux codes PHP en attendant `handle_upload()`. |
| `fichier_trop_gros` | seulement dans l'API, test sur 10 Mo | aucun | `public/api.php:39-40` | Même limite côté web (10 Mo, PHP et Apache réglés à 12 Mo). |
| `format_non_supporte` | existe | aucun | `src/extract.php:39` ; `public/api.php:44` | |
| `document_vide` | existe | aucun | `src/documents.php:30-31` | Couvre aussi le PDF scanné (texte vide). |
| `docx_illisible` | existe | aucun | `src/extract.php:18,23` | |
| `document_trop_long` | absent | mineur (R-B-05.8) | | Jamais reçu pour l'instant. |
| `stockage_impossible` | absent | mineur (R-B-02) | | Jamais reçu pour l'instant. |
| `embed_failed_*` | existe, dont `embed_failed_0` (réseau) | aucun. L'API le transforme en `erreur_serveur` 500. | `src/embed.php:27-28` ; `public/api.php:61-63` | Traduire par préfixe (`str_starts_with`). |
| Codes de C (`quota_epuise`…) | absents | attendus avec C | | |
| Codes hors contrat | `non_autorise` (401), `introuvable` (404), `route_inconnue` (404), `erreur_serveur` (500) | API seulement | `public/api.php:15,27,58,63` | A n'a pas à les traduire. |

### 1.6 Variables d'environnement (§8)

| Élément du contrat | État dans le code | Écart | Fichier:ligne | Impact pour A |
|---|---|---|---|---|
| `DB_HOST`, `DB_NAME`, `DB_USER`, `DB_PASS` | dans `.env.example`, lues | aucun | `.env.example:5-8` ; `src/db.php:11-13` | Voir 1.7 pour `DB_NAME`. |
| `EMBED_API_URL`, `EMBED_API_KEY`, `EMBED_MODEL` | dans `.env.example`, lues | aucun | `.env.example:1-3` ; `src/embed.php:7,13,17` | |
| `EMBED_DIM` | dans `.env.example`, jamais lue | mineur | `.env.example:4` | |
| `EMBED_PROVIDER` | absente | conforme au statut « manque » | | |
| `RAG_TOP_K` | dans `.env.example`, vide | mineur (voir R-B-05.6) | `.env.example:9` ; `src/search.php:5` | |
| `RAG_MAX_DISTANCE`, `LLM_*`, `LLM_FALLBACK_*` | absentes | attendues avec C | | |
| `APP_ENV`, `APP_DEBUG`, `APP_URL`, `MAIL_*`, `SESSION_LIFETIME`, `VITE_DEV_SERVER` | absentes | à ajouter par A | `.env.example` | Fichier partagé : l'ajout se signale dans le message de commit. |

### 1.7 Données (§9) et schéma

| Élément du contrat | État dans le code | Écart | Fichier:ligne | Impact pour A |
|---|---|---|---|---|
| `users` lue et écrite par A | `id, email (UNIQUE), password_hash, first_name, last_name, role ENUM('user','admin'), is_verified, is_active, verify_token VARCHAR(64), reset_token VARCHAR(64), reset_expires, credits INT DEFAULT 10, created_at` | mineur : `credits` est dans `users` mais relève de C. Pas d'index sur `verify_token` ni `reset_token`. | `sql/schema.sql:3-17` | A n'écrit jamais `credits` (à préciser au contrat). L'unicité de l'e-mail est insensible à la casse (collation `utf8mb4_unicode_ci`) ; A normalise quand même en minuscules. Les colonnes de 64 caractères reçoivent le haché sha256. |
| `documents`, `chunks`, `api_tokens` par les fonctions de B | conformes. En plus du contrat : `documents.content LONGTEXT` (texte complet), `chunks.user_id` dupliqué (sert au filtre de recherche). `api_tokens` : `id, user_id, token_hash, created_at`, sans nom, ni dernier usage, ni expiration. | aucun | `sql/schema.sql:18-46` | Page jetons : seulement date de création. |
| `ai_requests`, `pricing`, `purchases`, `logs` par les fonctions de C | tables créées par B, aucune fonction de C | voir 1.4 | `sql/schema.sql:47-82` | `logs.ip` est `NOT NULL` : voir partie 2. |
| Suppression d'un utilisateur | `ON DELETE CASCADE` sur `documents`, `chunks`, `api_tokens`, `ai_requests`, `purchases` ; `SET NULL` sur `logs` | hors contrat | `sql/schema.sql:27,36-37,45,57,73,81` | Voir S7. |
| Nom de la base | `CREATE DATABASE IF NOT EXISTS projetweb` puis `USE projetweb` en tête du script | hors contrat | `sql/schema.sql:1-2` | Docker de dev et prod : `DB_NAME=projetweb`, sinon le schéma est importé dans une autre base que celle lue par `db()`. |
| Comptes de démonstration et admin | aucune donnée d'amorçage dans le schéma | hors contrat | | À faire par A avec `bin/create-user.php` (P0-05). |

### 1.8 Ce que le code fait sans que le contrat le dise

- **Fonctions publiques hors contrat** : `chunk_text()` (`src/documents.php:6`), `embed()` (`src/embed.php:4`), `extract_docx()` (`src/extract.php:15`), `extract_text()` (`src/extract.php:29`), `bearer_token()` (`src/api_auth.php:10`), `api_user()` (`src/api_auth.php:15`), `json_out()` (`public/api.php:7`). A ne déclare aucune fonction de même nom, sinon erreur fatale « Cannot redeclare ». Noms à éviter en particulier : `env`, `db`, `search`, `embed`, `json_out`.
- **`embed()` manque au contrat §2.1** alors que C-01 en a besoin pour `field` (une seule mise en vecteur de la question, puis `search(…, 500)`).
- **Découpage** : passages de 1 000 caractères, recouvrement de 150, coupure sur un saut de ligne ou sur `. ` (`src/documents.php:6-26`). Les positions commencent à 1 (`src/documents.php:44`).
- **Routes de l'API** (`public/api.php`) : `GET /api.php/documents` (21-23), `DELETE /api.php/documents/{id}` (24-28), `GET /api.php/history` (29-33), `POST /api.php/documents` avec `file`, `title`, `description`, réponse 201 `{id, title}` (34-57). Les routes passent par `PATH_INFO` : le vhost de A doit le laisser passer (test `/api.php/documents` dans `smoke.sh`).
- **Titre par défaut** : nom du fichier sans extension si le titre est vide (`public/api.php:49`). A peut faire de même pour rester cohérent.
- **`api_user()`** refuse les comptes désactivés (`is_active = 1`) mais pas les comptes non validés (`src/api_auth.php:20`). Désactiver un compte depuis l'admin coupe donc aussi l'API.
- **`GET /history`** lit `ai_requests` en SQL direct (`public/api.php:30`), alors que §9 réserve cette table aux fonctions de C. Frontière B et C, sans effet sur A.

---

## 2. Ce qui manque pour A

| Besoin de A | P0 concerné | À qui | Référence | Repli A en attendant |
|---|---|---|---|---|
| Réception sûre d'un fichier : `handle_upload()` | P0-06 | B | R-B-02 | Dépôt web seulement en local. |
| `users.verify_expires` | P0-08 | B | R-B-08 | Lien refusé si `created_at` date de plus de 24 h. |
| `users.pending_email` | P0-10 | B | R-B-08 | Changement d'e-mail désactivé, annoncé. |
| `users.failed_logins`, `users.locked_until` | P0-04 | B | R-B-08 | Compteur en session seulement (contournable), signalé. |
| `users.last_login_at` | P0-14 | B | R-B-08 | Colonne absente de la liste admin. |
| Invalider toutes les sessions après réinitialisation : `users.password_changed_at DATETIME NULL` (ou un compteur), comparé à l'heure de connexion gardée en session | P0-09 | B | **hors contrat, à ajouter à R-B-08** | Régénérer seulement la session courante (minimum accepté par P0-09). |
| Index uniques sur `users.verify_token` et `users.reset_token` | P0-08, P0-09 | B | hors contrat | Aucun (performance seulement). |
| Limitation des tentatives par adresse IP | P0-04 | C (lecture du journal) ou B (table dédiée) | hors contrat | Limitation par compte seulement, quand R-B-08 existera. |
| Nombre de passages par document : `list_chunk_refs()` ou `chunk_count` dans `list_documents()` | P0-06, M4 | B | R-B-01 | Colonne masquée. |
| Liste et révocation des jetons API | P0-11 | B | R-B-06 | Création seulement. |
| Documents de tous les utilisateurs, suppression admin | P0-14 | B | R-B-06 | « Bientôt disponible ». |
| Fichiers d'un compte supprimé : `delete_user_files()` | P0-14 | B | R-B-07 | Désactivation proposée à la place de la suppression. |
| `get_chunk()`, `get_document_file()` | palier 2 (M6) | B | R-B-03, R-B-04 | Extrait de la réponse. |
| `mime_type` dans les résultats de recherche | P0-07 (type de la source) | B ou C | C-01 | A déduit le type à partir de `list_documents()`. |
| `chat_answer()` | P0-07 | C | C-01 | Passages de `search_question()`. |
| `log_action()` | P0-04 et toutes les actions | C | C-03 | Appels protégés par `function_exists`. |
| Crédits, offres, achat, historique, factures | P0-13 | C | C-02 | « Bientôt disponible ». |
| Statistiques, coûts, journaux | P0-14 | C | C-04 | « Bientôt disponible ». |
| Journal depuis la ligne de commande : `logs.ip` est `NOT NULL` et `REMOTE_ADDR` n'existe pas en CLI | P0-05 (`bin/create-user.php`) | C | C-03 | Ne pas journaliser en CLI, ou demander à C une valeur `cli`. |
| Variables `APP_*`, `MAIL_*`, `SESSION_LIFETIME`, `VITE_DEV_SERVER` dans `.env.example` | P0-02, P0-03 | A | §8 | |
| Vhost : `DocumentRoot` sur `public/`, refus de `storage/` et des fichiers cachés, `SetEnvIf Authorization`, `PATH_INFO` vers `api.php`, limites d'envoi à 12 Mo | P0-01 | A | R-B-05.1 | |
| Docker de dev : `composer install`, base `projetweb`, `.env` monté en fichier, `RAG_TOP_K=5`, fuseau horaire aligné | P0-02 | A | | |

---

## 3. Sécurité

Gravité : **haute**, **moyenne**, **faible**. Aucune n'est à corriger par A dans le code de B ; A s'en protège dans son périmètre et les signale.

**S1. Fichier stocké avec son extension d'origine (haute si l'infra est mal réglée).** `public/api.php:46-48`. Le nom stocké garde l'extension envoyée (`.php`, `.phtml`, `.html`, `.svg`). Un PDF polyglotte, ou un texte dont le `<?php` n'est pas en tête (donc détecté `text/plain`), passe la liste blanche. Si `storage/` est servi par Apache, c'est une exécution de code. Le retour de `move_uploaded_file` n'est pas vérifié. **A** : `DocumentRoot` sur `public/`, `storage/` hors du site et refusé ; ne jamais servir un fichier par une URL vers `storage/` ; `file.php` (palier 2) envoie le `mime_type` de la base avec `nosniff`, jamais l'extension ; ne pas recopier ce nommage dans le dépôt web.

**S2. `.env` à la racine du dépôt (haute si l'infra est mal réglée).** `src/db.php:4`. Si `DocumentRoot` pointe sur la racine, `/.env` est lisible : mot de passe de la base et clés d'API. **A** : vérifié par P0-01 (`/.env`, `/.git/config`, `/composer.json`, `/src/db.php` en 403 ou 404).

**S3. Lecture du `.env` en mode normal (moyenne).** `src/db.php:4`. Un `;` commence un commentaire : la valeur est tronquée sans erreur. `!`, `(`, `"`, `=` provoquent une erreur d'analyse : `parse_ini_file` renvoie `false` avec un avertissement, et toutes les clés valent `null`. Cela pousse vers des mots de passe faibles. **A** : `display_errors=Off` et gestionnaire d'exceptions global ; mot de passe de base long et alphanumérique en attendant R-B-05.5.

**S4. Déni de service par document (moyenne).** Pas de plafond de texte (`src/documents.php:29-34`) ; `word/document.xml` lu entièrement en mémoire, sans limite de taille, donc sensible à une bombe ZIP (`src/extract.php:20`) ; PDF analysé en mémoire (`src/extract.php:34`) ; appels d'embeddings séquentiels de 96 passages, 30 s chacun (`src/embed.php:6,11`). Un TXT de 10 Mo donne environ 12 000 passages, soit environ 125 appels payants. **A** : limite d'envoi à 10 Mo, `memory_limit` et durée maximale réglés pour le dépôt, `Throwable` attrapé, message générique.

**S5. Jetons API sans expiration ni révocation (moyenne).** `src/api_auth.php:4-8,20`. Un jeton fuité reste valable jusqu'à une suppression manuelle en base. `api_user()` ne vérifie pas `is_verified`. **A** : P0-11 dépend de R-B-06 ; en attendant, la désactivation du compte (`is_active = 0`) coupe l'API.

**S6. Messages techniques possibles (moyenne).** `src/extract.php:34` (smalot), `src/documents.php:39-45` (`PDOException` « Data too long »), `src/db.php:10-15` (échec de connexion). **A** : aucune exception affichée ; `human_error()` ne connaît que les codes de §7 ; détail dans `error_log` seulement.

**S7. Suppression d'un compte (moyenne).** `sql/schema.sql:27,36-37,45,57,73` ; `src/documents.php:74`. La cascade efface les lignes, mais les fichiers restent dans `storage/` (données personnelles orphelines). Elle efface aussi les achats et les factures (conservation légale) et les coûts IA (statistiques admin faussées). **A** : dans l'admin, proposer d'abord la désactivation ; suppression avec confirmation et appel de `delete_user_files()` quand R-B-07 existera ; signaler à B et C le problème des factures.

**S8. Lien de validation sans expiration (faible).** `sql/schema.sql:12`. Pas de `verify_expires`. **A** : ne stocker que le haché sha256, usage unique, expiration calculée sur `created_at` en attendant R-B-08.

**S9. API REST : en-tête `Authorization` perdu sous PHP-FPM (faible, fonctionnel).** `src/api_auth.php:11`. Sans `SetEnvIf`, toute requête renvoie 401. **A** : vhost.

**S10. Points vérifiés sans problème.**
- Toutes les requêtes SQL sont préparées. Aucune entrée utilisateur n'est concaténée ; le DSN ne concatène que des valeurs du `.env` (`src/db.php:11`).
- Toutes les fonctions de B filtrent sur `user_id`. Aucune ne prend un id de document seul. `search()` filtre sur `chunks.user_id`, écrit avec le même `$userId` que le document (`src/documents.php:40,44`).
- `delete_document()` protège le chemin par `basename` (`src/documents.php:74`).
- Jetons API de 256 bits ; seul le haché est stocké (`src/api_auth.php:5-6`).
- Extraction DOCX par `strip_tags`, sans analyseur XML : pas de XXE (`src/extract.php:25-26`).
- Reste à A (contrat §1) : tout texte venant de la base (titres, descriptions, noms de fichiers, passages, réponses) est échappé à l'affichage.

---

## 4. Corrections à reporter dans `CONTRACTS.md`

1. §2.1 : ajouter `embed(array $texts, string $inputType = 'search_document'): array` (utile à C pour `field`).
2. §2.1 : erreurs de `ingest_document()` : ajouter l'`Exception` de smalot/pdfparser et `embed_failed_0` ; erreurs de `search_question()` : `embed_failed_*`.
3. §2.2 R-B-08 : ajouter `password_changed_at DATETIME NULL` et des index uniques sur `verify_token` et `reset_token`.
4. §3 C-01 : préciser qui fournit `mime_type` pour `top[]` (`search()` ne le renvoie pas).
5. §9 : préciser que A n'écrit jamais `users.credits` (colonne de C dans une table lue par A).
6. §3 C-03 : `logs.ip` est `NOT NULL` ; préciser la valeur utilisée en ligne de commande.
