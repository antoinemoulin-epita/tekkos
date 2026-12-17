# Notice d'installation de Tekkos

Cette notice explique comment installer Tekkos sur un serveur Debian 13 neuf, puis comment le mettre à jour. Elle vise une personne qui ne connaît pas le projet.

État des tests : les commandes viennent de `infra/MIGRATION-SERVEUR.md`, utilisée sur le serveur de production, et des fichiers du dépôt. **Le déroulé complet sur une machine neuve n'a pas encore été fait** : voir la section « Compte rendu de test sur machine neuve » en fin de document. Les commandes sont donc marquées « non testée sur machine neuve » tant que ce compte rendu est vide.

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
- une clé d'API Cohere (embeddings) et les informations du fournisseur de LLM (voir la section 9).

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
  mariadb-server certbot python3-certbot-apache
a2enmod ssl headers rewrite setenvif
systemctl reload apache2
```

Non testée sur machine neuve. Debian 13 fournit PHP 8.4, MariaDB 11.8 et Node.js 20.19. `fileinfo` fait partie de `php8.4-common`, installé avec PHP.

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

Si `node -v` affiche moins de 20.19, Vite ne se lance pas. Installez alors une version de Node.js plus récente avant de continuer.

Pour les e-mails (validation de compte, mot de passe oublié), installez aussi un serveur d'envoi. Le cas simple, postfix local :

```bash
apt install -y postfix mailutils
# Écran de configuration : « Site Internet », nom de courrier : mon-domaine.example
postconf -e 'inet_interfaces = loopback-only'
postconf -e "myhostname = $DOMAIN"
systemctl restart postfix
```

Non testée sur machine neuve. `loopback-only` n'accepte que les messages du serveur lui-même.

### 3.2 Base de données

MariaDB est installée et écoute en local. Vérifiez qu'elle n'écoute pas sur Internet :

```bash
ss -tlnp | grep 3306        # attendu : 127.0.0.1:3306
```

Si elle écoute sur toutes les adresses :

```bash
printf '[mariadbd]\nbind-address = 127.0.0.1\n' > /etc/mysql/mariadb.conf.d/99-tekkos.cnf
systemctl restart mariadb
```

Récupérez le code (section 3.3, première commande), puis créez la base et l'utilisateur applicatif. Le fichier `sql/schema.sql` crée la base `projetweb` et toutes les tables :

```bash
mariadb < $APP/sql/schema.sql
DB_PASS_NEW=$(openssl rand -hex 24)
mariadb -e "CREATE USER 'tekkos'@'localhost' IDENTIFIED BY '$DB_PASS_NEW'"
mariadb -e "GRANT SELECT, INSERT, UPDATE, DELETE ON projetweb.* TO 'tekkos'@'localhost'"
echo "$DB_PASS_NEW"
unset DB_PASS_NEW
```

Non testée sur machine neuve. La dernière commande affiche le mot de passe une seule fois : copiez-le tout de suite dans un gestionnaire de mots de passe, vous le collerez dans `.env` à l'étape 3.4. Il est hexadécimal, donc sans caractère spécial.

L'utilisateur `tekkos` ne peut que lire et écrire des lignes dans `projetweb`. Il ne peut ni créer de table ni toucher une autre base. Les changements de schéma se font à la main, en root, après sauvegarde.

### 3.3 Code

```bash
git clone https://github.com/antoinemoulin-epita/tekkos.git $APP
cd $APP
git switch main
composer install --no-dev --optimize-autoloader --no-interaction
npm ci --include=dev --no-audit --no-fund
npm run build
```

Non testée sur machine neuve. Le dépôt est public : aucune clé n'est nécessaire pour le lire. Si la branche à installer n'est pas `main`, remplacez `main` dans `git switch`.

Vérifiez :

```bash
ls $APP/vendor/autoload.php
ls $APP/public/build/.vite/manifest.json
```

Le second fichier est le manifeste de Vite : sans lui, les pages s'affichent sans style (voir « Dépannage »).

### 3.4 Fichier `.env`

```bash
cd $APP
cp .env.example .env
chown root:www-data .env
chmod 640 .env
nano .env
```

Non testée sur machine neuve. `.env` contient des secrets : il n'est jamais versionné, jamais copié dans un message ni dans un ticket. Seul `.env.example` (valeurs vides) est dans le dépôt.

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
| `DB_USER` | utilisateur applicatif créé à l'étape 3.2 | `tekkos` |
| `DB_PASS` | son mot de passe | `<mot-de-passe-de-la-base>` |
| `EMBED_PROVIDER` | fournisseur d'embeddings | `cohere` |
| `EMBED_API_URL` | adresse de l'API d'embeddings | `<adresse indiquée par Anna>` |
| `EMBED_API_KEY` | clé d'API Cohere | `<clé-cohere>` |
| `EMBED_MODEL` | modèle d'embeddings | `embed-multilingual-v3.0` |
| `EMBED_DIM` | dimension des vecteurs, égale à celle de la colonne `VECTOR(1024)` | `1024` |
| `RAG_TOP_K` | nombre de passages retrouvés par question | `5` |
| `RAG_MAX_DISTANCE` | seuil « introuvable » : distance cosinus maximale | `0.50` |
| `LLM_PROVIDER`, `LLM_API_URL`, `LLM_API_KEY`, `LLM_MODEL` | génération des réponses (voir section 9) | à compléter par Isa |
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

### 3.5 Dossier `storage/`

Les fichiers déposés par les utilisateurs et les compteurs anti-abus sont dans `storage/`. Apache (utilisateur `www-data`) doit pouvoir y écrire :

```bash
mkdir -p $APP/storage
chown -R www-data:www-data $APP/storage
chmod 770 $APP/storage
ls -ld $APP/storage          # attendu : drwxrwx--- www-data www-data
```

Non testée sur machine neuve.

### 3.6 Hôte virtuel Apache et réglages PHP

Les fichiers de référence sont `infra/apache/tekkos.conf` et `infra/php/99-tekkos.ini`. Le fichier Apache contient le nom de domaine en dur, il faut l'adapter avant de l'activer. Il lit aussi le certificat Let's Encrypt : obtenez donc le certificat d'abord (section 3.7), puis revenez ici.

Après la section 3.7 :

```bash
cp $APP/infra/apache/tekkos.conf /etc/apache2/sites-available/tekkos.conf
sed -i "s/^Define TEKKOS_HOST .*/Define TEKKOS_HOST $DOMAIN/; s#^Define TEKKOS_CERT_DIR .*#Define TEKKOS_CERT_DIR /etc/letsencrypt/live/$DOMAIN#" /etc/apache2/sites-available/tekkos.conf
cp $APP/infra/php/99-tekkos.ini /etc/php/8.4/apache2/conf.d/99-tekkos.ini
a2dissite 000-default default-ssl
a2ensite tekkos
apache2ctl configtest
systemctl reload apache2
```

Non testée sur machine neuve (le `sed` est nouveau, le reste vient de la migration de production). `a2dissite` sur un site absent affiche une erreur sans conséquence. Si `certbot certificates` montre un autre dossier que `/etc/letsencrypt/live/$DOMAIN` (par exemple un nom suffixé `-0001`), mettez ce dossier dans `TEKKOS_CERT_DIR`.

Ce que fait le vhost : sert uniquement `public/`, redirige HTTP vers HTTPS (301), transmet l'en-tête `Authorization` à PHP pour l'API, limite une requête à 15 Mio, désactive la compression du flux de chat et ajoute les en-têtes de sécurité. Le `php.ini` fixe 12M par fichier, 14M par requête, `display_errors = Off` et un cookie de session `Secure`.

Vérifiez :

```bash
apache2ctl -S
PHP_INI_SCAN_DIR=/etc/php/8.4/apache2/conf.d php -c /etc/php/8.4/apache2/php.ini -i \
  | grep -E '^(upload_max_filesize|post_max_size|display_errors|session.cookie_secure) '
