# 00 : mode d'emploi du kit Claude Code (rôle A)

Ce kit contient tout ce que Claude Code doit savoir pour construire la partie A de Tekkos : le plan, les contrats avec Anna et Isa, la configuration (règles, agents, skills, hooks, serveurs MCP) et les prompts à lancer dans l'ordre.

## 1. Contenu

| Élément | Rôle | Versionné |
|---|---|---|
| `CLAUDE.md` | contexte commun du projet, chargé à chaque session (neutre : vaut pour A, B et C) | oui |
| `CLAUDE.local.md` | ton contexte personnel de rôle A | **non** |
| `.claude/settings.json` | permissions et hooks communs | oui |
| `.claude/settings.local.json` | ton modèle (Opus), ton effort (`xhigh`), ton rôle (`TEKKOS_ROLE=A`) | **non** |
| `.claude/ownership.json` | qui possède quel fichier | oui |
| `.claude/hooks/` | `guard-ownership` (bloque l'écriture dans les fichiers de B et C, les secrets, les fichiers générés), `guard-bash` (bloque ssh, push forcé, suppressions, lecture de `.env`…), `format` (Prettier et Pint sur tes fichiers), `test-hooks` (autotest) | oui |
| `.claude/rules/` | règles chargées automatiquement selon le dossier touché (PHP, interface, WebGL, animation, assets, tests) | oui |
| `.claude/agents/` | 7 agents : three-engineer, motion-director, php-integrator, security-reviewer, visual-qa, asset-pipeline, docs-writer | oui |
| `.claude/skills/` | 8 commandes : `/moment`, `/objet-3d`, `/asset`, `/perf`, `/demo`, `/expliquer`, `/demande`, `/relecture` | oui |
| `.mcp.json` | serveurs MCP du projet : Context7 (doc à jour), Playwright (navigateur), Chrome DevTools (performance) | oui |
| `.worktreeinclude` | fichiers personnels copiés dans les worktrees | oui |
| `pint.json` | style PHP (PSR-12) | oui |
| `docs/THE_PLAN.md`, `CONTRACTS.md`, `ASSETS.md`, `DEMO.md` | plan, contrats, assets, soutenance | oui |
| `docs/requests/` | demandes à Anna et Isa (deux prêtes à envoyer) | oui |
| `docs/prompts/` | ce fichier et les prompts 01 à 09 | oui |
| `docs/private/` | cahier des charges, slides, récap d'Anna (contient l'e-mail du prof) | **non** |
| `.gitignore.kit` | lignes à ajouter au `.gitignore` | à fusionner puis supprimer |

## 2. Prérequis sur ta machine

- Claude Code à jour (`claude --version` ; Fable 5.2 demande la v2.1.321 ou plus récente).
- Node.js 22 LTS (20.19 au minimum), Git.
- Docker (Docker Desktop ou Docker Engine) pour l'environnement local identique à la prod (créé au prompt 02).
- Optionnel : PHP 8.4 en ligne de commande et Composer (sinon Claude passe par le conteneur Docker).
- Optionnel, pour les assets : Blender 4.x, `uv`, Blender MCP (`docs/ASSETS.md` §2).

## 3. Installation (une fois)

1. Pars de `main` à jour, sur une branche dédiée :
   ```bash
   git switch main && git pull --ff-only
   git switch -c a/claude-kit
   ```
