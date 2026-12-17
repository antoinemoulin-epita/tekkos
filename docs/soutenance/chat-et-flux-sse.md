# Fiche de soutenance : le chat, le flux SSE et le RAG de bout en bout

Rôle A. Fichiers de A : `public/chat.php`, `public/chat_stream.php`, `src/web/chat_flow.php`, `sse.php`, `chat_provisoire.php`, `documents_view.php` (seuil, extraits), `front/src/bridge/sse.js`, `front/src/ui/chat.js`, `ui/citations.js`. Fichiers de B lus en lecture seule : `src/extract.php`, `src/documents.php`, `src/embed.php`, `src/search.php`, `sql/schema.sql`. Fichier de C attendu : `chat_answer()` (contrat C-01, **absent aujourd'hui**).

## En une phrase

L'utilisateur pose une question ; le serveur cherche les passages de **ses** documents les plus proches, les envoie au navigateur au fil de l'eau (SSE), puis la réponse, ou dit « introuvable » si rien n'est assez proche.

## Le RAG de bout en bout, tel qu'il est codé

RAG veut dire « génération augmentée par la recherche » : on cherche d'abord dans les documents, puis on fait écrire la réponse à partir de ce qu'on a trouvé.

### 1. Dépôt (B)

| Étape | Code | Détail |
|---|---|---|
| Extraction | `extract_text` (`src/extract.php:29`) | TXT : conversion vers UTF-8 (essaie UTF-8, Windows-1252, ISO-8859-1). PDF : `smalot/pdfparser`, texte seulement. DOCX : lit `word/document.xml` dans le zip et retire les balises. |
| Découpage | `chunk_text` (`src/documents.php:6`) | Morceaux de **1 000 caractères** avec **150 de recouvrement**. Si le morceau est plein, on coupe au dernier saut de ligne ou à la dernière phrase (`. `) s'il est après la moitié du morceau. |
| Embeddings | `embed()` (`src/embed.php:4`) | Appel HTTP (cURL, délai de 30 s) à `EMBED_API_URL`, modèle `EMBED_MODEL` (Cohere `embed-multilingual-v3.0`), `input_type = search_document`, par lots de 96 textes. Un vecteur de **1 024** nombres par morceau. |
| Stockage | `ingest_document` (`src/documents.php:28`) | Les embeddings sont calculés **avant** la transaction. Puis, en transaction : une ligne `documents`, une ligne `chunks` par morceau avec `VEC_FromText(?)` dans une colonne `VECTOR(1024)` (`sql/schema.sql`). |

### 2. Question

| Étape | Code | Détail |
|---|---|---|
| Embedding de la question | `embed([$question], 'search_query')` (`chat_provisoire.php:104`, `search.php:23`) | Même modèle, `input_type = search_query`. Cohere distingue le document de la requête. |
| Recherche | `search()` (`src/search.php:4`) | `VEC_DISTANCE_COSINE(c.embedding, VEC_FromText(:vec))`, `WHERE c.user_id = :uid`, `ORDER BY distance ASC LIMIT :k`. Le filtre par propriétaire est **dans la requête** : un utilisateur ne retrouve jamais un passage d'un autre. |
| Distance cosinus | | 0 : même direction (très proche). 1 : sans rapport. 2 : opposé. Plus c'est petit, plus c'est proche. |
| Seuil (A) | `chatview_threshold()` (`documents_view.php:178`) | `RAG_MAX_DISTANCE`, **0,50 par défaut**. Si le meilleur passage est au-delà : « introuvable ». La règle est la même dans `chat_provisoire_result` (`chat_provisoire.php:72-93`) et dans le contrat de C (C-01). |
| K | `chatview_top_k()` (`documents_view.php:186`) | `RAG_TOP_K`, 5 par défaut, entre 1 et 20. Le repli demande **500** passages à B (`CHAT_FIELD_SIZE`, `chat_provisoire.php:21`) : les K premiers forment le `top`, les 500 colorent la galaxie. |
| Génération (C) | `chat_answer()` | Doit appeler le modèle de langage avec les passages, citer `[n]`, compter coûts et crédits. **Non livrée** : A affiche seulement les passages. |

### 3. Affichage (A)

Les passages trouvés s'affichent avec titre, numéro de passage, distance et extrait de 300 caractères au plus (`chatview_focused_excerpt`, centré sur les mots de la question). Les citations `[n]` de la réponse deviennent des boutons qui ouvrent le passage. Sans réponse du modèle : titre « Passages trouvés (réponse IA bientôt disponible) », jamais une fausse réponse.

## Le parcours côté serveur

### `public/chat_stream.php` (SSE)

| Ligne | Étape |
|---|---|
| `:26` | `require_login_json()` : 401 en JSON, pas de redirection. |
| `:29-32` | Hors POST : 405. |
| `:33-35` | `csrf_valid` sur l'en-tête `X-CSRF-Token` : 419. |
| `:37-40` | Question de 1 à 1 000 caractères (`chat_validate_question`), lue en formulaire ou en JSON limité à 16 Ko (`chat_question_from_request`, `chat_flow.php:41`) : 422. |
| `:42-45` | `list_documents($userId)` vide : `aucun_document`, 422. |
| `:47-51` | `chat_throttle` : 20 questions par 5 minutes, 429 (voir la fiche « limitation et abus »). |
| `:54` | `sse_open()` : **à partir d'ici, tout part en événements**. Les refus avant sont des JSON. |
| `:55` | `chat_stream_run()`. |

### `sse_open` (`src/web/sse.php:59`)

- `session_write_close()` (`:67-69`) : libère le verrou de la session. Sans cela, PHP garde le fichier de session verrouillé pendant toute la réponse et l'utilisateur ne peut plus ouvrir une autre page. Conséquence : après ce point, on n'écrit plus dans `$_SESSION` (pas de message flash).
- `ignore_user_abort(false)` : si le navigateur ferme la connexion, le script s'arrête au prochain envoi.
- `set_time_limit(120)`, compression et tampons désactivés (`:74-82`), en-têtes `text/event-stream`, `Cache-Control: no-cache, no-transform`, `X-Accel-Buffering: no` (`:84-90`).
- Un commentaire `: ouverture` part tout de suite (`:103`) : le navigateur reçoit les en-têtes sans attendre la recherche.
- Un gestionnaire d'exception remplace la page 500 par un événement `error` (`:97-100`).

### Les événements (`chat_stream_run`, `chat_flow.php:172`)

Format : `event: <nom>\ndata: <json sur une ligne>\n\n` (`sse_format`, `sse.php:37`).

| Événement | Quand | Contenu |
|---|---|---|
| `retrieval` | dès la recherche faite (`on_retrieval`, `:179`), ou reconstruit à la fin si C ne l'a pas appelé (`:215`) | `k`, `threshold`, `best_distance`, `top[]` (avec `type` pdf, docx, txt), `field[]` |
| `token` | chaque morceau de texte (`on_token`, `:183`) | `{t: "..."}` |
| `incident` | bascule de fournisseur (C) | `from`, `to`, `reason` |
| `done` | réponse terminée (`:224`) | résultat final, sources typées, `ai_available` |
| `notfound` | meilleur passage au-delà du seuil (`:219-222`) | `best_distance`, `threshold`, `top[]` |
| `error` | exception (`:203`, `:209`) | `code` court et `message` humain |

Règles : un événement final (`done`, `notfound`, `error`) termine toujours le flux. `on_token` lève `delai_depasse` après 90 s (`sse_expired`, `sse.php:150`). Un `ping` (commentaire) part toutes les 15 s aux points de passage (`sse_ping_if_due`, `sse.php:130`) : PHP n'a qu'un fil, il ne peut rien écrire pendant un appel bloquant. Le message d'erreur vient de `human_error(code)` : jamais le message d'exception.

### Le repli `chat_provisoire.php`

`function_exists('chat_answer')` décide (`chat_flow.php:174-175`). Sans elle, `chat_provisoire_answer` (`chat_provisoire.php:101`) :

1. `embed([$question], 'search_query')`, une seule fois ;
2. `search($userId, $vecteur, 500)` ;
3. calcule `top` (K premiers) et `field` (500), extraits centrés sur la question ;
4. appelle `on_retrieval` ;
5. renvoie `status = answered` si `best_distance <= threshold`, sinon `not_found` ; **`answer` vaut `''` et `ai_available` vaut `false`**. Aucun appel au modèle, aucun crédit, aucun journal.

Le front voit `ai_available: false` et affiche « Passages trouvés ». Quand Isa livre `chat_answer()`, `chat_stream.php` n'est pas modifié : la fonction a la même signature (CONTRACTS C-01).

### `public/chat.php` (POST classique, repli sans JS)

Même validation et même limite (`chat.php:43-52`). Sans `chat_answer`, `search_question` de B (`chat.php:60`) et mise en forme par `chatview_from_search`. Pas de redirection : la réponse est la page elle-même. Les erreurs deviennent des messages humains (`:63-68`) avec 402 pour « plus de crédits » et 503 sinon.

## Le parcours côté navigateur

### `front/src/bridge/sse.js`

- `streamChat` (`:172`) fait `fetch` en **POST** avec l'en-tête `X-CSRF-Token` (`:205-212`). Pas `EventSource` : il ne fait que des GET sans en-tête, et une question coûte un appel payant, elle ne doit pas partir d'un simple lien.
- Réponse JSON ou HTML au lieu d'un flux (401, 419, 422, 429) : `errorFromBody` donne un code et un message humain (`:217-225`).
- `SseParser` (`:46`) est un parseur incrémental de la spécification WHATWG : il accepte des morceaux coupés n'importe où (au milieu d'une ligne, entre `\r` et `\n`), ignore les commentaires `: ping`, n'émet pas un événement sans ligne `data`. Un événement incomplet à la fin du flux est abandonné.
- `toBusEvent` (`:132`) transforme `retrieval`, `token`, `incident`, `done`, `notfound`, `error` en événements `tekkos:*`. JSON invalide : événement ignoré.
- Annulation : un `AbortController` (`:177`). Une nouvelle question, une navigation (`on('navigate')`, `:282`) ou le bouton « Arrêter » l'annulent. Un flux annulé n'émet plus rien.
- Délai d'inactivité de 35 s sans octet (`IDLE_TIMEOUT_MS`, `:22`) : le serveur envoie un ping toutes les 15 s. Après l'événement final, 2 s pour laisser le serveur fermer (`DRAIN_TIMEOUT_MS`).
- Flux fermé sans événement final : erreur `flux_interrompu` (`:273`).