```

Valeurs attendues : `12M`, `14M`, `Off`, `On`.

### 3.7 HTTPS (Let's Encrypt)

Le domaine doit déjà pointer vers le serveur et le port 80 doit être joignable. Le site Apache par défaut doit encore être actif sur le port 80 à ce moment-là. Obtenez le certificat avant d'activer `tekkos.conf` :

```bash
certbot certonly --apache -d $DOMAIN
```

Non testée sur machine neuve. Elle demande une adresse e-mail (alertes d'expiration) et l'acceptation des conditions. Puis faites la section 3.6.

Testez le renouvellement automatique, une fois le site actif :

```bash
certbot renew --dry-run     # doit finir par « Congratulations, all simulated renewals succeeded »
```

### 3.8 Premier compte administrateur

Le script `bin/create-user.php` ne s'exécute qu'en ligne de commande. Options : `--email` (obligatoire), `--first` (prénom), `--last` (nom), `--role` (`user` ou `admin`, `user` par défaut). Le mot de passe est demandé deux fois, sans écho.

```bash
cd $APP
runuser -u www-data -- php bin/create-user.php --email=admin@mon-domaine.example --first=Prénom --last=Nom --role=admin
```

Non testée sur machine neuve (le script a été testé en local avec Docker). Réponse attendue : `Compte créé : admin@mon-domaine.example (id 1, rôle admin).` Le compte est créé validé et actif, sans e-mail de confirmation. Relancer la commande avec la même adresse met à jour le mot de passe et le rôle.

Si le mot de passe est refusé, le script affiche la règle à respecter. Ne tapez jamais le mot de passe dans la commande : saisissez-le à l'invite.

### 3.9 Vérifications finales

Depuis votre machine (pas depuis le serveur), dans une copie du dépôt :

```bash
bash infra/checks/smoke.sh https://mon-domaine.example
```

Le script fait uniquement des requêtes en lecture. Il vérifie : redirection HTTP vers HTTPS en 301, page d'accueil en 200, trois en-têtes de sécurité, refus de `/.env`, `/.git/config`, `/composer.json`, `/src/db.php` et `/build/.vite/manifest.json`, API en 401 sans jeton, certificat valide plus de 20 jours. Chaque ligne affiche `OK` ou `ÉCHEC`. Attendu : « Tous les tests sont au vert. »

Pour tester aussi l'API avec un jeton : connectez-vous au site avec le compte administrateur, ouvrez la page « Jetons API », créez un jeton (il ne s'affiche qu'une fois), puis :

```bash
bash infra/checks/smoke.sh https://mon-domaine.example <jeton>
```

Contrôle à la main :

1. Ouvrez `https://mon-domaine.example` : la page d'accueil s'affiche avec son style.
2. Connectez-vous avec le compte administrateur.
3. Déposez un petit fichier TXT : il doit passer à l'état prêt.
4. Posez une question sur ce fichier : la réponse cite sa source (nécessite les sections B et C configurées).
5. Créez un second compte par la page d'inscription : l'e-mail de validation doit arriver.

