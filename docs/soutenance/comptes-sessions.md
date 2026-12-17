# Fiche de soutenance : comptes et sessions

Rôle A. Fichiers : `src/web/auth.php`, `session.php`, `accounts.php`, `users.php`, `mail.php`, `throttle.php`, `validation.php`, et les pages `public/login.php`, `register.php`, `verify.php`, `forgot.php`, `reset.php`, `profile.php`, `logout.php`.

## En une phrase

Un visiteur crée un compte, prouve qu'il possède son adresse e-mail, se connecte, et garde une session sûre. Si le mot de passe change ailleurs, la session s'arrête. Aucun écran ne révèle si une adresse e-mail existe.

## Le parcours

### Connexion (`public/login.php`)

1. `bootstrap.php:42` démarre la session (`session_boot`, `session.php:30`). Cookie `tekkos` : HttpOnly, SameSite=Lax, Secure en HTTPS ou en production (`session.php:41-47`). `use_strict_mode` refuse un identifiant de session inventé (`session.php:36`).
2. POST : `csrf_check()` (`login.php:20`), puis `login_attempt()` (`auth.php:125`).
3. `login_attempt` normalise l'e-mail, refuse un mot de passe de plus de 1 024 octets sans calcul (`auth.php:129`), cherche le compte, puis demande `throttle_wait` (`auth.php:134`). Trop d'échecs : statut `throttled`, code 429 et en-tête `Retry-After` (`login.php:33-37`).
4. `password_verify` est toujours appelé, même si l'adresse est inconnue : on le compare alors à `LOGIN_DUMMY_HASH` (`auth.php:141`). Le temps est le même dans les deux cas.
5. Mauvais couple : un seul message, « E-mail ou mot de passe incorrect » (`login.php:52`), code 422, un échec compté (`throttle_fail`).
6. Bon mot de passe : on compte `inactive` (compte désactivé) et `unverified` (adresse non validée) seulement ici, donc seulement pour quelqu'un qui connaît le mot de passe (`auth.php:151-160`). Si le haché est vieux, il est recalculé (`password_needs_rehash`, `auth.php:162`).
7. `login()` (`auth.php:173`) : `session_regenerate_id(true)` (nouvel identifiant, contre la fixation de session), mémorise `user_id`, puis `session_remember_password` (`auth.php:188`) qui garde en session un sha256 du haché du mot de passe (`pwd_fp`). Redirection 303 vers la page demandée avant la connexion (`pull_after_login`, `auth.php:202`), à condition que ce soit un chemin local (`view.php:125`).

### À chaque requête suivante

`current_user()` (`auth.php:28`) relit le compte en base. `session_still_valid_for` (`auth.php:55`) ferme la session si le compte est supprimé, désactivé, non validé, ou si l'empreinte du haché a changé. Un changement de mot de passe (profil ou réinitialisation) ferme donc toutes les autres sessions. Dans `profile.php:73-74`, la session courante est régénérée puis réenregistrée pour rester ouverte.

L'inactivité est contrôlée dans `session_boot` (`session.php:51-56`) : 2 heures par défaut (`SESSION_LIFETIME`, minimum 300 s).

### Inscription et validation par e-mail

1. `register.php` valide les champs côté serveur (`validation.php`, mot de passe de 12 à 128 caractères), puis appelle `account_register` (`accounts.php:138`).
2. Le haché du mot de passe est calculé dans tous les cas (`accounts.php:141`), pour que le temps ne dépende pas de l'existence du compte.
3. `mail_quota_take` (`accounts.php:101`) applique les limites d'e-mails (voir la fiche « limitation et abus »). Si elles sont atteintes, rien n'est créé ni envoyé, mais l'écran reste le même.
4. Trois cas, un seul message à l'écran : compte créé (jeton envoyé), adresse jamais validée (nom, mot de passe et jeton remplacés, `accounts.php:173-182`), adresse déjà validée (e-mail d'avertissement au titulaire, `accounts.php:184`).
5. Le jeton : 32 octets aléatoires, 64 caractères hexadécimaux (`account_token_create`, `accounts.php:50`). L'e-mail contient le jeton ; la base ne garde que son sha256 (colonne `verify_token`).
6. Le lien ouvre `verify.php?token=…` en GET. Le GET ne modifie rien (`verify.php:91-105`) : il affiche un formulaire. Les logiciels qui ouvrent les liens des e-mails pour les analyser ne consomment donc pas le jeton.
7. Le POST `confirm` appelle `account_confirm_with_password` (`accounts.php:303`) : le **mot de passe du compte est exigé**. Les échecs comptent comme des échecs de connexion (`account_check_current_password`, `accounts.php:445`).
8. `account_confirm_token` (`accounts.php:282-285`) fait `UPDATE ... SET is_verified = 1, verify_token = NULL WHERE id = ? AND verify_token = ?` et regarde `rowCount() === 1`. Deux clics simultanés : le second ne change rien, donc usage unique, sans verrou applicatif.
9. Jeton inconnu, déjà utilisé ou de mauvais format : code 410 et page « lien invalide » (`verify.php:64-66`). Le format est testé avant la base (`account_token_hash`, `accounts.php:58`).

