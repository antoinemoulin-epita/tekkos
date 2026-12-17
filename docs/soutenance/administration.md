# Fiche de soutenance : administration

Rôle A. Fichiers : `src/web/auth.php` (`require_admin`), `src/web/admin.php`, `admin_provisoire.php`, `audit.php`, `public/admin/index.php`, `users.php`, `documents.php`, `costs.php`, `logs.php`, `status.php`, `templates/pages/admin/`, `bin/create-user.php`. Fonctions de B et C appelées si elles existent : `admin_list_documents`, `admin_delete_document`, `delete_user_files` (B, R-B-06 et R-B-07) ; `admin_stats`, `admin_costs`, `admin_logs`, `ai_status`, `chaos_set`, `log_action` (C, C-03 à C-05).

## En une phrase

Un administrateur gère les comptes (désactiver, réactiver, supprimer), voit et supprime les documents de tous, consulte statistiques, coûts, journaux et statut de l'IA. Un utilisateur simple reçoit 403, un visiteur est renvoyé vers la connexion, et chaque action sensible est journalisée.

## Le parcours

### Le garde (`require_admin`, `auth.php:101`)

1. `require_login()` : sans session, redirection vers `/login.php` avec mémorisation de la page demandée.
2. Rôle différent de `admin` : `abort(403)` (page « Accès refusé »).
3. Le rôle vient de `current_user()`, relu en **base** à chaque requête (`auth.php:28`). Un administrateur dégradé ou désactivé perd l'accès à la requête suivante. Le rôle n'est jamais lu dans le cookie ni dans un champ de formulaire.
4. **Chaque** page et chaque POST de `public/admin/` appelle `require_admin()` en premier (`users.php:22`, `documents.php:20`, `index.php:19`, `costs.php`, `logs.php`, `status.php`). Il n'y a pas de page admin sans le garde.

### Comptes (`public/admin/users.php`)

- Liste : 20 par page, recherche par e-mail avec `LIKE ... ESCAPE '!'` (`admin.php:154`). `adminview_like_contains` (`:82`) échappe `%` et `_` : « a_b » ne trouve pas « axb ». Requêtes préparées ; `LIMIT` et `OFFSET` liés comme entiers (`:172-174`). Numéro de page plafonné à 10 000 (`ADMIN_MAX_PAGE`).
- Colonnes lues : `ADMIN_USER_COLUMNS` (`admin.php:147`), jamais le haché du mot de passe ni les jetons.
- Actions en POST avec CSRF : `disable`, `enable`, `delete` (`users.php:35-75`). Action inconnue ou compte inexistant : 404.
- **Garde « un administrateur ne peut pas se supprimer ni se désactiver »** :
  1. dans la page : `$targetId === $adminId` donne un message d'erreur et retour à la liste (`users.php:46-51`), aussi pour la page de confirmation GET (`:88-93`) ;
  2. dans la fonction : `adminview_set_active` et `adminview_delete_user_row` ajoutent `AND id <> ?` dans le SQL (`admin.php:210`, `:222`). Même si la page oubliait le test, le SQL ne touche pas la ligne de l'administrateur.
- Désactivation : `is_active = 0`. La session du compte se ferme à sa **requête suivante** (`session_still_valid_for` relit `is_active`, `auth.php:57`). Un compte désactivé ne peut plus se connecter (`login_attempt`, statut `inactive`, seulement avec le bon mot de passe).
- Suppression : d'abord les fichiers stockés (`delete_user_files()` de B si elle existe, sinon le repli `admin_provisoire_delete_user_files`, `users.php:55-59`), puis la ligne `users`. Documents, passages, jetons, requêtes IA et achats partent en cascade (`ON DELETE CASCADE` dans `sql/schema.sql`). Les journaux gardent la ligne avec `user_id = NULL` (`ON DELETE SET NULL`).
- Pages de confirmation « sans JS » en GET : elles n'écrivent rien (`users.php:81-105`).

### Documents (`public/admin/documents.php`)

Liste de tous les documents (filtre par propriétaire), suppression en POST avec CSRF (`:22-36`). `admin_list_documents()` et `admin_delete_document()` de B si elles existent, sinon un repli sans SQL sur les tables de B : `list_documents()` de chaque compte, puis `delete_document($ownerId, $id)` (`admin.php:254-345`). Coût du repli : une requête par compte, acceptable pour quelques dizaines de comptes.

### Statistiques, coûts, journaux, statut IA

