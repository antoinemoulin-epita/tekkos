# Notice d'installation de Tekkos

Cette notice explique comment installer Tekkos sur un serveur Debian 13 neuf, puis comment le mettre à jour. Elle vise une personne qui ne connaît pas le projet.

État des tests : les commandes viennent de `infra/MIGRATION-SERVEUR.md`, utilisée sur le serveur de production, et des fichiers du dépôt. La section 3 a été déroulée le 17/12/2026 dans un conteneur Docker Debian 13 vierge (`debian:trixie`) : voir la section 7, « Compte rendu de test sur machine neuve ». Chaque bloc porte une mention :

- « Testée en conteneur » : la commande a été lancée telle quelle et a donné le résultat indiqué ;
- « Non testée » : la commande dépend de ce qu'un conteneur n'a pas (systemd, certificat Let's Encrypt, DNS, envoi d'e-mails).

**Il reste à faire un test sur une vraie machine** (VM ou VPS Debian 13 neuf, avec un nom de domaine), par une personne qui suit la notice sans aide.

## 1. Présentation

Tekkos est un assistant documentaire pour PME. L'utilisateur dépose ses documents (TXT, PDF texte, DOCX) et les interroge en langage naturel. Les réponses viennent uniquement de ses documents, citent leurs sources, et l'outil dit quand il ne trouve rien.

Le site se compose de quatre éléments :

| Élément | Version | Rôle |
|---|---|---|
| Apache 2 avec `mod_php` | PHP 8.4 | sert les pages et l'API, sans framework |
| MariaDB | 11.8 | stocke comptes, documents, vecteurs (type `VECTOR`) |
| Front construit avec Vite | Node.js 20.19 ou plus | produit `public/build/` (CSS, JavaScript, 3D) |
| Fournisseurs externes | Cohere et un LLM | embeddings et génération, réglés dans `.env` |

Seul le dossier `public/` est servi par Apache. `.env`, `src/`, `vendor/`, `storage/` et `.git/` restent hors d'atteinte.

Vous aurez besoin de :

- un serveur Debian 13 neuf, avec un accès root (ou `sudo`) ;
- un nom de domaine qui pointe vers l'adresse IP du serveur (enregistrement DNS de type A) ;
- les ports 80 et 443 ouverts vers Internet ;
- une clé d'API Cohere (embeddings) et les informations du fournisseur de LLM (voir la section 6.2).

Dans toute la notice, remplacez `mon-domaine.example` par votre nom de domaine.

## 2. Installation locale pour développer (Docker)

Cette voie ne sert qu'au développement. Docker suffit : ni PHP ni MariaDB à installer. Le détail est dans `infra/dev/README.md`. Les 4 commandes essentielles, depuis la racine du dépôt :

```bash
docker compose -f infra/dev/compose.yaml up -d --build
docker compose -f infra/dev/compose.yaml exec web composer install
npm ci && npm run dev
docker compose -f infra/dev/compose.yaml down -v
```

Ces commandes viennent de `infra/dev/README.md` et de `CLAUDE.md` (non retestées pour cette notice).