### Mot de passe oublié

`forgot.php` → `account_request_reset` (`accounts.php:362`) : seulement pour un compte actif et validé. Jeton sha256 dans `reset_token`, expiration `NOW() + 60 minutes` calculée en SQL (`accounts.php:369-373`). Message neutre identique dans tous les cas (`forgot.php:14`, `:37`). `reset.php` : `account_reset_password` (`accounts.php:411`) efface le jeton dans le même UPDATE que le changement. Ensuite `session_reset_all()` (`reset.php:40`) : quelle que soit la personne connectée sur ce navigateur, elle doit se reconnecter.

### Messages neutres et durée constante

- `account_pad_response()` (`accounts.php:120`, `rate_limit.php:256`) attend que la réponse ait duré au moins 600 ms, sur tous les chemins d'inscription, de renvoi du lien et de mot de passe oublié.
- La connexion n'a pas ce délai : elle se protège avec le haché factice.
- Les e-mails ne contiennent pas le prénom pour une adresse non validée (`accounts.php:201-212`), et un prénom est réduit à une ligne de 50 caractères (`mail.php:108`).

## Les choix

| Choix | Alternative écartée | Pourquoi |
|---|---|---|
| Jetons aléatoires de 256 bits, sha256 en base | Jeton signé (JWT), ou jeton en clair | Quelqu'un qui lit la base ne peut pas utiliser les jetons. sha256 suffit, car le jeton n'est pas devinable (bcrypt sert pour les mots de passe, qui sont faibles). |
| Usage unique par `UPDATE ... WHERE verify_token = ?` | Lire puis écrire en deux temps | Pas de course entre deux clics. |
| GET sans effet, POST avec CSRF et mot de passe | Validation au clic sur le lien | Les scanners d'e-mails ouvrent les liens. Et constat S1 : sans mot de passe, la victime validait le compte de l'attaquant. |
| Session relue en base à chaque requête | Session qui se suffit | Un compte désactivé ou un mot de passe changé prend effet tout de suite. |
| Empreinte sha256 du haché en session | Colonne `password_changed_at` | Marche avec le schéma actuel de B. On ne garde pas le haché lui-même dans un fichier de session. |
| Comparaisons en SQL (`NOW()`) | Dates calculées en PHP | PHP et MariaDB peuvent avoir des fuseaux différents. |
| Fonctions et `require_once`, SQL de A seulement sur `users` | Classes, framework | Pile imposée. A n'écrit jamais `users.credits` (colonne de C). |

## La sécurité

- Mots de passe : `password_hash(PASSWORD_DEFAULT)` (`accounts.php:141`, `:421`), `password_verify`. Jamais en clair, jamais journalisés.
- Fixation de session : `session_regenerate_id(true)` à la connexion (`auth.php:175`), au changement de mot de passe (`profile.php:73`), à la déconnexion (`session.php:65`).
- CSRF : `csrf_check()` en tête de chaque POST de ces pages. Déconnexion en POST seulement (`logout.php:11`).
- Pas de fuite d'existence : mêmes messages, même code de page, délai minimal, haché factice.
- Redirections : `redirect()` n'accepte que des chemins locaux (`view.php:125-143`).
- Pas de message technique : les échecs d'envoi d'e-mail vont dans `error_log` (`mail.php:94`), l'écran reste neutre.
- Requêtes préparées partout (`users.php`, `accounts.php`).
- `public_user()` retire le haché avant que l'utilisateur serve à une vue (`users.php:122`).

## Les limites connues