2. Décompresse le kit **à la racine du dépôt**, en ligne de commande (le Finder et l'Explorateur cachent les fichiers qui commencent par un point, comme `.claude/` et `.mcp.json`) :
   ```bash
   unzip -o ~/Downloads/tekkos-claude-kit.zip -d .
   ls -a   # doivent apparaître : .claude  .mcp.json  .worktreeinclude  .gitignore.kit  CLAUDE.md  CLAUDE.local.md  docs  assets  pint.json
   ```
3. Complète le `.gitignore` **avant tout `git add`** :
   ```bash
   cat .gitignore.kit >> .gitignore && rm .gitignore.kit
   ```
4. Vérifie que les fichiers personnels sont bien ignorés : `git status` ne doit lister ni `CLAUDE.local.md`, ni `.claude/settings.local.json`, ni `docs/private/`.
5. Teste les hooks : `node .claude/hooks/test-hooks.mjs` doit afficher `32/32 cas conformes`.
6. Lance `claude` à la racine du dépôt :
   - accepte la confiance du dossier (workspace trust) ;
   - approuve les 3 serveurs MCP de `.mcp.json` ;
   - `/mcp` : context7, playwright et chrome-devtools connectés ;
   - `/status` : les sources de réglages incluent les réglages du projet et les réglages locaux ;
   - les 7 agents apparaissent dans la liste des agents disponibles (la commande `/agents` n'existe plus) ; tape `/` : les 8 skills apparaissent.
7. Optionnel :
   - Blender MCP pour toi seulement : `claude mcp add blender uvx mcp-for-blender` (voir `docs/ASSETS.md` §2) ;
   - plugins officiels : `/plugin`, onglet Discover, marketplace officielle d'Anthropic (un plugin de revue de code ou de design front peut servir). Vérifie le nom exact dans `/plugin`. Les marketplaces tierces ne sont pas vérifiées par Anthropic : lis les outils qu'un plugin s'autorise avant de l'installer.
8. Versionne la partie commune et ouvre une PR :
   ```bash
   git add CLAUDE.md .claude/settings.json .claude/ownership.json .claude/hooks .claude/rules \
           .claude/agents .claude/skills .mcp.json .worktreeinclude pint.json docs assets .gitignore
   git commit -m "chore(kit): configuration Claude Code, plan et contrats de la partie A"
   git push -u origin a/claude-kit
   ```
9. Envoie les deux demandes prêtes : section « Message court » de `docs/requests/2026-12-17-B-contrats-partie-A.md` (Anna) et `…-C-…` (Isa). Et préviens l'équipe pour la configuration :

> Je vais fusionner une configuration Claude Code dans le dépôt (`CLAUDE.md`, `.claude/`, `.mcp.json`, `docs/`). Si vous n'utilisez pas Claude Code, rien ne change pour vous. Si vous l'utilisez : un hook empêche Claude de modifier les fichiers des autres rôles, à condition de déclarer votre rôle dans `.claude/settings.local.json` : `{"env": {"TEKKOS_ROLE": "B"}}` pour Anna, `"C"` pour Isa. Les interfaces entre nous sont dans `docs/CONTRACTS.md` : relisez votre section et dites-moi ce qui ne va pas.

## 4. Lancer un prompt

Une session par prompt, sur la branche indiquée en tête du prompt.

- Méthode A (conseillée) : `claude --permission-mode plan`, puis écris :
  `Lis docs/prompts/03a-p0-socle-connexion.md et exécute la section « Prompt ».`
- Méthode B : copie le bloc de la section « Prompt » et colle-le.

Ensuite : lis le plan que Claude propose, corrige-le si besoin, accepte. Pendant l'exécution, laisse Claude travailler ; à la fin, fais les vérifications de la section « Vérifications d'Antoine » du prompt, puis commit, push, PR. `/clear` avant le prompt suivant.

## 5. Ordre des prompts

| Prompt | Contenu | Branche | Modèle et effort | Durée indicative | Jalon |
|---|---|---|---|---|---|
| 01 | cadrage : architecture, backlog, demandes | `a/cadrage` | Fable 5.2 ou Opus, `xhigh`, mode plan | 1 à 2 h | |
| 02 | HTTPS, vhost, déploiement, Docker local | `a/p0-infra` | Opus, `high` | 2 à 3 h | H1 |
| 03a | socle PHP, front, connexion | `a/p0-socle` | Opus, `xhigh` | 3 à 4 h | H5 |
| 03b | documents, chat de base | `a/p0-documents-chat` | Opus, `xhigh` | 3 à 4 h | H5 |
| 03c | comptes complets, profil, jetons, droits | `a/p0-comptes` | Opus, `xhigh` | 3 à 4 h | H9 |
| 03d | crédits, achats, factures, administration | `a/p0-admin` | Opus, `high` | 3 h | H12 |
| 03e | finition, accessibilité, sécurité, notice, guide, tests | `a/p0-finition` | Opus, `xhigh` | 3 à 4 h | H15 |
| 04 | fondations du monde 3D | `a/p1-monde` | Opus, `xhigh` | 8 à 10 h | |
| 05a | M4 dépôt | `a/p2-depot` | Opus, `xhigh` | 6 à 8 h | |
| 05b | M5 question (cœur) | `a/p2-question` | Opus `xhigh` (Fable possible pour le shader) | 10 à 12 h | |
| 05c | M6 source, M7 introuvable | `a/p2-source` | Opus, `xhigh` | 6 à 8 h | |
| 06 | M1, M2, M3, son | `a/p3-mise-en-scene` | Opus, `xhigh` | 15 à 20 h | |
| 07 | M8, M9, M10, vidéo | `a/p4-demesure` | Opus, `xhigh` | 15 à 25 h | |
| 08 | audits (sécurité, responsive, performance, installation neuve, explications) | `a/audit-<sujet>` | Opus, `xhigh` | 1 à 2 h chacun | H15 |
| 09 | répétition, vidéo de secours, gel | `a/demo` | Opus, `high` | 2 h | soutenance |

L'ordre réel suit les jalons (THE_PLAN §12) : pendant les heures de cours, le prompt 03 du jalon en cours ; en dehors, les paliers 1 à 4. Ne lance pas un prompt de spectacle si le prompt 03 du jalon en cours n'est pas fini.

## 6. Modèle et effort

- Par défaut (réglé dans `.claude/settings.local.json`) : Opus 5.5 en effort `xhigh`.
- `/effort high` pour une petite tâche ; `/effort xhigh` pour revenir.
- `/model fable` pour le prompt 01 et, si besoin, pour un problème de shader très difficile. Son usage peut être facturé sur des crédits d'usage plutôt que sur l'abonnement : vérifie avant.
- `max` n'est pas conseillé : rendements décroissants et tendance à trop réfléchir. Le réglage `effortLevel` ne l'accepte d'ailleurs pas.
- Le mot-clé `ultracode` (prompt 08) lance des workflows d'agents en parallèle : puissant mais coûteux, réservé aux audits.

## 7. Quand Claude est bloqué

- **Par le hook de propriété** : c'est voulu. Il doit écrire une demande (`/demande`) et coder un repli. Si Anna ou Isa t'autorise explicitement à corriger une ligne chez elle, lance une session avec `TEKKOS_ALLOW_FOREIGN=1 claude`, fais la correction, et dis-le dans le commit et la PR.
- **Par `guard-bash`** : lis le message ; les commandes refusées (ssh, push forcé, `rm -rf`, `.env`…) sont à faire toi-même si tu les juges nécessaires.
- **Par une permission** : Claude demande ; « Oui, et ne plus demander » enregistre la règle dans tes réglages locaux.

## 8. Travailler en parallèle (optionnel)

Pas nécessaire par défaut : une session à la fois, sur une branche par prompt. Pour deux sessions en même temps (par exemple 03c pendant 04) : `claude --worktree p1-monde` crée `.claude/worktrees/p1-monde/` sur la branche `worktree-p1-monde` ; `.worktreeinclude` y copie `CLAUDE.local.md`, `.env` et `docs/private/`. Deux sessions ne doivent jamais toucher les mêmes fichiers.

## 9. Faire vivre le kit

- Une décision change le plan : mets à jour `docs/THE_PLAN.md` (ou demande-le à Claude), sinon les sessions suivantes repartiront sur l'ancienne version.
- Anna ou Isa valide ou modifie un contrat : mets à jour `docs/CONTRACTS.md` (statut et historique) et `docs/requests/INDEX.md`.
- Un nouveau fichier apparaît dans `src/` : ajoute son propriétaire dans `.claude/ownership.json`.
