# 03e : finition du socle (P0-15 à P0-19)

| | |
|---|---|
| Jalon | H12 → H15 « tester une installation neuve avec la notice ; vérifier le parcours web et le guide utilisateur » |
| Branche | `a/p0-finition` |
| Modèle et effort | Opus 5.5, `xhigh` |
| Durée | 3 à 4 h, plus le test d'installation neuve |
| Prérequis | 03d fusionné |

## Prompt

```text
Session palier 0, partie e. Rôle A. Crée la branche a/p0-finition depuis main à jour.
Objectif : jalon H15. Socle irréprochable : erreurs, responsive, accessibilité, sécurité, notice testée, guide utilisateur, tests de bout en bout du parcours complet.

Lis d'abord : docs/THE_PLAN.md P0-15 à P0-19 (§5), §9 (définition de terminé), §10 (tests) ; .claude/rules/ui-templates.md, php-web.md, tests.md.

Organise le travail ainsi (agents à fichiers disjoints, en parallèle quand c'est possible) :
1. visual-qa : audit de toutes les pages A à 360, 390, 820 et 1440 px, au clavier, en mouvement réduit, avec axe ; rapport docs/qa/<date>-audit-socle.md avec chaque anomalie (page, largeur, capture, gravité).
2. security-reviewer, en parallèle : relecture complète du code A (checklist entière), plus vérification du vhost et de la CSP en build ; tableau des constats.
3. Puis php-integrator corrige les anomalies et constats du périmètre A (gabarits, pages, src/web) ; ce qui relève de B ou C part en /demande.
4. Pages d'erreur et messages (P0-15) : provoque chaque erreur (404, 403, 419, 429, 500, chaque code de CONTRACTS §7) et vérifie qu'aucune ne montre de détail technique et que chacune propose une action.
5. docs-writer :
   - docs/INSTALL.md (partagé) : sections A complètes (prérequis Debian 13, paquets, Apache, HTTPS, PHP, build du front, .env, premier compte admin avec bin/create-user.php, vérifications avec infra/checks/smoke.sh) ; sections B et C signalées « à compléter par Anna / Isa » si elles manquent ;
   - docs/GUIDE-UTILISATEUR.md : un chapitre par écran, captures (docs/img/), cas d'erreur courants.
6. Tests de bout en bout du parcours complet (P0-19) : inscription par Mailpit, validation, connexion, dépôt, question, source, achat simulé, factures, jetons API, administration, droits ; durée de la suite sous 5 min ; tests @ia exclus par défaut.
7. Mets à jour docs/BACKLOG.md (statuts P0).

Fin : rapport des audits, corrections faites, constats transmis, tests, chemin de la notice et du guide, ce qui reste avant le jalon H15, message de commit proposé.
```

## Vérifications d'Antoine

- [ ] **Installation neuve réelle** : un membre de l'équipe (ou toi sur une VM Debian 13 vierge) suit `docs/INSTALL.md` sans aide ; chaque blocage est corrigé dans la notice et noté dans son compte rendu.
- [ ] Guide utilisateur relu par quelqu'un qui ne connaît pas le projet.
- [ ] Suite de bout en bout verte ; smoke test vert sur la prod.
- [ ] Preuve du jalon H15 prête.