- La première démarre le site (http://localhost:8080), MariaDB et Mailpit (http://localhost:8025, qui reçoit tous les e-mails).
- La deuxième installe les dépendances PHP.
- La troisième installe le front et lance le rechargement à chaud. Démarrez alors le site avec `VITE_DEV_SERVER=http://localhost:5173 docker compose -f infra/dev/compose.yaml up -d`.
- La quatrième remet la base et les fichiers déposés à zéro.

## 3. Installation sur un serveur Debian 13 neuf

Toutes les commandes se lancent en `root`. Si vous utilisez `sudo`, faites `sudo -i` d'abord.

Commencez par définir deux variables, valables pour la session SSH en cours. Si vous perdez la session, retapez-les.

```bash
DOMAIN=mon-domaine.example
APP=/var/www/tekkos
```

### 3.1 Paquets

```bash
apt update
apt install -y apache2 libapache2-mod-php8.4 php8.4-cli php8.4-mysql php8.4-mbstring \
  php8.4-xml php8.4-zip php8.4-curl php8.4-intl composer nodejs npm git unzip openssl \
  curl nano mariadb-server certbot python3-certbot-apache
a2enmod ssl headers rewrite setenvif
systemctl restart apache2
```

Testée en conteneur (environ 1 min 30 pour `apt install`), sauf `systemctl`. Debian 13 fournit PHP 8.4, MariaDB 11.8 et Node.js 20.19 (versions obtenues : section 7). `fileinfo` fait partie de `php8.4-common`, installé avec PHP. `curl` sert aux commandes de dépannage (section 5) et `nano` à l'édition de `.env` ; ils sont souvent déjà présents. `a2enmod` demande un redémarrage (`restart`) et non un simple rechargement, d'où la dernière ligne. MariaDB et Apache démarrent seuls à l'installation.

Vérifiez :

```bash
php -v                      # PHP 8.4
php -m | grep -iE '^(pdo_mysql|mbstring|xml|zip|curl|intl|fileinfo)$'   # 7 lignes
apache2ctl -M | grep -E 'ssl|headers|rewrite|setenvif|php'               # 5 modules
mariadb --version           # 11.8
node -v                     # 20.19 au minimum
composer --version
certbot --version
```

Testée en conteneur : 7 extensions, 5 modules, `node -v` affiche `v20.19.2`. Le message `AH00558: apache2: Could not reliably determine the server's fully qualified domain name` qui accompagne les commandes `apache2ctl` est sans conséquence.

Si `node -v` affiche moins de 20.19, Vite ne se lance pas. Installez alors une version de Node.js plus récente avant de continuer.

Pour les e-mails (validation de compte, mot de passe oublié), installez aussi un serveur d'envoi. Le cas simple, postfix local :

```bash
apt install -y postfix mailutils
# Écran de configuration : « Site Internet », nom de courrier : mon-domaine.example
postconf -e 'inet_interfaces = loopback-only'
postconf -e "myhostname = $DOMAIN"
systemctl restart postfix
```

Non testée (pas d'envoi d'e-mails depuis le conteneur de test). `loopback-only` n'accepte que les messages du serveur lui-même.

### 3.2 Code

Récupérez le code, puis vérifiez que la branche contient bien le site :

```bash
git clone https://github.com/antoinemoulin-epita/tekkos.git $APP
cd $APP
git switch main
ls $APP/public/index.php $APP/sql/schema.sql
```

Testée en conteneur pour `git clone` : le dépôt est public, aucune clé n'est nécessaire pour le lire. Si `ls` répond `No such file or directory`, la branche ne contient pas encore le site. C'était le cas le 17/12/2026 : `main` ne contenait que `README.md`, le site était sur la branche `front` en attendant la fusion de sa PR. Remplacez alors `main` par la branche indiquée par l'équipe (par exemple `git switch front`) et relancez `ls`.

Installez ensuite les dépendances PHP et construisez le front :

```bash
cd $APP
composer install --no-dev --optimize-autoloader --no-interaction
npm ci --include=dev --no-audit --no-fund
npm run build
```

Testée en conteneur : quelques secondes par commande, `node_modules/` occupe environ 310 Mo. Avec le Node.js 20.19.2 de Debian 13, `npm ci` affiche des avertissements `npm WARN EBADENGINE` (`pdfjs-dist`, `vitest` et `@axe-core/playwright` demandent Node 22, `vite-plugin-glsl` demande npm 10). Ils ne bloquent pas : le build réussit. `npm run build` affiche aussi un avertissement `[EVAL]` sur un fichier de htmx, sans conséquence.

Vérifiez :

```bash
ls $APP/vendor/autoload.php
ls $APP/public/build/.vite/manifest.json
```

Testée en conteneur. Le second fichier est le manifeste de Vite : sans lui, les pages s'affichent sans style (voir « Dépannage »).

### 3.3 Base de données

MariaDB est installée et écoute en local. Vérifiez qu'elle n'écoute pas sur Internet :

```bash
ss -tlnp | grep 3306        # attendu : 127.0.0.1:3306
```

Testée en conteneur : le paquet MariaDB de Debian 13 écoute sur `127.0.0.1` dès l'installation (`bind-address` dans `/etc/mysql/mariadb.conf.d/50-server.cnf`). La correction suivante n'est utile que si `ss` affiche `0.0.0.0:3306` ou `*:3306` :

```bash
printf '[mariadbd]\nbind-address = 127.0.0.1\n' > /etc/mysql/mariadb.conf.d/99-tekkos.cnf
systemctl restart mariadb
```

Créez la base et l'utilisateur applicatif. Le fichier `sql/schema.sql` crée la base `projetweb` et toutes les tables :

```bash
mariadb < $APP/sql/schema.sql
DB_PASS_NEW=$(openssl rand -hex 24)
mariadb -e "CREATE USER 'tekkos'@'localhost' IDENTIFIED BY '$DB_PASS_NEW'"
mariadb -e "GRANT SELECT, INSERT, UPDATE, DELETE ON projetweb.* TO 'tekkos'@'localhost'"
echo "$DB_PASS_NEW"
unset DB_PASS_NEW
```

Testée en conteneur : 8 tables créées dans `projetweb` (`ai_requests`, `api_tokens`, `chunks`, `documents`, `logs`, `pricing`, `purchases`, `users`). L'avant-dernière commande affiche le mot de passe une seule fois : copiez-le tout de suite dans un gestionnaire de mots de passe, vous le collerez dans `.env` à l'étape 3.4. Il est hexadécimal, donc sans caractère spécial.

L'utilisateur `tekkos` ne peut que lire et écrire des lignes dans `projetweb`. Il ne peut ni créer de table ni toucher une autre base (contrôle : `mariadb -e "SHOW GRANTS FOR 'tekkos'@'localhost'"`). Les changements de schéma se font à la main, en root, après sauvegarde.

### 3.4 Fichier `.env`

```bash
cd $APP
cp .env.example .env
chown root:www-data .env
chmod 640 .env
nano .env
```

Testée en partie en conteneur : le fichier y a été produit par un script, avec les mêmes droits (section 7) ; ces cinq commandes n'ont pas été lancées telles quelles. `.env` contient des secrets : il n'est jamais versionné, jamais copié dans un message ni dans un ticket. Seul `.env.example` (valeurs vides) est dans le dépôt.

Remplissez les variables suivantes. Les valeurs d'exemple ne sont pas secrètes ; les mots de passe et clés sont à remplacer par les vôtres.

| Variable | Rôle | Exemple |
|---|---|---|
| `APP_ENV` | `production` sur un serveur, `local` en développement | `production` |
| `APP_DEBUG` | doit être `false` en production : aucun message technique affiché | `false` |
| `APP_URL` | adresse publique, sans barre finale, utilisée dans les e-mails | `https://mon-domaine.example` |
| `SESSION_LIFETIME` | inactivité maximale avant déconnexion, en secondes | `7200` |
| `VITE_DEV_SERVER` | serveur Vite, développement seulement ; vide en production | (vide) |
| `DB_HOST` | serveur MariaDB | `localhost` |
| `DB_NAME` | nom de la base | `projetweb` |
| `DB_USER` | utilisateur applicatif créé à l'étape 3.3 | `tekkos` |
| `DB_PASS` | son mot de passe | `<mot-de-passe-de-la-base>` |
| `EMBED_PROVIDER` | fournisseur d'embeddings | `cohere` |
| `EMBED_API_URL` | adresse de l'API d'embeddings (format Cohere v2 attendu par `src/embed.php`) | `https://api.cohere.com/v2/embed` |
| `EMBED_API_KEY` | clé d'API Cohere | `<clé-cohere>` |
| `EMBED_MODEL` | modèle d'embeddings | `embed-multilingual-v3.0` |
| `EMBED_DIM` | dimension des vecteurs, égale à celle de la colonne `VECTOR(1024)` | `1024` |
| `RAG_TOP_K` | nombre de passages retrouvés par question | `5` |
| `RAG_MAX_DISTANCE` | seuil « introuvable » : distance cosinus maximale | `0.50` |
| `LLM_PROVIDER`, `LLM_API_URL`, `LLM_API_KEY`, `LLM_MODEL` | génération des réponses (voir section 6.2) | à compléter par Isa |
| `LLM_FALLBACK_PROVIDER`, `LLM_FALLBACK_API_URL`, `LLM_FALLBACK_API_KEY`, `LLM_FALLBACK_MODEL`, `LLM_TIMEOUT` | fournisseur de secours et délai en secondes | à compléter par Isa |
| `MAIL_HOST` | serveur SMTP | `127.0.0.1` |
| `MAIL_PORT` | port SMTP | `25` |
| `MAIL_USER`, `MAIL_PASS` | identifiants SMTP, vides avec postfix local | (vides) |
| `MAIL_ENCRYPTION` | vide, `tls` (STARTTLS) ou `ssl` (SMTPS) | (vide) |
| `MAIL_FROM` | adresse d'expédition | `no-reply@mon-domaine.example` |
| `MAIL_FROM_NAME` | nom d'expéditeur | `Tekkos` |

Règle de format : le fichier est lu par `parse_ini_file`. Une valeur qui contient `! ( ) ; # = & "` ou `$` se met entre guillemets doubles, sinon elle est coupée ou le fichier est refusé.

Vérifiez les droits et la connexion à la base (attendu : `-rw-r----- root www-data`, puis un nombre de comptes) :

```bash
ls -l $APP/.env
cd $APP && runuser -u www-data -- php -r 'require "src/db.php"; echo db()->query("SELECT COUNT(*) FROM users")->fetchColumn(), " comptes\n";'
```

Testée en conteneur : droits `-rw-r----- root www-data`, puis `0 comptes` sur une base neuve.

### 3.5 Dossier `storage/`

Les fichiers déposés par les utilisateurs et les compteurs anti-abus sont dans `storage/`. Apache (utilisateur `www-data`) doit pouvoir y écrire :

```bash
mkdir -p $APP/storage
chown -R www-data:www-data $APP/storage
chmod 770 $APP/storage
ls -ld $APP/storage          # attendu : drwxrwx--- www-data www-data
```

Testée en conteneur. Les fichiers déposés y arrivent ensuite en `www-data`, et `storage/ratelimit/` est créé au premier dépôt.

### 3.6 HTTPS (Let's Encrypt)

Le vhost de Tekkos (section 3.7) lit le certificat : il faut donc l'obtenir avant. Le domaine doit déjà pointer vers le serveur et le port 80 doit être joignable. Le site Apache par défaut doit encore être actif sur le port 80 à ce moment-là (c'est le cas après la section 3.1) :