### `front/src/ui/chat.js`

- Sans JS : le formulaire fait un POST sur `/chat.php`. Avec JS : `onSubmit` (`:524`) lance `start()`.
- **`textContent` et nœuds construits**, jamais `innerHTML` : `el()` de `ui/dom.js`, `buildSources` (`:84`), `appendSegments` de `citations.js`. Un passage de document ou une réponse qui contiendrait `<script>` s'affiche comme du texte.
- `onRetrieval` (`:279`) : si `best > threshold`, ne montre aucune source (un `notfound` va suivre, `:286`).
- `onNotFound` (`:406`) : message avec les vraies valeurs (« distance 0,62, seuil 0,50 »), boutons « Reformuler » et « Voir le passage le plus proche ».
- Accessibilité : la zone visible passe en `aria-live="off"`, et une zone cachée `[data-chat-live]` annonce **par phrase terminée** (`takeSentences`, `:64`), pas à chaque morceau, sinon un lecteur d'écran lirait des fragments.
- Réponse reçue d'un bloc (sans streaming) : affichage progressif en 1,5 s au plus (`revealDuration`, `:74`), immédiat en mouvement réduit. Le premier mot apparaît tout de suite.
- Erreurs : message humain dans `role="alert"`, lien « Plus de crédits » pour `quota_epuise` et `credits_insuffisants` (`:463`).

