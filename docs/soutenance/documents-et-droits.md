# Fiche de soutenance : documents, fichiers et contrôle des droits

Rôle A. Fichiers de A : `public/documents.php`, `upload.php`, `file.php`, `source.php`, `src/web/upload_flow.php`, `upload_provisoire.php`, `documents_view.php`, `files.php`, `file_provisoire.php`, `tests/e2e/droits.spec.js`, `droits-documents.spec.js`. Fichiers de B appelés (lecture seule) : `src/documents.php`, `src/extract.php`, `src/embed.php`.

## En une phrase

L'utilisateur dépose un TXT, un PDF texte ou un DOCX, le retrouve dans sa liste, le modifie, le supprime ou l'ouvre. Tout se fait sur **ses** documents seulement : le document d'un autre donne toujours 404.

## Le parcours

### Dépôt

Deux entrées pour la même suite d'appels : le formulaire classique (`documents.php`, action `upload`, repli sans JS) et le dépôt XHR (`upload.php`, appelé par `ui/upload.js`).

1. `documents.php:24` ou `upload.php:25` : `require_login()` ou `require_login_json()` (401 en JSON, sans redirection).
2. Corps trop gros : PHP vide `$_POST` et `$_FILES`, jeton CSRF compris. `doc_post_too_large()` (`documents_view.php:114`) le détecte pour afficher « Ce fichier dépasse 10 Mo » (413) au lieu de « session expirée » (`documents.php:39-45`, `upload.php:34`).
3. CSRF (`documents.php:46`, `upload.php:37`), puis titre et description validés (`validate_text`, 255 et 2 000 caractères).
4. `doc_upload_throttle` : 30 dépôts par heure et par utilisateur (voir la fiche « limitation et abus »).
5. `doc_ingest_upload` (`upload_flow.php:40`) : reçoit le fichier avec `handle_upload()` de B si elle existe, sinon le repli `upload_provisoire()` de A (`upload_flow.php:47`). Aujourd'hui `handle_upload` n'existe pas dans `src/` : c'est le repli qui tourne (demande R-B-02).
6. `upload_provisoire` (`upload_provisoire.php:29`) :
   - code d'erreur PHP, taille ≤ 10 Mo (`DOC_MAX_BYTES`), taille 0 refusée (`:70-108`) ;
   - `is_uploaded_file` : le fichier vient bien d'un envoi HTTP (`:103`) ;
   - type détecté sur le **contenu** par `detect_mime()` de B (`finfo`), pas sur l'extension (`:37`). `doc_type()` ne laisse passer que PDF, DOCX, TXT (`documents_view.php:43`) ;
   - nom stocké **aléatoire** : `bin2hex(random_bytes(16))` plus l'extension tirée du type (`:48`). Le nom d'origine ne sert qu'à proposer un titre (`doc_clean_original_name`, `:111`) ;
   - dossier `storage/` hors de `public/`, vérifié inscriptible (`:43-47`), `move_uploaded_file` vérifié (`:50`).
7. `ingest_document()` de B (`src/documents.php:28`) : extraction, découpage, embeddings, insertion en transaction. Voir la fiche « chat et flux SSE » pour le détail.
8. Si l'indexation échoue, le fichier déjà rangé est supprimé (`upload_flow.php:52-54`). Une exception inconnue devient `depot_impossible` ou `pdf_illisible` : le message technique de la bibliothèque PDF n'est jamais affiché (`:56-62`).
9. `audit($userId, 'document_upload', ...)` (`upload_flow.php:65`). Réponse : redirection 303 (formulaire) ou 201 JSON (XHR).
10. Codes d'erreur : 413 trop gros, 422 refusé, 429 trop de dépôts, 503 service d'embeddings ou stockage (`doc_upload_status`, `upload_flow.php:74`).

### Liste, modification, suppression (`public/documents.php`)

- La liste : `doc_list_for_view($userId)` (`documents_view.php:141`) appelle `list_documents($userId)` de B, qui filtre par `WHERE user_id = ?` (`src/documents.php:55`).
- `doc_find_for_user` (`documents_view.php:166`) cherche un document **dans la liste de l'utilisateur de la session**. Un identifiant d'un autre utilisateur n'est pas dans la liste, donc `null`, donc `abort(404)` (`documents.php:80-83`, `:133-135`).
- `update_document($userId, $id, ...)` et `delete_document($userId, $id)` de B filtrent encore sur `user_id` (`src/documents.php:62`, `:67-73`). Double barrière : A refuse, B refuse aussi.
- Tout identifiant venu du navigateur passe par `parse_id()` (`validation.php:69`), un entier strictement positif, sinon null donc 404.
- Un identifiant n'est jamais lu dans un champ qui désigne le propriétaire : le propriétaire vient toujours de la session.