```bash
certbot certonly --apache -d $DOMAIN
```

Non testée (pas de DNS ni d'accès depuis Internet en conteneur ; seule la présence du greffon `apache` de certbot a été vérifiée avec `certbot plugins`). Elle demande une adresse e-mail (alertes d'expiration) et l'acceptation des conditions. Notez le dossier affiché après `Certificate is saved at:` : c'est normalement `/etc/letsencrypt/live/$DOMAIN`.

Le renouvellement automatique se teste à la fin de la section 3.7, une fois le site actif.

### 3.7 Hôte virtuel Apache et réglages PHP

Les fichiers de référence sont `infra/apache/tekkos.conf` et `infra/php/99-tekkos.ini`. Le fichier Apache contient le nom de domaine en dur : le `sed` ci-dessous le remplace par `$DOMAIN` et pointe `TEKKOS_CERT_DIR` vers le certificat de la section 3.6.

```bash
cp $APP/infra/apache/tekkos.conf /etc/apache2/sites-available/tekkos.conf
sed -i "s/^Define TEKKOS_HOST .*/Define TEKKOS_HOST $DOMAIN/; s#^Define TEKKOS_CERT_DIR .*#Define TEKKOS_CERT_DIR /etc/letsencrypt/live/$DOMAIN#" /etc/apache2/sites-available/tekkos.conf
grep '^Define' /etc/apache2/sites-available/tekkos.conf
cp $APP/infra/php/99-tekkos.ini /etc/php/8.4/apache2/conf.d/99-tekkos.ini
a2dissite 000-default default-ssl
a2ensite tekkos
apache2ctl configtest
systemctl reload apache2
```