- `index.php` : `admin_stats()` de C si elle existe ; sinon seulement ce que A sait compter (comptes avec SQL de A sur `users`, documents avec `list_documents`). Passages, requêtes IA et coûts : « bientôt disponible ».
- `costs.php` et `logs.php` : les filtres de l'URL passent par des **listes blanches** avant d'être transmis à C (`adminview_cost_filters`, `adminview_log_filters`, `admin.php:375-389`). Dates validées en `AAAA-MM-JJ` réel (`adminview_date`), actions limitées à `ADMIN_LOG_ACTIONS`, modèle limité par une expression `^[A-Za-z0-9._:/-]{1,100}$`. Une valeur invalide est ignorée, jamais transmise. `adminview_call_list` n'appelle que `admin_costs` ou `admin_logs` (`:412`) : le nom de fonction n'est pas choisi par le navigateur.
- `status.php` : état des fournisseurs et interrupteur « Simuler une panne » (`chaos_set` de C, qui coupe la panne seule après 10 minutes). POST avec CSRF, y compris en JSON, état limité à `on` ou `off`.

### Les replis provisoires (`admin_provisoire.php`)

Fichier marqué « Code provisoire de A » : `admin_provisoire_delete_user_files(int $userId)` supprime du disque les fichiers des documents d'un compte supprimé, à partir des noms donnés par `list_documents()` de B. Un nom est accepté seulement s'il correspond à `^[A-Za-z0-9._-]{1,255}$` sans `..` ni point initial (`adminview_storage_name_ok`, `:24`). Un nom refusé ou un fichier absent est noté dans `error_log` sans bloquer la suppression du compte. Quand Anna livre `delete_user_files()` (R-B-07), `users.php` l'appelle (déjà prévu, `:55`) et ce fichier peut être supprimé.

Les autres replis sont dans `admin.php` : liste et suppression de documents, comptage de documents.

### Journal (`audit()`, `src/web/audit.php:35`)

- Toutes les pages de A journalisent par `audit($userId, $action, $context)`, jamais directement. `audit` appelle `log_action()` de C si elle existe (`audit_load` charge `src/log*.php`). Sans elle, `audit` ne fait rien : **une page ne plante jamais parce que le journal manque ou échoue** (`try/catch`, `error_log`).
- Ignoré en ligne de commande (`PHP_SAPI === 'cli'`), car la table `logs` exige une adresse IP.
- Actions de l'administration : `admin_user_disable`, `admin_user_enable`, `admin_user_delete` (avec `target_user_id`), `admin_document_delete` (avec `document_id` et `owner_id`), `chaos_on`, `chaos_off`. Aucune donnée secrète dans le contexte.

### Créer le premier administrateur (`bin/create-user.php`)

Ligne de commande seulement (`PHP_SAPI !== 'cli'` donne 404). Mot de passe saisi deux fois sans écho, ou lu dans la variable `TEKKOS_NEW_PASSWORD`. Le compte est créé validé et actif ; si l'adresse existe, mot de passe et rôle sont mis à jour. Aucune interface web ne permet de devenir administrateur.

## Les choix

| Choix | Alternative écartée | Pourquoi |
|---|---|---|
| Garde dans la page **et** dans le SQL | Seulement dans la page | Une régression dans la page ne doit pas permettre à un administrateur de se supprimer. |
| Rôle relu en base | Rôle dans la session | Un compte dégradé ou désactivé perd l'accès tout de suite. |
| Visiteur redirigé, utilisateur en 403 | Même réponse | Le visiteur doit pouvoir se connecter ; l'utilisateur est connecté mais n'a pas le droit. |
| Listes blanches pour tous les filtres | Transmettre tel quel à C | Ce que reçoit C est déjà validé : pas d'injection par un filtre. |
| Replis dans A (préfixe `adminview_`) | Écrire SQL sur les tables de B | Règle d'appartenance : A ne touche pas les tables de B. Le préfixe évite toute collision avec `admin_*` que B et C déclareront. |
| Désactiver avant de supprimer (deux actions, une confirmation) | Suppression directe | La suppression est définitive (cascade) : une page de confirmation montre le nombre de documents perdus. |
| Premier admin en ligne de commande | Page d'installation | Pas de page qui s'ouvre toute seule sur un site neuf. |

## La sécurité

