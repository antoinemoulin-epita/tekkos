# 08 : audits (à lancer en fin de palier et avant H15)

Chaque audit est une session à part, sur une branche `a/audit-<sujet>`, modèle Opus 5.5 en `xhigh`. Les audits A et B utilisent des workflows d'agents en parallèle : le mot-clé `ultracode` dans le prompt pousse Claude Code à orchestrer ce type de workflow. C'est efficace mais coûteux : à réserver à ces audits.

---

## A. Sécurité complète (avant H15, et avant la soutenance)

```text
ultracode. Audit de sécurité complet de la partie A de Tekkos, rôle A. Lecture seule pour l'analyse ; corrections ensuite, seulement dans les fichiers de A.

Utilise un workflow :
1. Inventaire : liste tous les fichiers PHP de A (public/ hors api.php, public/admin/, src/web/, templates/, bin/create-user.php), les modules front qui envoient des requêtes ou insèrent du texte (front/src/ui/, front/src/bridge/), et infra/apache/tekkos.conf.
2. En parallèle : un agent security-reviewer par groupe de fichiers (pages publiques et comptes ; documents, chat, SSE, sources, fichiers ; crédits, factures, administration ; front ; vhost et en-têtes), chacun avec la checklist complète de sa définition.
3. Un agent visual-qa lance en parallèle les vérifications dynamiques en local : suite tests/e2e/droits.spec.js, en-têtes (curl -sI) de chaque page, site construit avec la CSP stricte (aucune violation dans la console), tentative d'accès à /.env, /.git/config, /src/db.php, /build/.vite/manifest.json.
4. Consolidation : un seul tableau, dédoublonné, trié par gravité (identifiant, fichier:ligne, constat, scénario d'attaque, correction, propriétaire).
Ensuite, hors workflow : corrige les constats critiques et hauts du périmètre A (php-integrator), relance les tests, et écris une /demande pour chaque constat chez B ou C.
Rapport final : docs/qa/<date>-audit-securite.md.
```

## B. Responsive, accessibilité, états (avant H15)

```text
ultracode. Audit d'interface de toutes les pages de la partie A. Rôle A.
Utilise un workflow : une tâche par couple (page, condition), en parallèle avec des agents visual-qa.
Pages : accueil, connexion, inscription, mot de passe oublié, réinitialisation, tableau de bord, documents, chat (avec une réponse, avec « introuvable », avec une erreur), profil, jetons API, crédits, achats, chaque page admin, carte (si elle existe), pages d'erreur.
Conditions : 360, 390, 820 et 1440 px ; navigation au clavier seule ; mouvement réduit ; niveau repli ; axe.
Pour chaque page : capture par condition, défilement horizontal, focus visible, ordre de tabulation, libellés et erreurs liés, contrastes, états vide, chargement et erreur, textes en français sans message technique.
Consolidation : docs/qa/<date>-audit-interface.md (anomalies par gravité, avec captures). Puis corrections du périmètre A et nouvelle passe sur les pages corrigées.
```

## C. Performance (fin des paliers 1, 2, 3, 4)

```text
Audit de performance du monde 3D. Rôle A.
Lance /perf sur : m04, m05, m06 et m10 (si présent), au niveau haute puis basse, et /perf sur la page d'accueil (défilement de M2) si elle existe.
Puis analyse avec three-engineer : les trois plus gros coûts (appels de dessin, surdessin, shaders, transmission, post-traitement, allocations en boucle, tâches longues JS), une correction proposée pour chacun avec le gain attendu, et applique celles qui ne changent pas le rendu visible au niveau haute.
Rapport : docs/qa/<date>-audit-perf.md (avant et après).
```

## D. Installation neuve (jalon H15)

```text
Prépare un test d'installation neuve de Tekkos à partir de docs/INSTALL.md. Rôle A.
1. Relis la notice comme quelqu'un qui ne connaît pas le projet : liste chaque étape ambiguë, chaque prérequis implicite, chaque commande non testée.
2. Écris infra/checks/fresh-install.md : la liste de contrôle à suivre sur un Debian 13 vierge (VM ou VPS de test), avec ce qu'on doit observer à chaque étape et la case de résultat.
3. Corrige la notice pour tout ce qui relève de A ; signale à Anna et Isa (avec /demande) ce qui relève de leurs parties.
Antoine (ou une coéquipière) fait ensuite l'installation réelle et remplit la liste ; une seconde session corrige la notice d'après ce compte rendu.
```

## E. Qualité du code (avant H15)

```text
Audit de qualité du code de la partie A. Rôle A. Barème : qualité du code 10 points, « code source commenté » exigé (cahier §22).
1. npm run lint en mode strict, npm run format -- --check, vendor/bin/pint --test (si installé), php -l sur tout le PHP de A.
2. Relecture : fonctions trop longues, duplications, nommage, code mort, TODO oubliés, journaux de debug, commentaires faux ou absents là où le pourquoi n'est pas évident.
3. Docblocks en français sur chaque fonction de src/web/ et chaque module de front/src/ (ce qu'il fait, pourquoi, pièges).
4. Vérifie que tests/ couvre THE_PLAN §10 ; liste les manques.
Corrections dans le périmètre A ; rapport docs/qa/<date>-audit-qualite.md.
```

## F. Fiches de soutenance (dernière semaine)

```text
Prépare la soutenance de la partie A. Rôle A.
Lance /expliquer sur : src/web/csrf.php, src/web/auth.php (et le parcours de connexion), le parcours d'inscription et de validation par e-mail, public/chat_stream.php avec bridge/sse.js, la galaxie (layout.js et Galaxy.js), la séquence m05, la détection des niveaux de qualité, infra/apache/tekkos.conf.
Puis écris docs/soutenance/00-sommaire.md : les fiches, les 10 questions les plus probables du jury sur la partie A avec la réponse en deux phrases, et le schéma d'architecture à savoir dessiner.
```

## G. Relecture d'une PR d'une coéquipière (règle du prof)

```text
/relecture <branche-de-la-coéquipière>
```
Le relecteur doit pouvoir expliquer ce code en soutenance : garde la section « ce que le relecteur doit savoir expliquer ».