Testée en conteneur, sauf `systemctl` (remplacé par `service apache2 reload`). Le `grep` doit afficher votre domaine dans `TEKKOS_HOST` et `TEKKOS_CERT_DIR`. `a2dissite` répond `Site default-ssl already disabled` sur un serveur neuf : c'est normal. `apache2ctl configtest` doit finir par `Syntax OK` (le message `AH00558` est sans conséquence). Si `certbot certificates` montre un autre dossier que `/etc/letsencrypt/live/$DOMAIN` (par exemple un nom suffixé `-0001`), mettez ce dossier dans `TEKKOS_CERT_DIR`.

Ce que fait le vhost : sert uniquement `public/`, redirige HTTP vers HTTPS (301), transmet l'en-tête `Authorization` à PHP pour l'API, limite une requête à 15 Mio, désactive la compression du flux de chat et ajoute les en-têtes de sécurité. Le `php.ini` fixe 12M par fichier, 14M par requête, `display_errors = Off` et un cookie de session `Secure`.

Vérifiez :

```bash
apache2ctl -S
PHP_INI_SCAN_DIR=/etc/php/8.4/apache2/conf.d php -c /etc/php/8.4/apache2/php.ini -i \
  | grep -E '^(upload_max_filesize|post_max_size|display_errors|session.cookie_secure) '
```

Testée en conteneur. `apache2ctl -S` doit lister votre domaine sur `*:80` et sur `*:443`, et rien d'autre. Valeurs attendues ensuite : `12M`, `14M`, `Off`, `On`.

Testez enfin le renouvellement automatique du certificat :

```bash
certbot renew --dry-run     # doit finir par « Congratulations, all simulated renewals succeeded »
```

Non testée.

### 3.8 Premier compte administrateur

Le script `bin/create-user.php` ne s'exécute qu'en ligne de commande. Options : `--email` (obligatoire), `--first` (prénom), `--last` (nom), `--role` (`user` ou `admin`, `user` par défaut). Le mot de passe est demandé deux fois, sans écho.

```bash
cd $APP
runuser -u www-data -- php bin/create-user.php --email=admin@mon-domaine.example --first=Prénom --last=Nom --role=admin
```

