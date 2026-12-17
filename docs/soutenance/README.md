# Fiches de soutenance, partie A (Web et comptes)

Chaque fiche suit le même plan : en une phrase, le parcours (avec `fichier:ligne`), les choix, la sécurité, les limites connues, les questions du jury, et ce qu'il faut savoir refaire au tableau. Règle du prof : la personne qui a relu un code l'explique en soutenance. Lisez la fiche, puis le code qu'elle cite.

Les numéros de ligne datent du 17/12/2026 (branche `front`). Si le code a bougé, cherchez le nom de la fonction.

## Index

| Fiche | Sujet | Fichiers principaux |
|---|---|---|
| [comptes-sessions.md](comptes-sessions.md) | Connexion, sessions, inscription, validation par e-mail, mot de passe oublié | `src/web/auth.php`, `session.php`, `accounts.php`, `users.php`, `mail.php`, `public/login.php`, `register.php`, `verify.php`, `forgot.php`, `reset.php`, `profile.php` |
| [csrf-xss-entetes.md](csrf-xss-entetes.md) | CSRF, échappement, CSP et en-têtes, pages d'erreur, configuration htmx | `src/web/csrf.php`, `view.php`, `headers.php`, `errors.php`, `templates/layout.php` |
| [limitation-et-abus.md](limitation-et-abus.md) | Limiteur de débit, limites de connexion, d'e-mails, de questions et de dépôts | `src/web/rate_limit.php`, `throttle.php` |
| [documents-et-droits.md](documents-et-droits.md) | Dépôt, liste, modification, suppression, fichiers, contrôle de propriété, tests des droits | `src/web/upload_flow.php`, `upload_provisoire.php`, `files.php`, `public/documents.php`, `file.php`, `tests/e2e/droits*.spec.js` |
| [chat-et-flux-sse.md](chat-et-flux-sse.md) | Chat, flux SSE, repli provisoire, RAG de bout en bout | `public/chat.php`, `chat_stream.php`, `src/web/chat_flow.php`, `sse.php`, `front/src/bridge/sse.js`, `front/src/ui/chat.js` |
| [infra-deploiement.md](infra-deploiement.md) | Vhost Apache, php.ini, déploiement, test de fumée, Docker local, faux serveur d'embeddings | `infra/` |
| [administration.md](administration.md) | Garde administrateur, comptes, documents, journal, replis | `public/admin/`, `src/web/admin.php`, `audit.php` |

## Points à vérifier avant la soutenance

Ces points viennent de la lecture du code. Ils changent ce qu'on peut affirmer devant le jury.

1. **`chat_answer()` d'Isa n'existe pas dans `src/`.** Le chat affiche donc seulement les passages trouvés (`ai_available: false`). À confirmer avec Isa, et à dire clairement dans la démo.
2. **Colonnes optionnelles de `users` absentes de `sql/schema.sql`** (`failed_logins`, `locked_until`, `verify_expires`, `pending_email`, `password_changed_at`). Le verrouillage en base, l'expiration du lien de validation et le changement d'adresse e-mail sont inactifs tant qu'Anna ne les livre pas.
3. **Fonctions de B absentes** : `handle_upload`, `get_document_file`, `get_chunk`, `list_chunk_refs`, `admin_list_documents`, `delete_user_files`. Les replis de A tournent (`upload_provisoire.php`, `file_provisoire.php`, `admin_provisoire.php`). `source.php` répond 501.
4. **Seuil `RAG_MAX_DISTANCE` à 0,50 non calibré sur Cohere.**
5. **La production n'a pas été vérifiée par un agent** : lancer `infra/checks/smoke.sh` après le dernier déploiement.

## Les 10 questions de jury les plus probables, toutes fiches confondues

