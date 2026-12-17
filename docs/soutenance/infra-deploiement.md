# Fiche de soutenance : infrastructure et déploiement

Rôle A. Fichiers : `infra/apache/tekkos.conf`, `infra/php/99-tekkos.ini`, `infra/deploy.sh`, `infra/checks/smoke.sh`, `infra/MIGRATION-SERVEUR.md`, `infra/dev/` (`compose.yaml`, `Dockerfile`, `entrypoint.sh`, `tekkos-local.conf`, `zz-tekkos-local.ini`, `fake-embed/index.php`).

Note sur les commandes citées : cette fiche a été écrite en lisant les fichiers. Les commandes ne sont **pas testées** par l'auteur de la fiche. Les règles du projet interdisent d'exécuter quoi que ce soit sur le serveur de production : un humain lance `deploy.sh` et `smoke.sh`.

## En une phrase

Apache ne sert que le dossier `public/`, en HTTPS, avec des en-têtes de sécurité ; un script rejouable met le code à jour ; un script de contrôle vérifie le résultat ; et le même environnement tourne en local dans Docker, sans jamais écrire de `.env` sur la machine.

## Le parcours

### L'hôte virtuel Apache (`infra/apache/tekkos.conf`)

| Ligne | Règle | Pourquoi |
|---|---|---|
| `:23-26` | La racine du dépôt est en `Require all denied`. | Rien n'est servi par défaut : `.env`, `src/`, `vendor/`, `storage/`, `.git/` restent hors d'atteinte. |
| `:29-34` | Seul `public/` est autorisé : `-Indexes -MultiViews`, `AllowOverride None`. | Pas de liste de fichiers, pas de `.htaccess`. |
| `:38-51` | Port 80 : 301 vers HTTPS, sauf `/.well-known/acme-challenge/`. | Let's Encrypt doit pouvoir vérifier le domaine en HTTP. La chaîne de requête est conservée. |
| `:60-62` | Certificat Let's Encrypt (`fullchain.pem`, `privkey.pem`). | HTTPS obligatoire. |
| `:65-66` | `ErrorDocument 403` et `404` vers des pages PHP. | Pages d'erreur de l'application, que htmx sait afficher. |
| `:72` | `SetEnvIf Authorization "(.*)" HTTP_AUTHORIZATION=$1` | Sous `mod_php`, l'en-tête `Authorization` n'arrive pas à PHP. L'API REST de B (jeton Bearer) en dépend. `smoke.sh` le teste. |
| `:76` | `LimitRequestBody 15728640` (15 Mio) | Un fichier de 10 Mo plus l'enveloppe. PHP limite à 12 M par fichier et 14 M par requête. |
| `:79` | `SetEnvIfNoCase Request_URI "^/chat_stream\.php$" no-gzip=1 no-brotli=1` | La compression garde les morceaux de réponse en tampon : le flux SSE n'arriverait qu'à la fin. |
| `:83-85` | `<LocationMatch "/\.(?!well-known/)">` : tout chemin dont un segment commence par un point est refusé. | `/.env`, `/.git/config` : refusés, sauf `/.well-known/`. |
| `:89-91` | `/build/.vite/` refusé. | Le manifeste de Vite sert à PHP seulement. |
| `:95-100` | HSTS (`max-age=31536000`), `nosniff`, `Referrer-Policy` en `Header always set`, après `Header onsuccess unset`. | Un seul exemplaire de chaque en-tête. La CSP reste dans `src/web/headers.php`. |

Variables `Define TEKKOS_HOST`, `TEKKOS_ROOT`, `TEKKOS_CERT_DIR` en haut du fichier : on adapte le domaine et le chemin du certificat à un seul endroit. Modules nécessaires : `ssl`, `headers`, `rewrite`, `setenvif`, `php8.4`.

### Réglages PHP (`infra/php/99-tekkos.ini`)

- `upload_max_filesize = 12M`, `post_max_size = 14M` : l'application accepte 10 Mo, avec de la marge pour l'enveloppe multipart.
- `expose_php = Off`, `display_errors = Off`, `log_errors = On` : rien de technique vers le navigateur.
- Cookie de session : `httponly`, `secure`, `samesite = Lax`, `use_strict_mode` (`session.php` les règle aussi dans le code).
- `max_execution_time = 120`, `memory_limit = 256M` : extraction d'un gros document et flux de réponse.

### Déploiement (`infra/deploy.sh`)

Lancé **par un humain, en root, sur le serveur**. Tout le script est dans `main()` : bash le lit en entier avant de l'exécuter, donc une mise à jour du fichier par `git` pendant le déploiement ne perturbe pas l'exécution en cours (`:19-20`).