## Les choix

| Choix | Alternative écartée | Pourquoi |
|---|---|---|
| SSE | WebSocket, ou une réponse d'un bloc | Un seul sens (serveur vers client), fonctionne sur Apache et PHP sans service en plus. |
| `fetch` POST | `EventSource` | CSRF et pas d'appel payant par un lien. |
| `session_write_close` à l'ouverture | Garder la session | Évite que le flux bloque les autres pages de l'utilisateur. |
| Seuil en distance cosinus (0,50) | Toujours répondre | Cahier : l'outil doit savoir dire qu'il ne trouve pas. Le seuil se règle avec Cohere. |
| Filtre `user_id` dans la requête SQL | Filtrer en PHP | Isolation garantie par la base, pas par une boucle. |
| Repli de A | Attendre C | La page fonctionne et affiche les passages, sans inventer de réponse. |

## La sécurité

- Authentification : 401 JSON sur le flux, pas de redirection HTML dans un `fetch`.
- CSRF : en-tête obligatoire ; 419 avant tout calcul payant.
- Droits : `search()` filtre par `user_id` ; `aucun_document` si la liste est vide.
- Validation : 1 000 caractères, corps JSON limité à 16 Ko et profondeur 4 (`chat_flow.php:51-56`).
- Limites : 20 questions par 5 minutes par utilisateur (constat S6).
- Sortie : nom d'événement limité à `[a-z_]` (`sse.php:39`), JSON sur une ligne, message d'erreur humain, `textContent` côté navigateur.
- Pas de journal dans A : C journalise ses requêtes IA.