1. **Comment protégez-vous un utilisateur contre la lecture des documents d'un autre ?** Le propriétaire vient toujours de la session, jamais du navigateur. Chaque document est cherché parmi ceux de l'utilisateur ; sinon 404 (et pas 403, pour ne pas confirmer qu'il existe). B filtre aussi par `user_id` en SQL, y compris dans la recherche vectorielle. Un test e2e (`droits-documents.spec.js`) le prouve avec deux comptes. → *documents-et-droits*
2. **Expliquez le RAG, de l'upload à la réponse.** Extraction du texte, morceaux de 1 000 caractères (150 de recouvrement), embeddings Cohere de 1 024 nombres stockés en `VECTOR(1024)`. À la question : embedding de la question, `VEC_DISTANCE_COSINE`, filtre par utilisateur, les K plus proches. Si le meilleur est au-delà de 0,50 : « introuvable », sans appel au modèle. Sinon le modèle rédige à partir de ces passages et cite `[n]`. → *chat-et-flux-sse*
3. **Comment l'outil sait-il dire qu'il ne trouve pas ?** Un seuil de distance cosinus (`RAG_MAX_DISTANCE`). Événement `notfound` avec les vraies valeurs, affichées à l'utilisateur. Le seuil est une valeur de départ, à calibrer sur Cohere. → *chat-et-flux-sse*
4. **Comment vous protégez-vous du CSRF ?** Jeton aléatoire par session, vérifié en temps constant sur chaque POST (champ `_csrf` ou en-tête `X-CSRF-Token` pour htmx et `fetch`), plus cookie SameSite=Lax. Aucune action en GET. Échec : page 419. → *csrf-xss-entetes*
5. **Comment vous protégez-vous du XSS ?** Échappement de tout affichage avec `e()`, `textContent` côté navigateur (jamais `innerHTML`), CSP stricte sans script en ligne, données vers le JS par `json_script` (balise `application/json` avec drapeaux `JSON_HEX_*`). → *csrf-xss-entetes*
6. **Comment empêchez-vous de découvrir si une adresse e-mail est inscrite ?** Mêmes messages et mêmes codes sur inscription, renvoi du lien et mot de passe oublié ; délai minimal de 600 ms ; à la connexion, un haché factice pour que `password_verify` tourne toujours ; limites par adresse et par IP qui comptent aussi les adresses inconnues. → *comptes-sessions*
7. **Que se passe-t-il quand je change mon mot de passe sur un autre appareil ?** Chaque requête relit le compte et compare une empreinte sha256 du haché gardée en session. Elle diffère : la session est fermée. La session courante est régénérée et réenregistrée. → *comptes-sessions*
8. **Pourquoi demander le mot de passe pour valider l'adresse ?** Constat S1 : sans cela, quelqu'un s'inscrivait avec l'adresse d'une autre personne, qui validait d'un clic un compte dont l'attaquant connaît le mot de passe. Les jetons sont aléatoires (256 bits), stockés en sha256, à usage unique par un `UPDATE ... WHERE verify_token = ?`. → *comptes-sessions*
9. **Comment limitez-vous les abus (force brute, e-mails, coûts) ?** Un limiteur à fenêtre glissante, un fichier par clé, verrou `flock`, sans base de données : 5 échecs par adresse et 20 par IP en 15 minutes, 1 e-mail par minute et 5 par jour par adresse, 20 questions par 5 minutes et 30 dépôts par heure par utilisateur. Raison du dernier : le quota Cohere de 1 000 appels par mois est partagé par tout le site. Limite : un seul serveur. → *limitation-et-abus*
10. **Comment le site est-il déployé et comment savez-vous que ça marche ?** Apache sert seulement `public/` en HTTPS avec HSTS ; `deploy.sh`, lancé par un humain, fait `git merge --ff-only`, Composer, `npm run build`, droits, `configtest` puis `reload`. `smoke.sh` contrôle en lecture seule : redirection, en-têtes, fichiers interdits, API, certificat. En local, Docker reproduit la production sans `.env` sur la machine. → *infra-deploiement*

Questions de réserve : comment un administrateur est-il protégé contre lui-même (*administration*) ; pourquoi `session_write_close` dans le flux SSE (*chat-et-flux-sse*) ; pourquoi `fetch` et pas `EventSource` (*chat-et-flux-sse*) ; pourquoi 404 et non 403 (*documents-et-droits*).

## Les pièges classiques

- Dire « tout est fini » pour la partie IA : la génération n'est pas livrée, dites-le avant qu'on vous le fasse remarquer.
- Confondre ce qui est dans le code et ce qui est « prévu » (colonnes de R-B-08, fonctions de B et C absentes).
- Affirmer que la production est vérifiée : seul le test de fumée lancé par un humain le prouve.
- Confondre jeton CSRF (protège contre un site tiers) et jeton de validation d'e-mail ou jeton API (preuve d'identité).