- **Colonnes optionnelles absentes du schéma actuel.** `sql/schema.sql` n'a pas `failed_logins`, `locked_until`, `verify_expires`, `pending_email`, `password_changed_at` (demandes R-B-08 et R-B-12). Conséquences aujourd'hui : pas de verrouillage en base (le limiteur de fichiers le remplace), le lien de validation n'expire pas (constat S11, il reste à usage unique), le changement d'adresse e-mail affiche « bientôt disponible ». À vérifier avant la soutenance : si Anna a livré ces colonnes, le code les utilise sans modification (`users.php:24`).
- L'envoi SMTP est synchrone. Si le serveur de mail met plus de 600 ms, le délai minimal ne masque plus la différence entre « e-mail parti » et « aucun e-mail » (par exemple dans `forgot.php`). À mesurer en production. Avec plus de temps : une file d'envoi.
- Une nouvelle inscription sur une adresse jamais validée remplace le mot de passe du compte en attente (« la dernière inscription gagne »). Quelqu'un peut donc écraser une inscription en attente. Le mot de passe exigé à la confirmation empêche le vol, pas l'agacement.
- `mail_quota_take` lit les compteurs (`peek`) puis les incrémente (`hit`) en deux temps : deux requêtes simultanées peuvent passer ensemble une limite d'un cran.
- Pas de double authentification, pas de politique de complexité au-delà de la longueur.
- Les sessions sont des fichiers PHP : ça convient à un seul serveur.

## Questions probables du jury

1. **Pourquoi session_regenerate_id à la connexion ?** Contre la fixation de session : un attaquant qui connaît l'identifiant d'avant la connexion ne peut pas s'en servir après. Avec `use_strict_mode`, le serveur refuse aussi un identifiant qu'il n'a pas créé.
2. **Comment une session est-elle fermée quand le mot de passe change sur un autre appareil ?** À chaque requête, `current_user()` compare le sha256 du haché en base avec l'empreinte gardée en session (`auth.php:61`). Elles diffèrent, la session est vidée.
3. **Pourquoi le mot de passe est-il demandé pour valider l'adresse ?** Constat S1 : on pouvait s'inscrire avec l'adresse de quelqu'un d'autre, avec un mot de passe qu'on connaît. La victime cliquait sur le lien et validait le compte de l'attaquant. Avec le mot de passe, seule la personne qui l'a choisi peut valider.
4. **Pourquoi stocker le sha256 du jeton et pas le jeton ?** Si la base fuit, les jetons en attente restent inutilisables. Le jeton a 256 bits d'aléa : un hachage rapide suffit, pas besoin de bcrypt.
5. **Comment garantir qu'un lien ne sert qu'une fois ?** Le jeton est effacé dans le même `UPDATE` que l'action, avec `WHERE verify_token = ?`. On vérifie `rowCount() === 1`. Le second clic touche zéro ligne.
6. **Comment empêchez-vous de savoir si une adresse est inscrite ?** Même message, même code HTTP, même délai minimal (600 ms), et à la connexion un haché factice pour que `password_verify` tourne dans tous les cas. Les statuts « compte désactivé » et « non validé » ne sortent qu'avec le bon mot de passe.
7. **Pourquoi le GET du lien ne valide-t-il pas ?** Un GET ne doit pas modifier l'état, et les logiciels de sécurité des messageries ouvrent les liens. Le POST porte le jeton CSRF et le mot de passe.
8. **Que se passe-t-il si le serveur SMTP tombe ?** `send_mail` attrape l'erreur, la note dans `error_log` et renvoie `false`. L'utilisateur voit le même message neutre. Limite : il ne sait pas que rien n'est parti, il peut demander un renvoi.

## À savoir refaire au tableau

Le schéma du lien de validation :

```
inscription ──► users(is_verified=0, verify_token=sha256(T))
                 e-mail contient T (64 hex)
clic sur le lien  GET /verify.php?token=T   : affiche le formulaire (aucune écriture)
POST  token=T + mot de passe + _csrf
   sha256(T) trouvé ?  non ► 410
   mot de passe bon ?  non ► 422 (compté comme échec de connexion)
   UPDATE is_verified=1, verify_token=NULL WHERE id=? AND verify_token=sha256(T)
   rowCount = 1 ► verified      rowCount = 0 ► invalid
```

Et la vie d'une session : connexion (régénération, empreinte) → chaque requête (relecture en base, comparaison d'empreinte, inactivité) → déconnexion ou changement de mot de passe (session vidée).
