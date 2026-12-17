# Tekkos : assistant métier intelligent pour PME (Projet Web EPITA 2A)

Plateforme web où un utilisateur dépose ses documents (TXT, PDF texte, DOCX) et les interroge en langage naturel. Les réponses viennent uniquement de ses documents (RAG), citent leurs sources, et l'outil sait dire qu'il ne trouve pas. Production : https://antoine.moulin.13h37.io

## Équipe et propriété du code

Trois rôles, trois propriétaires. Une session Claude travaille pour **un seul rôle**, donné par `TEKKOS_ROLE` (dans `.claude/settings.local.json`) et précisé dans `CLAUDE.local.md`.

| Rôle | Qui | Périmètre |
|---|---|---|
| A | Antoine | Web & comptes : pages et contrôleurs minces, comptes, interface, 3D et animations, HTTPS et vhost, notice d'installation, guide utilisateur |
| B | Anna | Documents & recherche : schéma SQL, extraction, découpage, embeddings, recherche vectorielle, API REST Bearer |
| C | Isa | IA & services : appel du LLM, génération, coûts, quotas, crédits, paiement simulé, factures, statistiques, journaux |

La liste exacte des fichiers de chacun est dans `.claude/ownership.json`.

Règles :
- **Ne modifie jamais un fichier d'un autre rôle.** Le hook `.claude/hooks/guard-ownership.mjs` bloque ces écritures.
- S'il manque une fonction d'un autre rôle : écris une demande avec le skill `/demande` (dossier `docs/requests/`), puis code un repli dans ton périmètre. Ne la code pas à sa place.
- Les fichiers partagés (`docs/`, `README.md`, `composer.json`, `.env.example`, `.gitignore`, `.claude/`) se modifient avec prudence, et le message de commit le signale.
- Les interfaces entre rôles sont dans `docs/CONTRACTS.md`. C'est la source de vérité : ne devine jamais une signature, lis le contrat ou le code.

## Pile technique

- Serveur imposé : Debian 13, Apache 2, PHP 8.4 sans framework (fonctions et `require_once`), MariaDB 11.8 (type `VECTOR` natif), HTTPS Let's Encrypt.
- Composer : `smalot/pdfparser` (B). Base : `db()` et `env()` dans `src/db.php` (B).
- Front (A) : Vite, Tailwind CSS 4, Basecoat, htmx 2 (`hx-boost`), Three.js, GSAP et ses plugins, Lenis, postprocessing, troika-three-text, PDF.js, Howler. Pas d'Alpine.js.
- IA (B et C) : fournisseurs configurables par `.env` (`LLM_*`, `EMBED_*`, `RAG_TOP_K`) ; embeddings Cohere `embed-multilingual-v3.0`, dimension 1024 ; distance `VEC_DISTANCE_COSINE`.

## Commandes

| Commande | Effet |
|---|---|
| `docker compose -f infra/dev/compose.yaml up -d` | site local (Apache + PHP 8.4) sur http://localhost:8080, MariaDB 11.8 (port 3307), Mailpit sur http://localhost:8025, faux serveur d'embeddings `fake-embed` (sans quota Cohere) ; mode d'emploi dans `infra/dev/README.md` |
| `docker compose -f infra/dev/compose.yaml exec web <commande>` | commande dans le conteneur PHP (`php …`, `composer install`) : ni PHP ni Composer ne sont requis sur la machine |
| `npm run dev` | serveur Vite (rechargement à chaud) |
| `npm run build` | build de production dans `public/build/` |
| `npm run lint` / `npm run format` | ESLint / Prettier |
| `npm run test` | Vitest |
| `npm run e2e` | Playwright |
| `composer install` | dépendances PHP |
| `php -l <fichier>` | vérification de syntaxe PHP |
| `node .claude/hooks/test-hooks.mjs` | autotest des hooks du kit |
| `bash infra/checks/smoke.sh https://antoine.moulin.13h37.io [jeton]` | tests de fumée de la prod, lecture seule (`infra/deploy.sh` se lance sur le serveur, par un humain) |

Certaines commandes n'existent qu'après les prompts 02 et 03a (`docs/prompts/`). Si une commande manque, signale-le et propose de l'ajouter : ne l'invente pas.

## Règles absolues

1. **Secrets** : ne lis jamais `.env`, ne l'écris jamais, ne mets jamais une clé dans le code, un log, un test ou un commit. Seul `.env.example` (valeurs vides) est versionné.
2. **Production** : tu n'exécutes rien sur le serveur (pas de ssh, scp, rsync). Tu écris des fichiers dans `infra/` et une procédure ; un humain les exécute.
3. **Git** : jamais de push sur `main`, jamais de `--force`, jamais de réécriture d'historique. Une branche par tâche, PR vers `main`, relecture croisée par une autre personne avant fusion (règle du prof : la personne qui relit explique ce code en soutenance).
4. **Sécurité** (cahier §19) : requêtes préparées ; échappement à l'affichage ; CSRF sur toute action qui modifie ; validation côté serveur ; contrôle des droits sur chaque action (ressource d'un autre utilisateur : 404) ; aucun message technique affiché ; `APP_DEBUG=false` en production.
5. **Dépendances** : n'ajoute aucun paquet npm ou Composer sans le dire avant, avec sa raison en une ligne.
6. **Documentation à jour** : avant d'utiliser une API de three, gsap, lenis, htmx, tailwind, basecoat, postprocessing, troika-three-text, pdfjs-dist, vite, howler ou playwright, vérifie-la avec Context7 (serveur MCP `context7`). Ces API changent vite ; ta mémoire peut dater.
7. **Langue** : code et identifiants en anglais ; interface, messages, documentation, commentaires et commits en français. Pas de tiret cadratin dans les textes.

## Façon de travailler

- Toute tâche de plus d'un fichier commence en **mode plan**. Lis d'abord la section concernée de `docs/THE_PLAN.md` (rôle A) et le contrat lié dans `docs/CONTRACTS.md`.
- Délègue aux agents de `.claude/agents/` quand la tâche correspond à leur description. Ne lance jamais en parallèle deux agents qui modifient les mêmes fichiers.
- **Avant de dire « terminé »** : lint, tests, `php -l` sur les PHP touchés, capture Playwright des pages touchées (390, 820 et 1440 px), console sans erreur. Dis ce que tu as vérifié et ce que tu n'as pas pu vérifier.
- Commits petits et fréquents : `type(portée): message` (`feat(chat): …`, `fix(auth): …`, `docs(plan): …`).
- Fin de tâche : fichiers modifiés, vérifications faites, demandes ouvertes vers les autres rôles, prochaine étape.

## Documents de référence

| Fichier | Contenu |
|---|---|
| `docs/THE_PLAN.md` | plan complet de la partie A : priorités, paliers, 10 moments, budgets, critères d'acceptation |
| `docs/CONTRACTS.md` | interfaces A, B, C : fonctions, formats JSON et SSE, événements front, codes d'erreur, variables d'environnement |
| `docs/ASSETS.md` | modèles 3D, Blender MCP, export et optimisation |
| `docs/DEMO.md` | scénario et préparation de la soutenance |
| `docs/BACKLOG.md` | avancement des tâches (créé par le prompt 01) |
| `docs/requests/` | demandes ouvertes entre rôles |
| `docs/prompts/` | prompts à lancer dans l'ordre (rôle A) |
| `docs/private/` | non versionné : cahier des charges, slides du prof, récap d'Anna |
