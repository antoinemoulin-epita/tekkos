# Architecture réelle de la partie A

Version du 17/12/2026, produite par le cadrage (prompt 01). Elle complète `docs/THE_PLAN.md` §4 et le remplace là où les deux se contredisent (section 7 ci-dessous). Les signatures échangées avec B et C restent dans `docs/CONTRACTS.md`.

Légende de l'état dans les tableaux : **fait** (le fichier existe dans le dépôt le 17/12/2026), **prévu** (le fichier n'existe pas encore, avec le prompt qui le crée).

Sources : code de A présent dans le dépôt (`front/`, `src/web/`, `infra/`, `vite.config.js`, `package.json`), code de B fusionné depuis `anna-documents`, `docs/architecture/ECARTS-CODE.md` et `docs/architecture/API-VERIFIEES.md`.

---

## 1. Vue d'ensemble

Trois couches dans le navigateur, un serveur PHP sans framework derrière.

```
NAVIGATEUR
  Couche 1  Monde 3D (Three.js)    <canvas id="world">, HORS de #app, persiste entre les pages
                                   réagit aux événements tekkos:* ; ne parle jamais au serveur
  Couche 3  Chorégraphie (GSAP)    séquences m01..m10 : timelines en pause, étiquetées
  Bus       CustomEvent tekkos:*   (CONTRACTS §6)
  Couche 2  Interface HTML         PHP + htmx + Basecoat + Tailwind, dans #page ; marche seule
  Pont      bridge/                events, csrf, pages (fait) ; sse, data (prévu)
                  │ HTTPS : pages, formulaires, JSON, SSE
SERVEUR (Apache 2 + PHP 8.4, DocumentRoot = public/)
  public/*.php (contrôleurs minces) ──> src/web/* (session, CSRF, vues, comptes, en-têtes)
        ├──> fonctions de B ──> MariaDB 11.8 (VECTOR 1024) ; embeddings par HTTP
        └──> fonctions de C ──> fournisseurs de LLM
```

Principes qui commandent le reste :
1. **L'HTML marche seul.** Sans WebGL, sans le JS de mise en scène, avec mouvement réduit.
2. **Le canvas ne meurt jamais** pendant une navigation, y compris au retour arrière (voir diagramme 1).
3. **Un contrôleur de page appelle UNE fonction de B ou de C.** Aucune logique de B ou de C recopiée. Ce qui manque est remplacé par un repli annoncé à l'utilisateur.
4. **Tout ce qui est montré est vrai** : nombres de passages, distances, K, seuil viennent du serveur.
5. **CSP stricte dès le build local** : `script-src 'self'`, pas de `unsafe-eval`, pas de `wasm-unsafe-eval`.

---

## 2. Environnement local