## Les limites connues

- **Pas de réponse rédigée aujourd'hui.** `chat_answer()` (C-01) est absente de `src/`. Le flux est testé avec le repli. À confirmer avec Isa avant la soutenance.
- `ping` impossible pendant un appel bloquant (embedding de 30 s au plus, LLM) : la limite de 90 s est vérifiée à la main, `max_execution_time` ne compte pas l'attente réseau sous Linux.
- Seuil 0,50 : valeur de départ, non calibrée sur Cohere. Le faux serveur local donne environ 0,4 pour deux textes qui partagent des mots et 0,65 sinon : l'ordre est juste, les valeurs non.
- Pas d'index vectoriel : `chunks` a seulement `INDEX (user_id)` (`sql/schema.sql`). La recherche calcule la distance sur tous les passages de l'utilisateur. Correct pour une PME, lent à grande échelle.
- La coupure de `chunk_text` est en caractères, pas en phrases : une phrase peut être scindée en deux morceaux (le recouvrement de 150 limite ce défaut).
- Pas de reprise d'un flux interrompu : la question est à reposer (et elle compte dans la limite).
- Une question qui échoue compte dans la limite de 20.

## Questions probables du jury

1. **Expliquez le RAG avec vos mots.** On transforme chaque morceau de document et la question en vecteurs (embeddings). Les textes de sens proche ont des vecteurs proches. On prend les morceaux les plus proches de la question, on les donne au modèle, qui rédige à partir d'eux seulement et cite ses sources.
2. **Comment l'outil sait-il qu'il ne trouve pas ?** Il compare la distance du meilleur passage au seuil `RAG_MAX_DISTANCE`. Au-delà : événement `notfound`, aucun appel au modèle, aucun crédit consommé (règle proposée dans C-01).
3. **Pourquoi la distance cosinus ?** Elle compare la direction des vecteurs, pas leur longueur ; c'est la mesure adaptée aux embeddings Cohere. MariaDB 11.8 la calcule avec `VEC_DISTANCE_COSINE`.
4. **Pourquoi 1 000 caractères et 150 de recouvrement ?** Assez grand pour porter une idée complète, assez petit pour qu'un passage reste précis. Le recouvrement évite de couper une information entre deux morceaux. (Choix de B, à valider avec Anna.)
5. **Pourquoi `session_write_close` ?** PHP verrouille le fichier de session pendant la requête. Un flux de 30 secondes bloquerait toutes les autres pages du même utilisateur.
6. **Pourquoi pas `EventSource` ?** Pas de POST, pas d'en-tête CSRF : une question payante pourrait partir d'une image ou d'un lien.
7. **Comment l'interface évite-t-elle une XSS dans une réponse ?** `textContent` et nœuds construits ; les marqueurs `[n]` deviennent des boutons par un parseur, pas par `innerHTML`. Côté PHP (sans JS) : `e()` puis remplacement des `[n]`.
8. **Que voit l'utilisateur si le fournisseur d'IA est en panne ?** Un événement `error` avec un message humain (`fournisseur_indisponible`), ou, si C bascule sur le fournisseur de secours, un événement `incident` puis la réponse.

## À savoir refaire au tableau

```
DÉPÔT   fichier ► texte ► morceaux (1000/150) ► Cohere (1024 nombres) ► chunks.embedding
QUESTION question ► Cohere (search_query) ► vecteur q
        SELECT ... ORDER BY VEC_DISTANCE_COSINE(embedding, q) WHERE user_id = moi LIMIT k
        meilleure distance d  ──► d ≤ 0,50 ?  oui ► LLM (C) rédige avec les passages ► done
                                              non ► notfound (rien envoyé au LLM)
SSE     navigateur POST+CSRF ──► : ouverture ─ retrieval ─ token ─ token ... ─ done | notfound | error
```