### Ouvrir le fichier (`public/file.php`, `src/web/files.php`)

1. `require_login()` (redirection vers la connexion si besoin), `parse_id($_GET['doc'])` (`file.php:23-29`).
2. `get_document_file($userId, $docId)` de B si elle existe, sinon `file_provisoire()` (`file_provisoire.php:71`). Elle cherche le document dans `list_documents($userId)`, donc dans les documents de l'utilisateur. Le chemin est construit à partir du nom stocké en base, jamais d'une donnée du navigateur, et le nom est contrôlé (`file_safe_stored_name` : pas de `/`, `\`, `..`, nom caché ou caractère de contrôle) puis `realpath` doit rester dans `storage/` (`file_storage_path`, `:51-64`).
3. Document absent, étranger ou fichier manquant : `abort(404)` (`file.php:32-34`).
4. `file_send` (`files.php:58`) : type MIME de la liste blanche (`DOC_TYPES`), sinon 404 ; `X-Content-Type-Options: nosniff` ; `Content-Disposition` avec nom nettoyé et `filename*=UTF-8''` (`:33-40`) ; `Cache-Control: private` ; CSP du fichier : `sandbox; default-src 'none'` pour TXT et DOCX (`file_csp`, `:47`). Pour un PDF la CSP ne contient pas `sandbox`, car la visionneuse PDF de Chrome refuse un document sandboxé. `readfile` sans tampon.

### Ouvrir un passage (`public/source.php`)

`require_login_json()`, `parse_id`, puis `get_chunk($userId, $chunkId)` de B. Aujourd'hui `get_chunk` n'existe pas : la page répond 501 « bientôt disponible » à tout le monde, pour tout identifiant, donc elle ne révèle pas non plus l'existence d'un passage (`source.php:28-34`).

### La suite de tests des droits

| Fichier | Ce qu'il prouve |
|---|---|
| `tests/e2e/droits-documents.spec.js` | Alice dépose un document. Bruno, dans un autre contexte de navigateur, forge des GET (`?edit=ID`, `?delete=ID`) et des POST (`update`, `delete`) avec **son propre** jeton CSRF : 404 partout, sans message technique, document d'Alice intact. Bruno reçoit aussi 404 sur `file.php?doc=ID`, et sur `source.php` (404, ou 501 tant que `get_chunk` manque). Le chat de Bruno ne cite jamais le document d'Alice. Console sans erreur. |
| `tests/e2e/droits.spec.js` | Visiteur renvoyé vers la connexion ; utilisateur simple en 403 sur `/admin/` ; administrateur admis ; compte désactivé déconnecté à la requête suivante ; profil et jetons exigent une session ; toute action sans jeton CSRF reçoit 419 ; Bruno ne révoque pas le jeton d'Alice (404) ; action inconnue en 404 ; une réinitialisation de mot de passe ferme les autres sessions. |
| `tests/e2e/admin.spec.js` | Parcours de l'administration (voir la fiche « administration »). |

Ces tests tournent avec `npm run e2e` contre le site local (Docker). Ils lisent des mots de passe de test dans des variables d'environnement (`TEKKOS_TEST_PASSWORD`), jamais dans le dépôt. Si les mots de passe manquent, le test se saute (`test.skip`) : un test « sauté » n'est pas un test « réussi ».

## Les choix

| Choix | Alternative écartée | Pourquoi |
|---|---|---|
| 404 pour un document d'autrui | 403 | 403 dirait « il existe mais pas pour toi » : on révélerait l'existence. 404 ne dit rien. |
| Chercher dans la liste de l'utilisateur | Charger par identifiant puis comparer le propriétaire | Un oubli de comparaison créerait une faille. Ici, la donnée d'autrui n'est jamais chargée. |
| Nom stocké aléatoire, hors de `public/` | Nom d'origine dans un dossier public | Pas d'écrasement, pas de `../`, pas de fichier exécutable servi par Apache. |
| Type détecté sur le contenu | Extension ou type envoyé par le navigateur | Les deux sont librement falsifiables. |
| Fichier servi par PHP (`readfile`) | Lien direct vers le dossier | Chaque ouverture refait le contrôle de propriété. |
| Repli provisoire dans A | Attendre B | Demandes R-B-02 et R-B-04 ouvertes. Le repli a la même signature : on le supprime quand B livre. |

## La sécurité

- Droits : session d'abord, propriétaire ensuite, sur chaque action (cahier §19, règle « ressource d'un autre : 404 »).
- CSRF sur chaque POST ; GET sans effet (les pages `?edit=` et `?delete=` sont seulement des écrans).
- Upload : type sur le contenu, taille, nom aléatoire, dossier hors web, `is_uploaded_file`, nettoyage en cas d'échec.
- Téléchargement : liste blanche de types, `nosniff`, CSP `sandbox` pour TXT et DOCX, nom de fichier nettoyé (pas d'injection d'en-tête, `file_clean_name`, `files.php:17`).
- Aucun message technique : exceptions converties en codes courts (`exception_code`, `errors.php:67`).
- Limite par utilisateur : 30 dépôts par heure.

## Les limites connues

- `detect_mime` (B, `src/extract.php:6`) accepte un fichier dont l'extension est `.docx` et dont le contenu est `application/zip` ou `octet-stream` : n'importe quel ZIP renommé `.docx` passe cette étape (il échoue ensuite à l'extraction avec `docx_illisible`). Le contrôle est correct mais pas fin.
- Bombe ZIP dans un DOCX (S7) : à corriger côté B (demande R-B-15). Pas de contrôle de taille de `word/document.xml`.
- Pas d'antivirus ni de scan de contenu : on accepte des documents, on ne les exécute pas.
- PDF scannés (images) non pris en charge : `document_vide`.
- Pas de limite de quota de stockage par utilisateur : seulement 30 dépôts par heure et 10 Mo par fichier.
- `source.php` renvoie 501 tant que `get_chunk()` de B n'existe pas.
- `delete_document` de B supprime la ligne **puis** le fichier, avec `@unlink` : un échec de suppression du fichier laisserait un fichier orphelin silencieux.

## Questions probables du jury

1. **Comment empêchez-vous Bruno de lire le document d'Alice ?** Le document est cherché parmi ceux de l'utilisateur de la session. Un identifiant d'autrui n'y est pas : 404. B filtre aussi par `user_id` en SQL. Un test e2e le prouve.
2. **Pourquoi 404 et pas 403 ?** Pour ne pas confirmer qu'un document existe.
3. **Comment vérifiez-vous le type d'un fichier ?** Sur le contenu avec `finfo`, puis liste blanche PDF, DOCX, TXT. L'extension et le type annoncé par le navigateur ne comptent pas. Exception : un ZIP nommé `.docx` est accepté comme DOCX puis rejeté à l'extraction.
4. **Où sont stockés les fichiers et sous quel nom ?** Dans `storage/`, à la racine du dépôt, hors du `DocumentRoot` (qui est `public/`). Nom : 32 caractères hexadécimaux aléatoires et l'extension.
5. **Que se passe-t-il si l'indexation échoue au milieu ?** L'embedding est calculé avant d'ouvrir la transaction SQL ; l'insertion du document et de ses passages est en transaction avec `rollBack`. Le fichier rangé est supprimé par `doc_ingest_upload`.
6. **Pourquoi vérifier `is_uploaded_file` ?** Pour s'assurer que `tmp_name` vient d'un vrai envoi HTTP et pas d'un chemin forgé.
7. **Un fichier envoyé en PDF malveillant peut-il exécuter du JavaScript chez l'utilisateur ?** On le sert avec le type `application/pdf`, `nosniff`, et sans possibilité d'être affiché dans une iframe. La visionneuse du navigateur décide du reste. Pour TXT et DOCX, la CSP `sandbox` interdit toute exécution.
8. **Qu'est-ce qui se passe si le fichier fait 20 Mo ?** Apache a `LimitRequestBody 15 Mio`, PHP `post_max_size 14M`. Au-delà de PHP, `$_POST` est vide : on le détecte (`doc_post_too_large`) et on affiche « dépasse 10 Mo » avec un 413.

## À savoir refaire au tableau

```
POST /upload.php (file, title)           ► session ?  non ► 401
   ► CSRF ?  non ► 419
   ► limite 30/h ?  dépassée ► 429
   ► finfo(contenu) ∈ {pdf, docx, txt} ?  non ► 422
   ► ≤ 10 Mo ?  non ► 413
   ► storage/<32 hex>.<ext>                 (hors public/)
   ► B : extraction → morceaux → embeddings → INSERT (transaction)
        échec ► supprimer le fichier, code court
   ► 201 {document}
GET /documents.php?edit=42   42 ∈ list_documents(user de la session) ? non ► 404
```