## 4. Mise à jour du site

Une fois le site installé, chaque mise à jour se fait avec `infra/deploy.sh`, en root, depuis le dossier du site :

```bash
cd /var/www/tekkos && bash infra/deploy.sh                 # déploie origin/main
cd /var/www/tekkos && bash infra/deploy.sh origin/front    # déploie une autre branche
```

Le script vérifie qu'aucune modification locale n'existe, avance le code en « avance rapide » seulement (jamais de fusion sur le serveur), lance `composer install --no-dev`, puis `npm ci` et `npm run build`, remet les droits de `storage/` et de `.env`, vérifie la configuration Apache et la recharge. Il est relançable sans risque. Il ne touche pas à la base : un changement de schéma se fait à la main, après sauvegarde.

Si le script prévient que `tekkos.conf` ou `99-tekkos.ini` a changé dans le dépôt, refaites la copie de la section 3.6 (y compris le `sed`), puis `apache2ctl configtest && systemctl reload apache2`.

Terminez par `bash infra/checks/smoke.sh https://mon-domaine.example [jeton]` depuis votre machine.

Pour sauvegarder la base avant un changement de schéma : `mariadb-dump projetweb > projetweb-$(date +%Y%m%d).sql` (non testée sur machine neuve ; le fichier contient les données des utilisateurs, ne le versionnez pas).

## 5. Dépannage