Testée en conteneur, invite comprise (le mot de passe ne s'affiche pas pendant la saisie). Réponse attendue : `Compte créé : admin@mon-domaine.example (id 1, rôle admin).` Le compte est créé validé et actif, sans e-mail de confirmation. Relancer la commande avec la même adresse met à jour le mot de passe et le rôle (réponse `Compte mis à jour : …`).

Si le mot de passe est refusé, le script affiche la règle à respecter. Ne tapez jamais le mot de passe dans la commande : saisissez-le à l'invite.

### 3.9 Vérifications finales

Depuis votre machine (pas depuis le serveur), dans une copie du dépôt :

```bash
bash infra/checks/smoke.sh https://mon-domaine.example
```

Le script fait uniquement des requêtes en lecture. Il vérifie : redirection HTTP vers HTTPS en 301, page d'accueil en 200, trois en-têtes de sécurité, refus de `/.env`, `/.git/config`, `/composer.json`, `/src/db.php` et `/build/.vite/manifest.json`, API en 401 sans jeton, certificat valide plus de 20 jours. Chaque ligne affiche `OK` ou `ÉCHEC`. Attendu : « Tous les tests sont au vert. »

Testée en conteneur : 12 lignes `OK` sans jeton, 13 avec. Le script attend une adresse en `https://` sur le port 443 et un certificat reconnu : il ne convient pas à un certificat autosigné ni à un port non standard (voir section 7 pour l'adaptation faite en conteneur).

Pour tester aussi l'API avec un jeton : connectez-vous au site avec le compte administrateur, ouvrez la page « Jetons API », créez un jeton (la page demande votre mot de passe actuel ; le jeton ne s'affiche qu'une fois), puis :

```bash
bash infra/checks/smoke.sh https://mon-domaine.example <jeton>
```

Contrôle à la main :

1. Ouvrez `https://mon-domaine.example` : la page d'accueil s'affiche avec son style.
2. Connectez-vous avec le compte administrateur.
3. Déposez un petit fichier TXT : il doit passer à l'état prêt.
4. Posez une question sur ce fichier : la réponse cite sa source (nécessite les sections B et C configurées).
5. Créez un second compte par la page d'inscription : l'e-mail de validation doit arriver.

Points 1 à 4 testés en conteneur avec les fichiers de `tests/e2e/fixtures/` (TXT, PDF et DOCX acceptés, PNG refusé avec un message clair) et un faux serveur d'embeddings ; sans la fonction de génération de la partie C, la question renvoie les passages sources sans texte de réponse. Point 5 testé sans serveur d'envoi : le compte est créé non validé, la page affiche le message neutre et le journal d'erreurs Apache contient `échec d'envoi d'e-mail` avec la raison.

## 4. Mise à jour du site

Une fois le site installé, chaque mise à jour se fait avec `infra/deploy.sh`, en root, depuis le dossier du site :

```bash
cd /var/www/tekkos && bash infra/deploy.sh                 # déploie origin/main
cd /var/www/tekkos && bash infra/deploy.sh origin/front    # déploie une autre branche
```

Le script vérifie qu'aucune modification locale n'existe, avance le code en « avance rapide » seulement (jamais de fusion sur le serveur), lance `composer install --no-dev`, puis `npm ci` et `npm run build`, remet les droits de `storage/` et de `.env`, vérifie la configuration Apache et la recharge. Il est relançable sans risque. Il ne touche pas à la base : un changement de schéma se fait à la main, après sauvegarde.

Non testé en conteneur (le code y venait d'une archive sans dossier `.git`, et le script appelle `systemctl`) ; il sert aux déploiements du serveur de production.

Si le script prévient que `tekkos.conf` ou `99-tekkos.ini` a changé dans le dépôt, refaites la copie de la section 3.7 (y compris le `sed`), puis `apache2ctl configtest && systemctl reload apache2`.

Terminez par `bash infra/checks/smoke.sh https://mon-domaine.example [jeton]` depuis votre machine.

Pour sauvegarder la base avant un changement de schéma : `mariadb-dump projetweb > projetweb-$(date +%Y%m%d).sql` (non testée ; le fichier contient les données des utilisateurs, ne le versionnez pas).

## 5. Dépannage

| Symptôme | Cause probable | Solution |
|---|---|---|
| 403 sur toutes les pages | `public/index.php` absent (branche qui ne contient pas encore le site, voir section 3.2), droits du dossier, ou second site Apache avec le même nom | Vérifiez `ls $APP/public/index.php`. Vérifiez `apache2ctl -S` : un seul site doit répondre au domaine sur 443. Désactivez les sites par défaut (`a2dissite 000-default default-ssl`). |
| L'API répond 401 avec un bon jeton | L'en-tête `Authorization` est perdu sous `mod_php` | Vérifiez que la ligne `SetEnvIf Authorization "(.*)" HTTP_AUTHORIZATION=$1` est dans le vhost HTTPS et que `setenvif` est activé (`a2enmod setenvif`). Le test `smoke.sh` avec jeton le contrôle. |
| Dépôt de plus de 2 Mo refusé | Le `php.ini` de Tekkos n'est pas chargé : PHP garde ses limites par défaut | Vérifiez que `/etc/php/8.4/apache2/conf.d/99-tekkos.ini` existe, puis `systemctl reload apache2` et relisez les valeurs (section 3.7). La limite d'Apache est 15 Mio (`LimitRequestBody` du vhost). |
| E-mails de validation non reçus | `MAIL_*` incorrects, postfix arrêté, ou envoi sortant bloqué par l'hébergeur | Cherchez `échec d'envoi d'e-mail` dans `/var/log/apache2/tekkos-error.log` : la ligne donne la raison (par exemple `Connection refused` si rien n'écoute sur `MAIL_HOST:MAIL_PORT`). Puis `systemctl status postfix`, `mailq`, `journalctl -u 'postfix*' -n 30 --no-pager`. Si `mailq` montre `Connection timed out` vers le port 25, l'hébergeur bloque les envois directs : utilisez un relais SMTP et réglez `MAIL_HOST`, `MAIL_PORT`, `MAIL_USER`, `MAIL_PASS`, `MAIL_ENCRYPTION`. Regardez aussi les indésirables. |
| Page blanche ou erreur 500 | Erreur PHP, `.env` illisible, extension manquante | Le détail n'est jamais affiché (voulu). Lisez `tail -n 50 /var/log/apache2/tekkos-error.log`. Vérifiez `.env` (guillemets, droits `root:www-data 640`) et `php -m` (section 3.1). Ne mettez jamais `APP_DEBUG=true` en production. |
| Pages sans style, ou erreur « manifest Vite » | Le front n'a pas été construit | Lancez `cd $APP && npm ci --include=dev && npm run build`, puis vérifiez `ls public/build/.vite/manifest.json`. Contrôlez que `VITE_DEV_SERVER` est vide dans `.env`. |
| `npm run build` échoue | Node.js trop ancien | `node -v` doit afficher 20.19 ou plus. |
| Erreur à l'envoi d'un document (embeddings) | Clé Cohere absente ou fausse, fournisseur injoignable, mauvaise dimension | Vérifiez `EMBED_PROVIDER`, `EMBED_API_URL`, `EMBED_API_KEY`, `EMBED_MODEL=embed-multilingual-v3.0` et `EMBED_DIM=1024`. Testez la sortie du serveur : `curl -sI https://api.cohere.com` (non testée). Lisez le journal d'erreurs Apache. |
| Dépôt d'un gros fichier texte : erreur 500 après plusieurs dizaines de secondes | Mémoire PHP (`memory_limit = 256M`) épuisée pendant le calcul des embeddings. Constaté le 17/12/2026 avec un TXT de 10 Mo de texte brut (environ 12 000 passages) ; un TXT de 4 Mo passe | Le journal contient `Allowed memory size of 268435456 bytes exhausted` dans `src/embed.php`. Découpez le document en fichiers plus petits. Le fichier déposé reste dans `storage/` sans ligne en base. Correction attendue côté B (section 6.1). Un DOCX de 10 Mo fait surtout d'une image passe (testé). |
| Le renouvellement du certificat échoue | Un `webroot_path` du fichier `/etc/letsencrypt/renewal/<domaine>.conf` ne pointe pas vers `/var/www/tekkos/public` | Corrigez le chemin, puis `certbot renew --dry-run`. |

## 6. Sections des autres rôles

### 6.1 À compléter par Anna (partie B)

Ces éléments manquent et sont à décrire sans être devinés :

- le fonctionnement et le rôle de `RAG_TOP_K` pour l'utilisateur, et les limites de formats et de taille des documents (10 Mo annoncés par le `php.ini`) ;
- la procédure à suivre quand `sql/schema.sql` change : migration, sauvegarde, version du schéma. Pour l'instant, `schema.sql` ne sert qu'à une base neuve ;
- le test de l'API REST avec jeton au-delà du `smoke.sh` (exemples de requêtes `curl` sur `/api.php/documents`) ;
- la taille de texte réellement acceptée : au test du 17/12/2026 (section 7), un TXT de 10 Mo de texte brut épuise `memory_limit` dans `embed()` (erreur 500, fichier orphelin dans `storage/`), un TXT de 4 Mo passe. Les 10 Mo annoncés ne valent aujourd'hui que pour des fichiers peu riches en texte.

### 6.2 À compléter par Isa (partie C)

Ces éléments manquent et sont à décrire sans être devinés :

- le fournisseur de LLM retenu et les valeurs de `LLM_PROVIDER`, `LLM_API_URL`, `LLM_MODEL` (jamais la clé) ; le fournisseur de secours et `LLM_TIMEOUT` ;
- les données de départ de la table `pricing` (prix par modèle) : `sql/schema.sql` crée la table vide ;
- le crédit initial d'un compte neuf, les packs et l'abonnement du paiement simulé ;
- la génération des factures (PDF et XML) : dossier d'écriture dans `storage/`, droits nécessaires ;
- les quotas et limites par utilisateur, et où lire les journaux et les statistiques.

## 7. Compte rendu de test sur machine neuve

Chaque blocage est corrigé dans la notice, puis noté ici.

### 7.1 Test en conteneur Debian 13 (17/12/2026)

Premier passage, fait dans un conteneur jetable pour corriger la notice avant le test sur une vraie machine (7.2). Les numéros de section sont ceux de la notice corrigée.

| Champ | Valeur |
|---|---|
| Date | 17/12/2026 |
| Testeur | session Claude Code du rôle A, sans intervention humaine |
| Machine | conteneur Docker `debian:trixie` (arm64) jetable sur le poste de développement ; ports 443 et 80 publiés sur `127.0.0.1:8443` et `127.0.0.1:8088` |
| Version de Debian (`cat /etc/debian_version`) | 13.8 |
| Nom de domaine utilisé | `tekkos.test`, fictif : déclaré dans `/etc/hosts` du conteneur, certificat autosigné |
| Code installé | commit `527b264` de la branche `front` |
| Durée totale | environ 10 minutes d'exécution, dont 1 min 30 pour `apt install` (795 paquets) ; une personne qui lit la notice mettra plus longtemps |
| Section où le testeur s'est bloqué | aucune après correction ; avec l'ancienne notice, 3.3 (`main` ne contenait pas `sql/schema.sql`) |
| Résultat de `smoke.sh` | « Tous les tests sont au vert » : 12 `OK` sans jeton, 13 `OK` avec un jeton |

Versions obtenues avec les paquets de Debian 13 :

| Logiciel | Version |
|---|---|
| PHP (CLI et `mod_php`) | 8.4.29 |
| MariaDB | 11.8.9 |
| Apache | 2.4.72 |
| Node.js | 20.19.2 |
| npm | 9.2.0 |
| Composer | 2.8.8 |
| certbot | 4.0.0 |
| git | 2.47.3 |

Adaptations propres au conteneur (à ne pas reproduire sur un serveur) :

- pas de systemd : `systemctl` remplacé par `service apache2 start|reload` et `service mariadb start`. Dans l'image Docker, Apache et MariaDB ne démarrent pas seuls à l'installation ; sur un serveur, si ;
- `apt install` lancé avec `DEBIAN_FRONTEND=noninteractive` (pas de terminal) ;
- code : `git clone` du dépôt public testé à part (il réussit). L'installation a utilisé une archive de la branche `front` (`git archive HEAD`) extraite dans `/var/www/tekkos`, car `main` ne contenait pas encore le site. Sans dossier `.git`, `infra/deploy.sh` n'était pas testable ;
- `.env` : produit par `infra/dev/entrypoint.sh` à partir de variables d'environnement, avec les mêmes droits `root:www-data 640`, au lieu de `cp` puis `nano` (l'outil de test n'édite pas de fichier `.env`). Valeurs de test : `APP_ENV=production`, `APP_DEBUG=false`, faux serveur d'embeddings du dépôt lancé dans le conteneur (`php -S 127.0.0.1:8000 infra/dev/fake-embed/index.php`, `EMBED_API_KEY=fake`), variables `LLM_*` vides, SMTP vers un port fermé ;
- HTTPS : certificat autosigné pour `tekkos.test` dans `/etc/ssl/tekkos-test/`, `TEKKOS_CERT_DIR` changé après le `sed` de la section 3.7 ;
- `smoke.sh` lancé dans le conteneur, avec `tekkos.test` dans `/etc/hosts` et le certificat autosigné ajouté aux autorités (`update-ca-certificates`), car le script vérifie le certificat et n'accepte pas de port. Les contrôles depuis l'hôte ont été faits avec `curl -k --resolve` ;
- mot de passe de l'administrateur passé par la variable `TEKKOS_NEW_PASSWORD` ; l'invite sans écho a aussi été testée dans un pseudo-terminal.

Vérifications faites et résultats :

- `smoke.sh` : tout au vert, avec et sans jeton ;
- depuis l'hôte : accueil en 200, CSS et JavaScript du build servis en 200 ; en-tête `Content-Security-Policy` présent (`default-src 'self'`, `frame-ancestors 'none'`…), plus `X-Frame-Options: DENY`, `Permissions-Policy` et cookie de session `secure; HttpOnly; SameSite=Lax` ; page inconnue en 404 avec la page de l'application ; `/.git/HEAD` en 403, `/vendor/autoload.php` et `/storage/` en 404 ; HTTP redirigé en 301 vers HTTPS ;
- connexion de l'administrateur : 303 vers `/dashboard.php` ;
- dépôts (fichiers de `tests/e2e/fixtures/`) : TXT par le formulaire de `/documents.php` (303), PDF et DOCX par `/upload.php` (201), PNG refusé (422, « Format non pris en charge. Formats acceptés : TXT, PDF (texte) et DOCX. ») ;
- question « Quel est le délai de remboursement ? » : `/chat_stream.php` envoie `retrieval` (5 passages, source `procedure-remboursement`, meilleure distance 0,44) puis `done` ; le repli sans JavaScript `/chat.php` répond 200 et cite la source. Pas de texte de réponse : la fonction de génération de la partie C n'est pas dans le code testé ;
- jeton API créé par `/tokens.php`, puis `GET /api.php/documents` avec le jeton : 200 ;
- inscription d'un second compte : compte créé non validé, message neutre, échec d'envoi journalisé ;
- limites de taille : DOCX de 10 425 635 octets (texte court et image) accepté (201) ; fichier de 11 Mo refusé (413, « Ce fichier dépasse 10 Mo. ») ; 16 Mo refusé (413). TXT de texte brut : 1, 2 et 4 Mo acceptés (4 Mo : 5 362 passages en 9 s avec le faux serveur) ; **10 Mo : erreur 500 après 42 s**, mémoire PHP épuisée dans `src/embed.php`, fichier orphelin laissé dans `storage/` (section 5 et 6.1).

Écarts constatés :

| Section | Écart ou blocage | Correction apportée à la notice |
|---|---|---|
| 3.1 | `curl` (la commande) n'est pas installé par la liste, alors que la section 5 s'en sert ; `nano` absent d'une image minimale | `curl` et `nano` ajoutés à `apt install` |
| 3.1 | `a2enmod` demande un `restart` d'Apache ; la notice faisait `reload` | `systemctl restart apache2` |
| 3.2 et 3.3 | la section Base demandait le code de la section suivante : suivie dans l'ordre, la notice faisait lancer `git clone` deux fois (`fatal: destination path ... already exists`) | sections Code et Base permutées |
| 3.2 | `main` ne contenait que `README.md` : `mariadb < $APP/sql/schema.sql` échouait (fichier absent) et le site aurait répondu 403 | `ls` de contrôle après le clone et consigne pour changer de branche |
| 3.2 | avertissements `npm WARN EBADENGINE` (Node 20.19.2 et npm 9.2.0 de Debian) et `[EVAL]` au build | signalés comme sans conséquence |
| 3.6 et 3.7 | la section vhost renvoyait vers la section HTTPS suivante, puis demandait de revenir | sections HTTPS et vhost permutées ; `grep '^Define'` ajouté pour contrôler le `sed` |
| 3.7 | `a2dissite default-ssl` répond `already disabled` (la notice annonçait une erreur) ; message `AH00558` sans explication | textes précisés |
| 3.9 | la création d'un jeton API demande le mot de passe actuel, la notice ne le disait pas | précisé |
| 1 et 3.4 | renvoi vers une « section 9 » qui n'existe pas pour les variables du LLM | renvoi vers la section 6.2 |
| 5 | erreur 500 au dépôt d'un TXT de 10 Mo (mémoire), cas absent du dépannage | ligne ajoutée ; point ajouté à la section 6.1 pour la partie B |

Ce qui n'a pas pu être testé :

- obtention et renouvellement réels du certificat par certbot, DNS, accès depuis Internet ;
- systemd : `systemctl reload` et `restart`, démarrage des services au boot ;
- postfix et l'envoi réel d'e-mails (validation de compte, mot de passe oublié) ;
- l'édition de `.env` à la main avec `nano` ;
- Cohere réel (remplacé par le faux serveur d'embeddings) et le LLM (aucune fonction de génération de la partie C dans le code testé) ;
- `infra/deploy.sh` et la sauvegarde `mariadb-dump` (section 4) ;
- un serveur x86_64 : le conteneur était en arm64 ; les paquets Debian ont en principe les mêmes versions sur les deux architectures, ce qui n'a pas été vérifié.

### 7.2 Test sur une machine réelle (à faire)

À remplir par la personne qui suit cette notice sans aide, sur un Debian 13 vierge (VM ou VPS), avec un nom de domaine.

| Champ | Valeur |
|---|---|
| Date | |
| Testeur | |
| Machine (hébergeur, offre, mémoire, disque) | |
| Version de Debian (`cat /etc/debian_version`) | |
| Nom de domaine utilisé | |
| Durée totale | |
| Section où le testeur s'est bloqué | |
| Résultat de `smoke.sh` | |

Écarts constatés :

| Section | Écart ou blocage | Correction apportée à la notice |
|---|---|---|
| | | |
