# Fiche de soutenance : limitation de débit et abus

Rôle A. Fichiers : `src/web/rate_limit.php`, `throttle.php`, `accounts.php` (limites d'e-mails), `chat_flow.php` (`chat_throttle`), `upload_flow.php` (`doc_upload_throttle`), constantes dans `documents_view.php:37-40`. Constats d'origine : S2, S5, S6, S8 et S10 de `docs/qa/2026-12-17-securite-socle.md`.

## En une phrase

Un petit limiteur de débit, sans base de données, compte les actions par adresse, par IP ou par utilisateur et refuse les excès : il protège les mots de passe, la boîte d'envoi d'e-mails et le quota payant du service d'embeddings.

## Le parcours

### Le limiteur (`rate_limit.php`)

1. Une clé est un couple « seau, clé », par exemple `login_email` et l'adresse. Le fichier s'appelle `sha256(seau:clé).json` dans `storage/ratelimit/` (`rate_limit_path`, `rate_limit.php:39`). Ni adresse ni IP en clair sur le disque. Le dossier est hors de `public/`.
2. Le fichier contient la liste JSON des instants des coups encore dans la fenêtre (fenêtre glissante). `rate_limit_read` (`:74`) ne garde que ceux de la fenêtre.
3. `rate_limit_hit` (`:126`) : ouvre le fichier (`c+b`), pose `flock(LOCK_EX)` (`:145`), lit, compte. Si le nombre atteint `$max`, il renvoie `true` (**refusé**) sans rien écrire. Sinon il ajoute l'instant, réécrit, et renvoie `false`. Le verrou empêche deux requêtes simultanées de perdre un coup.
4. `rate_limit_peek` (`:166`) regarde sans compter. `rate_limit_wait` (`:174`) calcule combien de secondes attendre. `rate_limit_clear` (`:189`) oublie une clé.
5. Nettoyage paresseux : une fois sur 50 (`RATE_LIMIT_GC_CHANCE`), `rate_limit_gc` (`:201`) supprime les fichiers dont tous les coups sont sortis de la fenêtre. La date de modification du fichier est réglée sur la fin de validité du dernier coup (`touch`, `:156`). Le verrou se prend sans attente (`LOCK_NB`) : un fichier en cours d'écriture est laissé.
6. `client_ip()` (`:233`) lit seulement `REMOTE_ADDR`. `X-Forwarded-For` n'est jamais lu : n'importe quel client peut l'écrire.
7. Si le dossier n'est pas inscriptible, le limiteur laisse passer et écrit dans `error_log` (`:130-132`, ouverture en cas de panne).

### Les limites en vigueur

| Action | Seau | Limite | Où |
|---|---|---|---|
| Échecs de connexion par adresse | `login_email` | 5 en 15 min | `throttle.php:25`, `:54` |
| Échecs de connexion par IP | `login_ip` | 20 en 15 min | `throttle.php:26`, `:55` |
| Échecs de connexion en session | `$_SESSION['login_throttle']` | dès 5 échecs, attente 30 s qui double, 15 min au plus | `throttle.php:30-38` |
| E-mails vers une adresse | `mail_to_minute` | 1 par minute | `accounts.php:37` |
| E-mails vers une adresse | `mail_to_day` | 5 par 24 h | `accounts.php:38` |
| E-mails depuis une IP | `mail_ip` | 10 par heure | `accounts.php:39` |
| Délai entre deux envois dans une session | `$_SESSION['mail_cooldown']` | 60 s par type | `accounts.php:82-93` |
| Questions au chat | `chat` (par utilisateur) | 20 par 5 min | `documents_view.php:37-38` |
| Dépôts de documents | `upload` (par utilisateur) | 30 par heure | `documents_view.php:39-40` |

Le même seau sert pour le formulaire et le flux : `chat.php` et `chat_stream.php` appellent `chat_throttle` (`chat_flow.php:68`), `documents.php` et `upload.php` appellent `doc_upload_throttle` (`upload_flow.php:22`). On ne contourne pas la limite en changeant de point d'entrée. Au refus : code 429, en-tête `Retry-After`, message humain (`trop_de_questions`, `trop_de_depots`).

### Les trois compteurs de connexion (`throttle.php`)

`throttle_wait` (`:60`) prend **l'attente la plus longue** de trois compteurs : la session (contournable en jetant le cookie), le limiteur de fichiers (par adresse et par IP, qui résiste au changement de cookie), et la base si les colonnes `failed_logins` et `locked_until` existent (pas dans le schéma actuel). Les mêmes fonctions servent pour le mot de passe actuel du profil, des jetons API et de la validation d'adresse (`account_check_current_password`, `accounts.php:445`).

La connexion réussie efface seulement le compteur de l'adresse, pas celui de l'IP (`throttle.php:109-110`), pour qu'un attaquant ne remette pas le compteur à zéro avec son propre compte.

## Les choix

| Choix | Alternative écartée | Pourquoi |
|---|---|---|
| Un fichier par clé | Table SQL (colonnes sur `users`), Redis, APCu | La table `users` appartient à B et n'a pas de colonne pour une IP ou une adresse inconnue. Pas de service en plus pour un serveur unique. |
| Fenêtre glissante | Fenêtre fixe | La fenêtre fixe laisse passer deux rafales de chaque côté d'une frontière de temps. |
| Compter aussi les adresses inconnues | Compter seulement les comptes existants | Constat S10 : sinon un blocage révélerait qu'un compte existe, et permettrait de bloquer un compte. |
| Clé hachée en sha256 | Nom de fichier lisible | Pas de donnée personnelle dans un dossier de fichiers. |
| Ouverture en cas de panne | Fermeture (tout refuser) | Une erreur de droits ne doit pas empêcher tout le monde de se connecter. Elle est signalée dans `error_log`. |
| `REMOTE_ADDR` seulement | `X-Forwarded-For` | Cet en-tête est écrit par le client : on changerait de compteur à chaque requête. |
| Limite par utilisateur sur le chat et le dépôt | Seul quota de C | Constat S6 : chaque question et chaque dépôt appellent Cohere, dont le quota gratuit est de 1 000 appels par mois pour tout le site. Un compte ne doit pas l'épuiser. C ajoute son propre quota de crédits en plus. |

## La sécurité

- Force brute sur les mots de passe : S2. Avant le correctif, tout était en session, donc contournable en changeant de cookie.
- Bombardement d'e-mails et hameçonnage depuis notre domaine : S5. Avant, la limite était par session seulement, et le prénom libre était repris dans le message.
- Épuisement du quota d'embeddings : S6.
- Énumération par le temps : S8 (voir la fiche « comptes et sessions », `account_pad_response`).
- Fichiers de compteurs : dossier en `0770`, créé par le serveur (`rate_limit.php:44-58`), jamais servi par Apache (hors `public/`).

## Les limites connues

- **Un seul serveur.** Des fichiers locaux ne se partagent pas entre plusieurs machines. Avec plus de temps : Redis ou une table dédiée.
- `mail_quota_take` fait `peek` puis `hit` (`accounts.php:104-111`) : non atomique, deux requêtes simultanées peuvent dépasser d'un coup.
- Derrière un proxy (CDN, répartiteur de charge), `REMOTE_ADDR` serait l'adresse du proxy : tous les clients partageraient un compteur par IP. Tekkos est servi directement par Apache. À revoir si l'architecture change. En Docker local, tous les accès ont la même IP.
- Une IP partagée (réseau d'école, NAT) peut atteindre la limite de 20 échecs en 15 min à plusieurs.
- Les limites de chat (20 par 5 min) et de dépôt (30 par heure) sont des valeurs de départ, pas mesurées. À vérifier avec un vrai usage.
- Le limiteur compte la question avant l'appel : une question qui échoue côté IA consomme quand même un coup.
- Pas de limite sur l'API REST de B ni sur l'inscription par IP au-delà des e-mails : à demander à Anna si le jury le pose (hors périmètre A).

## Questions probables du jury

1. **Pourquoi des fichiers et pas la base ?** La table `users` est à B et n'a pas de colonne pour compter par IP ou par adresse inconnue. Un fichier par clé, avec verrou, suffit pour un serveur.
2. **Comment évitez-vous que deux requêtes simultanées perdent un coup ?** `flock(LOCK_EX)` pendant toute la lecture et l'écriture (`rate_limit.php:145`).
3. **Pourquoi un limiteur par IP et par adresse, et pas seulement par session ?** La session se contourne en supprimant le cookie. L'adresse et l'IP, non.
4. **Un attaquant peut-il bloquer le compte de quelqu'un ?** Oui en partie : 5 échecs en 15 min sur une adresse bloquent les tentatives suivantes pour cette adresse. C'est un compromis connu, et il s'applique pareil aux adresses inconnues pour ne rien révéler. Le blocage dure au plus 15 minutes.
5. **Que se passe-t-il si le dossier `storage/ratelimit` n'est pas inscriptible ?** Le limiteur laisse passer et écrit dans `error_log`. Mieux vaut un site ouvert qu'un site fermé à tous.
6. **Pourquoi ne pas lire `X-Forwarded-For` ?** Le client l'écrit lui-même.
7. **Comment les fichiers sont-ils nettoyés ?** Une requête sur 50 supprime ceux dont la date de modification (fin du dernier coup) est passée.
8. **Pourquoi limiter les questions alors que C a des crédits ?** Les crédits protègent le portefeuille, pas la cadence. Le quota Cohere est global (1 000 appels par mois) : un compte pressé pourrait l'épuiser pour tous.

## À savoir refaire au tableau

```
fenêtre = 300 s, max = 20       (chat, utilisateur 7)
fichier sha256("chat:7").json : [t1, t2, ... t20]       (instants)
nouvelle question à t :
   garder seulement les instants > t - 300
   si 20 restants ► refus (429, Retry-After = t_(plus ancien) + 300 - t), rien écrit
   sinon ► ajouter t, accepter
le tout sous flock(LOCK_EX)
```

Et le tableau des trois compteurs de connexion : session (contournable), fichiers (e-mail 5 et IP 20 en 15 min), base (absent du schéma actuel). On prend l'attente la plus longue.