1. Vérifications : root (`:30`), le script est bien celui de `/var/www/tekkos` (`:32-35`), `.env` présent (`:39`), aucune modification locale (`:41-44`) : « rien ne se modifie à la main sur le serveur ».
2. Code : `git fetch --prune`, puis **`git merge --ff-only`** (`:74`) : avance rapide seulement, jamais de fusion ni d'écrasement sur le serveur.
3. `composer install --no-dev --optimize-autoloader` (`:81`).
4. Si `package.json` existe : vérification de la version de Node (20.19 au moins), `npm ci`, `npm run build` (`:85-92`).
5. Droits : `storage/` à `www-data`, dossiers en 770, fichiers en 660 ; `.env` en `root:www-data` 640 (`:99-105`).
6. `apache2ctl configtest` **avant** `systemctl reload apache2` (`:110-111`) : un reload ne coupe pas les connexions, et une conf cassée ne part pas en ligne.
7. Rappel (sans les copier) si `tekkos.conf` ou `99-tekkos.ini` diffère de la version installée dans `/etc` (`:114-119`) : copier la conf reste un geste volontaire.
8. Aucune commande sur la base de données : les changements de schéma se font à la main, après sauvegarde (`MIGRATION-SERVEUR.md`).

Idempotent : on peut le relancer sans risque. Argument facultatif : `origin/front` pour déployer une autre branche.

### Contrôle (`infra/checks/smoke.sh`)

Lecture seule : uniquement des `GET` (curl) et une lecture du certificat (openssl). Six tests :

1. `http` redirige vers `https` en 301 ;
2. `https` répond 200 (certificat vérifié par curl) ;
3. en-têtes HSTS, `nosniff`, `Referrer-Policy` présents ;
4. `/.env`, `/.git/config`, `/composer.json`, `/src/db.php`, `/build/.vite/manifest.json` refusés (403 ou 404) ;
5. `/api.php/documents` donne 401 sans jeton, 200 avec un jeton (si on en fournit un : le jeton passe par `-H @-` pour ne pas apparaître dans la liste des processus, `:87`) ;
6. certificat valide plus de 20 jours.

Une ligne OK ou ÉCHEC par test, code de sortie 1 si un test échoue.

### Environnement local (`infra/dev/`)