- Contrôle des droits sur **chaque** action : `require_admin()`, CSRF sur chaque POST, aucun identifiant de rôle venant du navigateur.
- Test e2e `tests/e2e/admin.spec.js` : un utilisateur reçoit 403 sur chaque page et chaque action ; un visiteur est renvoyé vers la connexion ; Bruno désactivé est déconnecté à sa requête suivante puis réactivé ; recherche avec `%` et `_` pris au pied de la lettre ; un administrateur ne peut ni se supprimer ni se désactiver ; suppression d'un compte jetable avec son document (le fichier disparaît de `storage/`) ; l'administration liste et supprime le document d'Alice ; pages sans défilement horizontal.
- Test e2e `admin-status.spec.js` : 403 en GET, POST et JSON pour un utilisateur ; POST sans jeton CSRF en 419 ; état inconnu refusé même avec un jeton valable.
- Tests PHP : `tests/web/AdminTest.php`.
- Journal de chaque action sensible.
- Aucun message technique : une fonction de C ou B qui échoue donne un état « erreur » et un `error_log` (`adminview_call_list`, `admin.php:419-423`).

## Les limites connues

- Un administrateur peut désactiver ou supprimer **un autre** administrateur. Il n'y a pas de règle « au moins un administrateur » : si le dernier administrateur est supprimé par un autre qui est lui-même supprimé ensuite, il faut recréer un admin par ligne de commande. Question à vérifier : doit-on interdire de toucher un autre admin ?
- Suppression de compte : si la suppression des fichiers réussit puis la suppression en base échoue, les documents restent sans fichier. Pas de transaction possible entre disque et base.
- Le repli de la liste des documents fait une requête par compte et pagine en PHP : correct pour quelques dizaines de comptes, pas au-delà (`adminview_find_document` du repli parcourt tous les documents).
- Pas de changement de rôle depuis l'interface (voulu).
- Statistiques, coûts, journaux et statut IA dépendent de C : sans ses fonctions, les pages affichent « bientôt disponible » (à vérifier avec Isa avant la soutenance).
- Pas d'authentification renforcée pour l'administration (pas de double authentification).
- Le journal dépend de `log_action()` de C : si elle n'existe pas, **aucune** action n'est tracée, sans alerte visible (seulement dans `error_log` en cas d'échec).

## Questions probables du jury

1. **Comment protégez-vous l'administration ?** `require_admin()` en première ligne de chaque page : session obligatoire, rôle `admin` relu en base, sinon 403. Chaque action est un POST avec CSRF, et un administrateur ne peut pas se supprimer ni se désactiver lui-même.
2. **Pourquoi relire le rôle en base ?** Pour que la désactivation d'un compte ou le retrait du rôle prenne effet immédiatement, pas à l'expiration de la session.
3. **Pourquoi la garde « pas soi-même » est-elle à deux endroits ?** La page donne un message clair ; le SQL (`AND id <> ?`) garantit que même une régression ne passe pas. C'est de la défense en profondeur.
4. **Que se passe-t-il quand on supprime un compte ?** Les fichiers sont supprimés du disque, puis la ligne `users`. La cascade supprime documents, passages, jetons, requêtes IA et achats. Le journal garde la trace avec l'utilisateur à `NULL`.
5. **Un utilisateur désactivé peut-il continuer à naviguer ?** Non. À sa requête suivante, `current_user()` voit `is_active = 0` et ferme sa session. Il ne peut plus se reconnecter.
6. **Comment le premier administrateur est-il créé ?** Par `php bin/create-user.php --role=admin` sur le serveur. Aucune page web ne le permet.
7. **Que faites-vous quand une fonction d'Isa ou d'Anna n'existe pas encore ?** `function_exists`, puis un repli annoncé dans A (par exemple `admin_provisoire.php`) ou « bientôt disponible ». Les replis ont la signature du contrat : on les retire quand l'autre rôle livre.
8. **Un administrateur peut-il lire les documents d'un utilisateur ?** La liste montre titre, type, propriétaire et date. La suppression est possible. L'ouverture du contenu n'est pas prévue dans `public/admin/` ; `file.php` filtre par propriétaire, y compris pour un administrateur. À vérifier avec le contrat de B si le jury insiste.

## À savoir refaire au tableau

```
requête /admin/xxx
   session ?  non ► redirection /login.php (page mémorisée)
   rôle = admin (relu en base) ?  non ► 403
   POST ?  CSRF ?  non ► 419
   cible = moi ?  oui ► message d'erreur (et SQL : AND id <> moi)
   action ► audit(admin, 'admin_user_delete', {target_user_id})
users ──ON DELETE CASCADE──► documents, chunks, api_tokens, ai_requests, purchases
users ──ON DELETE SET NULL─► logs
```