| Élément | Choix |
|---|---|
| Lancement | `docker compose -f infra/dev/compose.yaml up -d` (prévu, prompt 02) : site sur http://localhost:8080, MariaDB 11.8, Mailpit sur http://localhost:8025 |
| `.env` | **aucun fichier sur l'hôte.** Le conteneur `web` écrit son `.env` interne (`infra/dev/entrypoint.sh`, fait) à partir des variables de `compose.yaml`, parce que `env()` de B ne lit que ce fichier. Valeurs entre guillemets : un mot de passe avec `!(;` passe |
| Embeddings | service `fake-embed` (prévu) : faux serveur au format Cohere, vecteurs de 1 024 nombres déterministes par hachage des mots du texte. Sert en local et dans les tests e2e (le quota d'essai Cohere est de 1 000 appels par mois). La vraie clé reste utilisable en passant `EMBED_API_URL` et `EMBED_API_KEY` par l'environnement du shell |
| Vite | `npm run dev` sur :5173 (`strictPort`), `server.origin` fixé, CORS limité à :8080 ; `VITE_DEV_SERVER` dans l'environnement du conteneur |
| Production | `https://antoine.moulin.13h37.io`, vhost dans `infra/apache/tekkos.conf` (fait). Rien n'est exécuté sur le serveur par Claude : une procédure écrite, un humain l'applique |

---

## 3. Arborescence finale et rôle de chaque module

### 3.1 Racine, serveur

| Chemin | Rôle | État |
|---|---|---|
| `public/*.php` | une page = un fichier. Ordre fixe : `require bootstrap`, garde d'accès, POST (CSRF, validation, appel, audit, redirection 303), sinon `render()` | prévu (03a et suivants) |
| `public/api.php` | API REST Bearer | B, fait |
| `public/admin/` | `index`, `users`, `documents`, `costs`, `logs`, `status` | prévu (03d) |
| `public/fx-lab.php` | banc d'essai des séquences, 404 si `APP_ENV` n'est pas `local` | prévu (04) |
| `public/build/` | sortie de Vite, non versionnée | généré |
| `templates/` | `layout.php`, `partials/`, `pages/`, `emails/` | prévu (03a) |
| `src/web/bootstrap.php` | `declare(strict_types=1)`, fuseau `Europe/Paris`, gestionnaire d'exceptions, session, en-têtes, `require_once` des fonctions de B et de C **si elles existent** | prévu (03a) |
| `src/web/config.php` | `config_string()`, `config_bool()`, `config_int()`, `app_env()`, `app_debug()` (faux hors local), `vite_dev_server()`. Traite `""` comme absent (`env()` de B renvoie `""` pour `false`) | fait |
| `src/web/session.php` | `session_boot()` : nom `tekkos`, cookie `Secure` hors local, `HttpOnly`, `SameSite=Lax`, inactivité 2 h ; `session_reset_all()` | fait |
| `src/web/csrf.php` | `csrf_token()`, `csrf_field()`, `csrf_valid()`, `csrf_check()` (champ `_csrf` ou en-tête `X-CSRF-Token`, `hash_equals`, 419) | fait |
| `src/web/headers.php` | `build_csp()`, `send_security_headers()` : CSP stricte en production, assouplie seulement pour l'origine de Vite en local | fait |
| `src/web/errors.php` | `human_error($code)` (table CONTRACTS §7), `render_error_page()`, `abort()`, gestionnaires d'exceptions et d'arrêt. Aucun message technique à l'écran | fait |
| `src/web/view.php` | `e()`, `json_script()`, `render()`, `partial()`, `flash()`, `redirect()` (303, chemin local seulement) | fait |
| `src/web/vite.php` | `vite_tags($entrée)` : en dev, `@vite/client` et l'entrée ; en build, lit `public/build/.vite/manifest.json` (CSS, imports, script) | fait |
| `src/web/format.php` | formats français : `format_distance()` (`0,43`), `format_number()`, `format_bytes()`, `format_date()`, `format_wait()` | fait |
| `src/web/validation.php` | `post_string()`, `normalize_email()`, `password_problem()` (12 caractères au moins), `validate_text()`, `parse_id()` | fait |
| `src/web/users.php` | accès à `users` : `find_user_by_email()`, `find_user_by_id()`, `update_password_hash()`, `touch_last_login()`, `public_user()`. Détecte les colonnes de R-B-08 à l'exécution (`users_has_column()`) | fait |
| `src/web/auth.php` | `require_login()`, `require_admin()`, connexion, déconnexion | fait (partie) |
| `src/web/throttle.php` | attente croissante après 5 échecs ; colonnes de `users` si elles existent, sinon session | fait |
| `src/web/audit.php` | `audit()` : appelle `log_action()` de C seulement si elle existe, sans jamais lever d'exception | fait |
| `src/web/mail.php` | `send_mail()` avec PHPMailer (dépendance ajoutée au prompt 03c) | prévu (03c) |
| `src/web/sse.php` | en-têtes SSE, tampons vidés, `session_write_close()`, `: ping` toutes les 15 s, 90 s au plus | prévu (05b) |
| `src/web/upload_provisoire.php` | dépôt web **provisoire** tant que `handle_upload()` (R-B-02) n'existe pas : 10 Mo, `detect_mime()`, liste blanche, nom aléatoire, extension tirée du MIME, stockage hors `public/`. Marqué « à remplacer par handle_upload() » | prévu (03b) |
| `bin/create-user.php` | création de comptes en ligne de commande, admin compris | prévu (03a) |
| `infra/apache/`, `infra/php/`, `infra/dev/` | vhost, réglages PHP, Docker local | fait (partie) |
| `infra/checks/smoke.sh`, `infra/deploy.sh`, `infra/MIGRATION-SERVEUR.md` | contrôles et déploiement | prévu (02) |
| `tests/web/run.php` | lanceur de tests PHP sans dépendance | prévu (03a) |
| `tests/front/` | Vitest : `csrf`, `events`, `pages` | fait (partie) |
| `tests/e2e/` | Playwright | prévu |

### 3.2 Front (`front/src/`)

| Module | Rôle | État |
|---|---|---|
| `main.js` | entrée : styles, htmx, jeton CSRF, cycle de vie, navigation mobile ; plus tard qualité et chargement différé du monde | fait (partie) |
| `styles/tokens.css`, `styles/app.css` | palette du plan, polices `@fontsource`, Tailwind 4, thème Basecoat recalé (`html.dark`) | fait |
| `bridge/events.js` | bus : `emit`, `on`, `once` avec délai | fait |
| `bridge/csrf.js` | lecture du jeton dans `#page[data-csrf]` | fait |
| `bridge/pages.js` | `registerPage()`, montage idempotent, démontage, focus, `tekkos:navigate` | fait |
| `bridge/sse.js` | parseur SSE sur `fetch` POST, annulation, événements `tekkos:*` | prévu (05b) |
| `bridge/data.js` | `GET /galaxy_data.php`, émet `tekkos:galaxy` | prévu (04) |
| `ui/nav.js` | menu mobile | fait |
| `ui/` autres | `chat.js`, `citations.js`, `upload.js`, `dial.js`, `toasts.js`, `forms.js`, `dialogs.js` (écouteurs délégués, pas de `onclick`), `sound-toggle.js`, `quality-toggle.js` | prévu |
| `boot/` | `quality.js`, `flags.js`, `debug.js` | prévu (04) |
| `world/` | `World.js`, `loop.js`, `quality.js`, `assets.js`, `camera-rig.js`, `postfx.js`, `rng.js`, `layout.js` | prévu (04) |
| `objects/` | voir section 4 | prévu (04, 05) |
| `shaders/` | `*.vert.glsl`, `*.frag.glsl`, `chunks/` | prévu |
| `sequences/` | `gsap.js` (enregistrement des plugins), `eases.js`, `index.js`, `m01` à `m10` | prévu (05, 06, 07) |
| `audio/sound.js` | Howler, sprite, sourdine | prévu (06) |
| `lab/` | `fx-lab.js`, `presets.js`, `fixtures/*.json` | prévu (04) |
| `front/public/` | modèles GLB (quantifiés, textures WebP), HDRI, audio, images, **police `.woff` pour troika** | prévu |

Chargement : `main.js` ne contient que l'interface (budget 120 Ko gzip). Le monde est importé dynamiquement après le premier affichage, sauf niveau « repli ». PDF.js est importé à l'ouverture d'une source.

---

## 4. API publiques prévues (objets 3D et séquences)

Ces signatures servent de contrat interne entre `three-engineer` et `motion-director`. Elles sont modifiables, mais un changement se note ici.

Règles communes : un objet ne parle jamais au serveur ; il possède `dispose()` ; il ne lit pas le DOM ; il ne démarre pas d'animation GSAP lui-même (les séquences le pilotent par ses méthodes ou par un uniform exposé). Les durées sont en secondes. Toute valeur affichée vient d'une donnée reçue.

| Objet | API | Notes |
|---|---|---|
| `World` | `new World(canvas, { quality })`, `await world.init()`, `world.add(obj)`, `world.setQuality(level)`, `world.cameraRig`, `world.on('ready')`, `world.pause()`, `world.resume()`, `world.dispose()` | une seule boucle sur `gsap.ticker`, pause si l'onglet est caché, perte et restauration de contexte gérées |
| `CameraRig` | `goTo(station, { duration })`, `focusOn(vector3, { duration })`, `release()`, `stations` | stations par page ; fondu court en mouvement réduit |
| `Prism` | `setGlow(0..1)`, `pulse()`, `shatter(progress 0..1)` (palier 4), `object3d` | verre en transmission, un seul objet ; désactivé en basse |
| `Galaxy` | `setData({ documents, stars })`, `setField(map chunk_id vers distance \| null)`, `light(chunkIds[], { stagger })`, `clearLight()`, `getStarPosition(chunkId)`, `pick(x, y)`, `count` | un seul `Points` ; couleur par type et distance ; `count` est le nombre réel de passages ; au-delà de 20 000, échantillonnage annoncé |
| `Probe` | `spawnFrom(textRect)`, `moveTo(vector3, { duration })`, `setState('waiting'\|'active'\|'cold')`, `dispose()` | M5 ; bleu froid pour « introuvable » |
| `Shockwave` | `emit(origin, { radius, duration })` ; la galaxie lit `uWaveRadius` | la coloration se fait dans le shader de `Galaxy` |
| `Threads` | `connect(from, [to...])`, `converge(target)`, `pulse(n)` | fils de lumière vers la capsule |
| `Capsule` | `appear(position)`, `moveTo(vector3)`, `absorbInto(prism)` | le prompt |
| `PaperSheet` | `show(rect, { type })`, `setUploadProgress(0..1)`, `setProcessing(bool)`, `dissolveTo(positions[])`, `crumple()` | M4 ; N particules = `chunk_count` réel (800 au plus en basse, annoncé) |
| `PdfPage` | `await open(source, fromStarPosition)`, `close()` | PDF.js 6 en import dynamique, `useWasm: false`, worker par `?url` ; texte non fiable en `textContent` côté HTML |
| `ThresholdRing` | `setThreshold(value)`, `show()`, `hide()` | M7 |
| `Labels` | `show(items[{ chunkId, text }])`, `clear()` | troika, `useWorker: false`, police `.woff` auto-hébergée, repli HTML pour les caractères absents |
| `LogoStars` | `morphTo(logoPoints)`, `restore()` | M10, `MeshSurfaceSampler`, 8 000 points au plus |

| Séquence | Module | `meta` | `build(ctx)` | Étiquettes (temps forts) |
|---|---|---|---|---|
| M1 ouverture | `m01-ouverture.js` | `{ id: 'm01', trigger: 'first-visit', maxDuration: 4.5 }` | timeline en pause, progression liée au `LoadingManager` | `thread`, `hit`, `logo`, `ui` |
| M2 récit | `m02-recit.js` | `{ id: 'm02', trigger: 'scroll' }` | cinq chapitres ScrollTrigger, variantes `gsap.matchMedia` | `ch1` à `ch5` |
| M3 plongée | `m03-plongee.js` | `{ id: 'm03', trigger: 'login' }` | vol de caméra, étoiles réelles | `scatter`, `dive`, `reveal`, `cards` |
| M4 dépôt | `m04-depot.js` | `{ id: 'm04', trigger: 'upload' }` | pilotée par `upload-start`, `upload-progress`, `ingested`, `upload-error` | `drop`, `send`, `process`, `dissolve`, `count` |
| M5 question | `m05-question.js` | `{ id: 'm05', trigger: 'ask' }` | pilotée par `ask`, `retrieval`, `token`, `answer-done` ; ne retient jamais la réponse plus de 800 ms | `condense`, `launch`, `wave`, `topk`, `threads`, `answer`, `done` |
| M6 source | `m06-source.js` | `{ id: 'm06', trigger: 'source-open' }` | caméra vers l'étoile, page dépliée | `fly`, `unfold`, `highlight` |
| M7 introuvable | `m07-introuvable.js` | `{ id: 'm07', trigger: 'notfound' }` | | `wave`, `echoes`, `cold`, `message` |
| M8 voix | `m08-voix.js` | `{ id: 'm08', trigger: 'speak' }` | `speechSynthesis`, `boundary` | `word` |
| M9 panne | `m09-panne.js` | `{ id: 'm09', trigger: 'incident' }` | prisme fracturé, 3 clignements par seconde au plus | `shatter`, `jam`, `reassemble`, `badge` |
| M10 carte et finale | `m10-carte-finale.js` | `{ id: 'm10', trigger: 'finale' }` | | `migrate`, `hold`, `return` |

`ctx` (contexte donné à `build`) : `{ world, objects, ui, quality, reducedMotion, data, signal }`. `signal` est un `AbortSignal` : une nouvelle action l'annule et la timeline est tuée. Chaque séquence a un préréglage fx-lab.

API de debug locale : `window.__tekkos = { quality, setQuality, play(id, opts), seek(id, label), stats(), info() }`.

---

## 5. Flux, page par page

Notation : GET et POST vers la page ; **B**, **C** : fonction appelée ; « repli » : ce que A fait tant que la fonction manque. Toute action qui modifie exige le jeton CSRF. Toute ressource d'un autre utilisateur donne 404.

| Page | Accès | Flux | Repli en attendant |
|---|---|---|---|
| `index.php` | public | affiche l'accueil (M2) ou redirige vers `dashboard.php` si connecté | |
| `register.php` | public | POST : valide (e-mail normalisé, mot de passe de 12 caractères au moins), crée le compte, stocke le haché sha256 du jeton, envoie l'e-mail, message neutre si l'adresse existe | `verify_expires` absent : expiration calculée sur `created_at` (24 h) |
| `verify.php` | lien d'e-mail | GET : hache le jeton, active le compte, usage unique | idem |
| `login.php` | public | POST : message unique « E-mail ou mot de passe incorrect », `session_regenerate_id(true)`, `password_needs_rehash` ; attente croissante après 5 échecs ; compte non validé : renvoi du lien | compteur en session tant que les colonnes R-B-08 manquent |
| `logout.php` | connecté | POST seulement, CSRF, détruit la session | |
| `forgot.php`, `reset.php` | public | message neutre ; jeton haché, 1 h, usage unique ; toutes les sessions invalidées | session courante régénérée seulement tant que `password_changed_at` manque |
| `dashboard.php` | connecté | compteurs : **B** `list_documents()`, **C** `get_credit_status()` | crédits : « bientôt disponible » |
| `documents.php` | connecté | GET liste ; POST édition (titre ≤ 255, description ≤ 2 000) et suppression avec confirmation : **B** `list_documents()`, `update_document()`, `delete_document()` ; `false` de `update_document()` : on cherche l'id dans la liste (sinon 404) | colonne « passages » masquée sans `list_chunk_refs()` |
| `upload.php` | connecté | POST multipart (XHR ou formulaire classique) : valide les longueurs avant tout appel, reçoit le fichier, **B** `ingest_document()`, supprime le fichier stocké en cas d'échec, `set_time_limit` ; 201 JSON ou 422 `{error, message}` | `src/web/upload_provisoire.php` au lieu de `handle_upload()` ; sans `chunk_count` ni `chunks` |
| `chat.php` | connecté | POST classique (repli sans JS) ; page avec formulaire, réponse, sources, cadran, crédits | **B** `search_question()` : « Passages trouvés (réponse IA bientôt disponible) » |
| `chat_stream.php` | connecté | POST + CSRF, `text/event-stream` : `session_write_close()`, **C** `chat_answer()` avec hooks, événements `retrieval`, `token`, `incident`, `done`, `notfound`, `error` | un seul événement `retrieval` construit à partir de **B** `search_question()` |
| `source.php` | connecté | GET `?chunk=ID` : **B** `get_chunk()`, 404 si pas à lui | extrait reçu dans la réponse du chat |
| `file.php` | connecté | GET `?doc=ID` : **B** `get_document_file()`, `Content-Type` tiré de la base, `nosniff`, `Cache-Control: private` ; jamais d'URL vers `storage/` | pas de lien « Ouvrir le document » |
| `galaxy_data.php` | connecté | JSON `{version, layout, documents, stars}` : **B** `list_documents()`, `list_chunk_refs()` | documents sans étoiles, constellations vides annoncées |
| `galaxy.php` | connecté | page carte (M10) | |
| `credits.php`, `purchases.php` | connecté | **C** `get_credit_status()`, `list_offers()`, `purchase_offer()`, `list_purchases()` ; adresse de facturation si C l'exige | « bientôt disponible » |
| `invoice.php` | connecté | GET `?purchase=ID&format=pdf\|xml` : **C** `get_invoice_file()` ; 404 sinon | |
| `profile.php` | connecté | identité, mot de passe (ancien exigé), e-mail (nouvelle adresse validée avant bascule) | changement d'e-mail désactivé sans `pending_email` |
| `tokens.php` | connecté | **B** `create_api_token()` (affiché une fois, bouton copier), `list_api_tokens()`, `revoke_api_token()` | création seulement |
| `admin/index.php` | admin (403 sinon) | **C** `admin_stats()` | « bientôt disponible » |
| `admin/users.php` | admin | recherche, désactiver, réactiver, supprimer (confirmation, **B** `delete_user_files()`) ; `audit()` | désactivation seulement |
| `admin/documents.php` | admin | **B** `admin_list_documents()`, `admin_delete_document()` | lecture seule annoncée |
| `admin/costs.php`, `admin/logs.php` | admin | **C** `admin_costs()`, `admin_logs()` | pages vides annoncées |
| `admin/status.php` | admin | **C** `ai_status()`, `chaos_set()` (palier 4) | absent |
| `fx-lab.php` | local seulement | 404 sinon ; charge le monde avec des fixtures | |
| erreurs 403, 404, 419, 429, 500 | toutes | pages humaines avec une action (retour, connexion, recharger) ; htmx configuré pour les afficher | |

---

## 6. Diagrammes

### 6.1 Cycle de vie d'une page htmx avec le canvas persistant

Le point à retenir : htmx remplace seulement `#page`, et, à l'historique, seulement l'intérieur de `#app`. Le canvas est frère de `#app`, donc il n'est jamais touché.

```mermaid
sequenceDiagram
    autonumber
    participant U as Utilisateur
    participant H as htmx (hx-boost)
    participant S as Serveur PHP
    participant P as bridge/pages.js
    participant W as Monde 3D (canvas)

    Note over W: body contient canvas#world et div#app[hx-history-elt] avec #page dedans
    U->>H: clic sur un lien ou envoi d'un formulaire
    H->>S: requête (en-tête X-CSRF-Token)
    S-->>H: page complète (200) ou page d'erreur humaine (403, 404, 419, 429, 500)
    Note over H: responseHandling échange aussi les pages d'erreur
    H->>H: extrait #page de la réponse, remplace #page (outerHTML)
    H->>P: htmx:afterSettle
    P->>P: #page déjà monté ? si oui, ne rien faire
    P->>P: démonte l'ancien contrôleur (gsap.context revert)
    P->>P: monte le contrôleur de data-page
    P->>P: ScrollTrigger.refresh, focus sur le h1
    P->>W: tekkos:navigate {page, from}
    W->>W: camera-rig vole vers la station de la page
    U->>H: bouton Précédent
    H->>H: restaure le contenu de #app depuis le cache ou le serveur
    Note over H: sur les pages hx-history="false", le cache n'est pas utilisé
    H->>P: htmx:afterSettle puis htmx:historyRestore
    P->>P: le second appel est ignoré (montage idempotent)
    P->>P: basecoat.initAll avec force
    Note over W: le canvas n'a jamais été remplacé
```

### 6.2 Parcours d'une question : interface, SSE, monde

```mermaid
sequenceDiagram
    autonumber
    participant UI as ui/chat.js
    participant SSE as bridge/sse.js
    participant PHP as chat_stream.php
    participant C as chat_answer (C)
    participant B as search (B)
    participant M5 as sequences/m05
    participant W as Monde (Galaxy, Probe, Prism)

    UI->>SSE: ask(question) par fetch POST + CSRF
    UI->>M5: tekkos:ask {question}
    M5->>W: les lettres se condensent en sonde, la sonde pulse en attente
    SSE->>PHP: POST /chat_stream.php
    PHP->>PHP: session_write_close, en-têtes SSE
    PHP->>C: chat_answer(userId, question, hooks)
    C->>B: embed puis search (top K)
    B-->>C: passages et distances
    C-->>PHP: on_retrieval {k, threshold, best_distance, top, field}
    PHP-->>SSE: event retrieval (top[].type ajouté par A)
    SSE->>UI: tekkos:retrieval, sources HTML et cadran SVG
    SSE->>M5: tekkos:retrieval
    M5->>W: onde de choc, étoiles colorées par distance, K étoiles allumées
    alt best_distance au-dessus du seuil
        C-->>PHP: status not_found, aucun appel au LLM, aucun crédit consommé
        PHP-->>SSE: event notfound
        SSE->>M5: tekkos:notfound (m07)
        M5->>W: échos hors de l'anneau du seuil, sonde bleu froid
    else passages sous le seuil
        loop morceaux de réponse
            C-->>PHP: on_token(texte)
            PHP-->>SSE: event token {t}
            SSE->>UI: tekkos:token, écrit la phrase (textContent)
        end
        opt bascule de fournisseur
            C-->>PHP: on_incident
            PHP-->>SSE: event incident
            SSE->>M5: tekkos:incident (m09)
        end
        C-->>PHP: résultat final, crédits restants
        PHP-->>SSE: event done
        SSE->>UI: tekkos:answer-done, coût et crédits, puces [n]
        SSE->>M5: tekkos:answer-done
    end
    UI->>SSE: nouvelle question : AbortController annule, la timeline est tuée
```

Sans `chat_answer()` (état actuel), `chat_stream.php` émet un seul événement `retrieval` construit avec `search_question()` de B et la page annonce « Passages trouvés (réponse IA bientôt disponible) ».

### 6.3 Parcours d'un dépôt de document

```mermaid
sequenceDiagram
    autonumber
    participant U as Utilisateur
    participant UP as ui/upload.js
    participant M4 as sequences/m04
    participant PHP as upload.php
    participant B as Fonctions de B
    participant DB as MariaDB
    participant W as Monde (PaperSheet, Galaxy)

    U->>UP: choisit ou glisse un fichier (clavier possible)
    UP->>M4: tekkos:upload-start {name, size, type}
    M4->>W: la feuille apparaît, teinte du type
    UP->>PHP: XHR POST multipart avec CSRF
    PHP->>PHP: session ouverte, valide titre et description avant tout appel
    PHP->>B: handle_upload (provisoire : src/web/upload_provisoire.php)
    B-->>PHP: chemin stocké, nom aléatoire, MIME vérifié
    UP->>M4: tekkos:upload-progress {loaded, total}
    M4->>W: la progression réelle remplit la feuille
    PHP->>B: ingest_document(userId, path, filename, mime, title, description)
    B->>B: extraction, découpage, embeddings avant la transaction
    B->>DB: documents puis chunks avec vecteurs
    alt échec
        B-->>PHP: RuntimeException (code court)
        PHP->>PHP: supprime le fichier stocké
        PHP-->>UP: 422 {error, message humain}
        UP->>M4: tekkos:upload-error
        M4->>W: la feuille se froisse et rougit
    else succès
        PHP->>B: list_chunk_refs(userId, docId)
        B-->>PHP: chunk_id et position de chaque passage
        PHP-->>UP: 201 {document, chunk_count, chunks}
        UP->>M4: tekkos:ingested
        M4->>W: la feuille se dissout en chunk_count particules vers la constellation
        UP->>UP: ajoute la ligne à la liste HTML, compteur de passages
    end
```

Sans `list_chunk_refs()` : réponse 201 sans `chunk_count` ni `chunks`, la séquence se réduit à la barre de progression et à la mise à jour de la liste.

---

## 7. Écarts avec THE_PLAN

Chaque ligne : ce que dit le plan, ce qu'on fait, la raison. `THE_PLAN.md` a été corrigé pour les lignes marquées (plan corrigé).

| # | Plan | Décision | Raison |
|---|---|---|---|
| 1 | §4.5 : canvas hors de `#page`, htmx ne le remplace jamais | `<canvas>` hors de `<div id="app" hx-history-elt>` qui contient `#page` ; en-tête, flash et pied dans `#page` (plan corrigé) | sans `hx-history-elt`, htmx restaure `body` et remplace le canvas vivant ; sans l'en-tête dans `#page`, il reste figé après une connexion (API-VERIFIEES 3.1) |
| 2 | §4.5 : écouter `afterSettle` et `historyRestore` | montage idempotent (compare l'élément `#page`) (plan corrigé) | htmx 2.0.11 émet les deux pour une restauration : double montage, donc deux timelines (3.2) |
| 3 | silencieux sur les erreurs HTTP | `responseHandling` échange les 403, 404, 419, 422, 429, 500 (plan corrigé) | par défaut htmx n'affiche pas les 4xx et 5xx : la page humaine de P0-15 resterait invisible |
| 4 | silencieux sur le cache d'historique | `hx-history="false"` sur les pages sensibles, `historyRestoreAsHxRequest: false` (plan corrigé) | le cache est dans `sessionStorage` et garderait documents et réponses |
| 5 | §4.7 : PDF.js `isEvalSupported: false` | `useWasm: false`, worker servi par notre domaine (plan corrigé) | l'option n'existe plus en PDF.js 6 ; WebAssembly demanderait `'wasm-unsafe-eval'` (3.3, 3.5) |
| 6 | prompt 04 : worker de troika par `blob:` | `configureTextBuilder({ useWorker: false })`, police `.woff` auto-hébergée (plan corrigé) | le worker de troika réévalue du code, bloqué par la CSP stricte ; `.woff2` non géré ; polices de secours sur un CDN interdites (3.4) |
| 7 | §4.3 : GLB compressés en meshopt | GLB quantifiés (`KHR_mesh_quantization`) et textures WebP, sans meshopt ni draco (plan corrigé) | le décodeur est en WebAssembly, interdit par la CSP conservée (3.5). À reporter dans `docs/ASSETS.md` et le prompt 04 au moment de les lancer |
| 8 | P1-01 : `BASE_URL` pour les URL d'assets | imports `?url` et `server.origin` (plan corrigé) | en dev, HTML sur :8080 et assets sur :5173 : `BASE_URL` est un chemin, pas une origine (3.6) |
| 9 | prompt 03a : options Rollup | Vite 8 : option `input` de premier niveau, `base` à `/build/` au build, manifest dans `public/build/.vite/manifest.json` | `rollupOptions` est déprécié (`rolldownOptions`) |
| 10 | §8 : une branche par prompt, PR | une seule branche `front` pour le travail de A, `anna-documents` fusionnée dedans (plan corrigé) | décision d'Antoine : moins de frais de Git ; PR et relecture croisée à chaque jalon |
| 11 | `.env` monté depuis l'hôte (hypothèse de ECARTS-CODE 1.1) | aucun `.env` sur l'hôte ; le conteneur écrit le sien à partir de `compose.yaml` | règle absolue : Claude ne lit ni n'écrit `.env` ; `env()` de B ne lit que ce fichier |
| 12 | §11 : « mode `fake` demandé » (R-B-10) | service `fake-embed` dans Docker, côté A, sans attendre B | quota Cohere de 1 000 appels par mois ; les tests e2e doivent tourner sans clé |
| 13 | P0-06 : `handle_upload()` | `src/web/upload_provisoire.php`, marqué « à remplacer » | R-B-02 n'existe pas et le bloc de `api.php` garde l'extension d'origine (S1) |
| 14 | P0-04 : attente croissante par compte | colonnes R-B-08 détectées à l'exécution, repli en session | les colonnes manquent dans le schéma de B |
| 15 | §2.2 : appels `log_action()` | enveloppeur `audit()` : appelle `log_action()` seulement si elle existe, n'échoue jamais | C-03 n'existe pas, et `logs.ip` est `NOT NULL` (casse la CLI) |
| 16 | P0-07 : `chat_answer()` | repli annoncé avec `search_question()` de B | C-01 n'existe pas ; le repli reste honnête (« réponse IA bientôt disponible ») |
| 17 | §10 : PHPUnit ou lanceur | lanceur sans dépendance `tests/web/run.php` (plan corrigé) | pas de nouvelle dépendance Composer sans accord |
| 18 | §4.3 : PHPMailer | ajouté au prompt 03c, signalé comme dépendance partagée | `composer.json` est partagé |
| 19 | §4.3 : versions non précisées | `htmx.org ^2.0.11`, `gsap ^3.15.1`, `three ~0.187.0`, `postprocessing ^6.39`, `pdfjs-dist ^6.5`, `vite ^8.4`, `tailwindcss ^4.3`, `basecoat-css ^1.4` (plan corrigé) | `htmx` 4 et `gsap` 4 bêta existent ; postprocessing 6 exige `three < 0.188` |
| 20 | §4.2 : `src/web/` liste 13 fichiers (dont `validate`, `flash`) | `validation.php` (nom réel), `audit.php`, `throttle.php`, `users.php`, `config.php` en plus ; pas de `flash.php` (les messages flash sont dans `view.php`) | découpage réel du code |
| 21 | prompt 03a : Basecoat avec ses exemples | pas de `onclick` en ligne, écouteurs délégués ; `basecoat.initAll({ force: true })` après restauration | la CSP stricte bloque les attributs en ligne (API-VERIFIEES §4) |
| 22 | §4.8 : `renderer.compile` | `renderer.compileAsync(scene, camera)` (plan corrigé) | conseillé par three (`KHR_parallel_shader_compile`) |

---

## 8. Questions ouvertes

Rien n'est inventé ici : chaque point attend une information ou un test.

1. **Noms de fichiers de C.** `src/ai/` est une proposition. A n'a besoin que des noms de fonctions, mais le `require_once` conditionnel de `bootstrap.php` doit connaître les chemins. À confirmer avec Isa.
2. **Seuil `RAG_MAX_DISTANCE`.** 0,50 est proposé. Il vient des distances de Cohere. Avec le faux serveur d'embeddings, les distances n'ont aucun sens : les tests e2e du chat ne vérifient que la mécanique, pas la pertinence. La valeur réelle se calibre avec le corpus de B sur la vraie clé.
3. **Fuseau horaire.** `db()` ne fixe pas `time_zone` (demande R-B-12). Tant que ce n'est pas fait, A compare les expirations en SQL (`NOW()`).
4. **Factures et suppression de compte.** `purchases` part en cascade avec le compte. Conserver ou interdire la suppression : décision à prendre entre B et C (demande C-09).
5. **Basecoat sous CSP stricte.** Son JS (positionnement des popovers) n'a pas été testé avec `script-src 'self'`. À vérifier au premier build.
6. **Howler et `AudioContext`.** Un avertissement de Chrome est possible si l'`AudioContext` est créé avant une interaction. À tester avec le bouton « Son » (palier 3).
7. **Licence GSAP.** Le champ `license` du paquet dit « Standard no charge license ». Le texte complet n'a pas été relu : à lire avant la soutenance, pour la mention dans `assets/LICENCES.md`.
8. **E-mails en production.** Le plan cite yopmail pour la validation. Il faut un serveur SMTP qui envoie vers l'extérieur (réglages `MAIL_*`). Qui le fournit ? Sinon, la preuve de jalon se fait avec les comptes créés par `bin/create-user.php`.
9. **Machine de soutenance.** GPU et projecteur inconnus. Les budgets sont mesurés au niveau haute sur la machine d'Antoine ; le test sur la vraie machine reste à faire (risque 3 de `RISQUES.md`).
10. **2FA (bonus).** Non commencée. La colonne `totp_secret` est notée dans R-B-08. À décider après H12 si du temps reste.
11. **Police de troika.** Une police `.woff` auto-hébergée doit être choisie (les paquets `@fontsource` fournissent des `.woff`). Sa couverture de caractères décide du repli HTML pour les noms de documents saisis par les utilisateurs.
12. **Journal de l'API REST.** B n'appelle pas `log_action()` (C-03 n'existe pas). À rappeler à Anna quand C aura livré.
13. **Branche et fusion.** Le travail reste sur `front`. À quel jalon ouvre-t-on la première PR vers `main` (proposition : H5, avec la relecture croisée) ?