Commande unique : `docker compose -f infra/dev/compose.yaml up -d` (non testée ici). Services : `web` (Apache + PHP 8.4, http://localhost:8080), `db` (MariaDB 11.8, schéma de B importé à la création du volume), `mailpit` (tous les e-mails, http://localhost:8025), `fake-embed` (faux serveur d'embeddings).

- **Même environnement que la production.** L'image `php:8.4-apache` reçoit les mêmes extensions et modules, le même `99-tekkos.ini`, et un hôte virtuel copié de la production, en HTTP (`tekkos-local.conf`). Seules différences voulues (`zz-tekkos-local.ini`) : cookie sans `Secure` (le site local est en HTTP) et erreurs affichées.
- **Pas de `.env` sur la machine.** `compose.yaml` donne une valeur de développement à chaque variable (`${VAR:-défaut}`). Au démarrage, `entrypoint.sh` écrit `/var/www/tekkos/.env` **dans le conteneur** (`:27-43`), avec des guillemets et des échappements pour `parse_ini_file` (`ini_quote`, `:19-25`), droits `640`. Seuls des dossiers choisis sont montés (`public`, `src`, `templates`, `bin`, `sql`, `vendor`, `tests`, `composer.json`, `composer.lock`), jamais la racine : `.env` ne peut pas apparaître dans le dépôt. Pour changer une valeur, on la passe dans le shell au lancement.
- **Ports sur 127.0.0.1 seulement.** Rien n'est joignable depuis le réseau.
- **Faux serveur d'embeddings** (`fake-embed/index.php`). Même requête et même réponse que Cohere v2 (`POST /v2/embed`, 1 024 nombres par texte), calculés par hachage de mots, sans réseau ni coût. Raison : le quota gratuit de Cohere est de **1 000 appels par mois**, et les tests de bout en bout déposent et interrogent à chaque lancement. Il ne comprend pas le sens : deux textes qui partagent des mots sont proches (environ 0,4), deux textes sans rapport sont à environ 0,65. Le seuil `RAG_MAX_DISTANCE` ne se règle donc pas avec lui. Des vecteurs du faux serveur et de Cohere ne sont pas comparables : après un changement de fournisseur, il faut remettre la base à zéro ou redéposer les documents.
- **Remise à zéro** : `down -v` supprime la base **et** les fichiers déposés en local, jamais la production.

## Les choix

| Choix | Alternative écartée | Pourquoi |
|---|---|---|
| `DocumentRoot` sur `public/` | Racine du dépôt | Un fichier hors de `public/` ne peut pas être servi, même par erreur de configuration. |
| Refus des chemins cachés dans Apache | Compter sur l'absence du fichier | Défense en profondeur ; `smoke.sh` le prouve. |
| `--ff-only` | `git pull` | Le serveur ne fusionne jamais : ce qui tourne est exactement ce qui est dans `main`. |
| Script rejouable, lancé par un humain | Déploiement automatique | Règle du projet : aucun accès automatique à la production. |
| `.env` écrit dans le conteneur | `.env` local | Un `.env` finit par contenir une vraie clé, et Claude n'a pas le droit de le lire. |
| Faux serveur d'embeddings | Cohere dans les tests | Quota de 1 000 appels par mois. |
| Image `php:8.4-apache` | PHP-FPM + Apache | `mod_php`, comme la production : mêmes comportements d'en-têtes et d'`Authorization`. |

## La sécurité

- Seul `public/` est servi ; fichiers cachés et manifeste de Vite refusés ; HTTPS forcé avec HSTS.
- `.env` en `root:www-data` 640, `storage/` en 770 pour `www-data` seulement.
- Aucun secret dans `compose.yaml` : seulement des mots de passe de développement locaux (`tekkos`), documentés comme tels.
- Pas de `ServerSignature`, `expose_php` coupé.
- `smoke.sh` ne modifie rien et ne met pas le jeton dans la ligne de commande.

## Les limites connues

- Un seul serveur : pas de répartition de charge, sessions et compteurs de limitation en fichiers locaux.
- HSTS sans `includeSubDomains` ni `preload`.
- La conf Apache n'est pas copiée automatiquement dans `/etc/apache2` : il faut y penser quand elle change (le script avertit).
- Pas de sauvegarde automatique de la base : procédure manuelle dans `MIGRATION-SERVEUR.md`, étape b.
- `npm ci` sur le serveur de production demande Node 20.19 ou plus : à vérifier à chaque mise à jour du système.
- La production n'a pas été vérifiée par l'agent : le test de fumée est à lancer après chaque déploiement, par un humain.
- Le certificat se renouvelle par certbot ; l'alerte du test de fumée (moins de 20 jours) est la seule surveillance.

## Questions probables du jury

1. **Pourquoi `DocumentRoot` sur `public/` ?** Pour que le code, la configuration et les fichiers déposés ne soient jamais atteignables par une URL, même si une règle Apache se trompe.
2. **À quoi sert `SetEnvIf Authorization` ?** Sous `mod_php`, Apache ne transmet pas l'en-tête `Authorization` à PHP. Sans cette ligne, l'API REST à jeton Bearer répondrait toujours 401. `smoke.sh` le vérifie avec un vrai jeton.
3. **Pourquoi désactiver la compression pour `chat_stream.php` ?** Le flux SSE est envoyé morceau par morceau. La compression garde les octets en tampon : l'utilisateur ne verrait rien avant la fin.
4. **Pourquoi `--ff-only` ?** Le serveur ne doit jamais produire un commit ou une fusion. Si la branche locale a divergé, le script s'arrête et on regarde.
5. **Que se passe-t-il si la conf Apache est invalide au déploiement ?** `apache2ctl configtest` échoue, `set -e` arrête le script, `reload` n'est pas lancé : le site continue avec l'ancienne configuration.
6. **Pourquoi pas de `.env` en local ?** Pour qu'une clé ne soit jamais dans le dépôt. Le `.env` existe seulement dans le conteneur, écrit au démarrage à partir de variables.
7. **Pourquoi un faux serveur d'embeddings ?** Cohere est limité à 1 000 appels par mois en gratuit ; les tests de bout en bout les consommeraient. Il a le même format de requête et de réponse.
8. **Comment vérifier qu'un déploiement a réussi ?** `bash infra/checks/smoke.sh https://antoine.moulin.13h37.io` : redirection HTTPS, en-têtes, fichiers interdits, API, certificat.

## À savoir refaire au tableau

```
Internet ─► Apache :80  ──301──► :443 (HSTS, certificat Let's Encrypt)
                                  │ DocumentRoot = /var/www/tekkos/public
                                  │ refus : /.xxx   /build/.vite/
                                  ▼
                              mod_php 8.4 ──► MariaDB 11.8 (localhost)
/var/www/tekkos/  { public/ (servi) | src/ templates/ vendor/ storage/ .env (jamais servis) }

deploy.sh : fetch ► merge --ff-only ► composer ► npm ci + build ► droits ► configtest ► reload
smoke.sh  : 6 tests en lecture seule
```