| Symptôme | Cause probable | Solution |
|---|---|---|
| 403 sur toutes les pages | `public/index.php` absent (mauvaise branche), droits du dossier, ou second site Apache avec le même nom | Vérifiez `ls $APP/public/index.php`. Vérifiez `apache2ctl -S` : un seul site doit répondre au domaine sur 443. Désactivez les sites par défaut (`a2dissite 000-default default-ssl`). |
| L'API répond 401 avec un bon jeton | L'en-tête `Authorization` est perdu sous `mod_php` | Vérifiez que la ligne `SetEnvIf Authorization "(.*)" HTTP_AUTHORIZATION=$1` est dans le vhost HTTPS et que `setenvif` est activé (`a2enmod setenvif`). Le test `smoke.sh` avec jeton le contrôle. |
| Dépôt de plus de 2 Mo refusé | Le `php.ini` de Tekkos n'est pas chargé : PHP garde ses limites par défaut | Vérifiez que `/etc/php/8.4/apache2/conf.d/99-tekkos.ini` existe, puis `systemctl reload apache2` et relisez les valeurs (section 3.6). La limite d'Apache est 15 Mio (`LimitRequestBody` du vhost). |
| E-mails de validation non reçus | `MAIL_*` incorrects, postfix arrêté, ou envoi sortant bloqué par l'hébergeur | `systemctl status postfix`, `mailq`, `journalctl -u 'postfix*' -n 30 --no-pager`. Si `mailq` montre `Connection timed out` vers le port 25, l'hébergeur bloque les envois directs : utilisez un relais SMTP et réglez `MAIL_HOST`, `MAIL_PORT`, `MAIL_USER`, `MAIL_PASS`, `MAIL_ENCRYPTION`. Regardez aussi les indésirables. |
| Page blanche ou erreur 500 | Erreur PHP, `.env` illisible, extension manquante | Le détail n'est jamais affiché (voulu). Lisez `tail -n 50 /var/log/apache2/tekkos-error.log`. Vérifiez `.env` (guillemets, droits `root:www-data 640`) et `php -m` (section 3.1). Ne mettez jamais `APP_DEBUG=true` en production. |
| Pages sans style, ou erreur « manifest Vite » | Le front n'a pas été construit | Lancez `cd $APP && npm ci --include=dev && npm run build`, puis vérifiez `ls public/build/.vite/manifest.json`. Contrôlez que `VITE_DEV_SERVER` est vide dans `.env`. |
| `npm run build` échoue | Node.js trop ancien | `node -v` doit afficher 20.19 ou plus. |
| Erreur à l'envoi d'un document (embeddings) | Clé Cohere absente ou fausse, fournisseur injoignable, mauvaise dimension | Vérifiez `EMBED_PROVIDER`, `EMBED_API_URL`, `EMBED_API_KEY`, `EMBED_MODEL=embed-multilingual-v3.0` et `EMBED_DIM=1024`. Testez la sortie du serveur : `curl -sI https://api.cohere.com` (non testée). Lisez le journal d'erreurs Apache. |
| Le renouvellement du certificat échoue | Un `webroot_path` du fichier `/etc/letsencrypt/renewal/<domaine>.conf` ne pointe pas vers `/var/www/tekkos/public` | Corrigez le chemin, puis `certbot renew --dry-run`. |

## 6. Sections des autres rôles

### 6.1 À compléter par Anna (partie B)

Ces éléments manquent et sont à décrire sans être devinés :

- le détail de `EMBED_API_URL` pour Cohere (adresse exacte de l'API, version) ;
- le fonctionnement et le rôle de `RAG_TOP_K` pour l'utilisateur, et les limites de formats et de taille des documents (10 Mo annoncés par le `php.ini`) ;
- la procédure à suivre quand `sql/schema.sql` change : migration, sauvegarde, version du schéma. Pour l'instant, `schema.sql` ne sert qu'à une base neuve ;
- le test de l'API REST avec jeton au-delà du `smoke.sh` (exemples de requêtes `curl` sur `/api.php/documents`).

### 6.2 À compléter par Isa (partie C)

Ces éléments manquent et sont à décrire sans être devinés :

- le fournisseur de LLM retenu et les valeurs de `LLM_PROVIDER`, `LLM_API_URL`, `LLM_MODEL` (jamais la clé) ; le fournisseur de secours et `LLM_TIMEOUT` ;
- les données de départ de la table `pricing` (prix par modèle) : `sql/schema.sql` crée la table vide ;
- le crédit initial d'un compte neuf, les packs et l'abonnement du paiement simulé ;
- la génération des factures (PDF et XML) : dossier d'écriture dans `storage/`, droits nécessaires ;
- les quotas et limites par utilisateur, et où lire les journaux et les statistiques.

## 7. Compte rendu de test sur machine neuve

À remplir par la personne qui suit cette notice sans aide, sur un Debian 13 vierge. Chaque blocage est corrigé dans la notice, puis noté ici.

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
