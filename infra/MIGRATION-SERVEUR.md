# Migration du serveur de production

Procédure pas à pas pour servir Tekkos depuis `/var/www/tekkos` en HTTPS, sur le VPS Debian 13 `antoine.moulin.13h37.io`. Elle est exécutée **par Antoine**, en root, dans une session SSH. Claude ne se connecte jamais au serveur.

Règles pour toute la procédure :

- **Lis le document en entier avant la première commande.**
- Garde **une session SSH ouverte du début à la fin** ; ouvre-en une seconde pour les tests.
- **La base `projetweb` contient des données (Alice, Bruno) : aucune étape ne la recrée, ne la vide ni ne la migre.** La seule écriture prévue est la création d'un utilisateur MariaDB (étape f).
- Chaque étape donne : la commande, ce qu'elle fait, comment vérifier, comment revenir en arrière. Si une vérification échoue, arrête-toi et reviens en arrière avant d'aller plus loin.
- Note au fur et à mesure ce que tu observes (chemins, noms de sites, versions) : certaines étapes en dépendent.

Ordre conseillé : a, b, c, d, e, f, puis j (premier contrôle), puis g, i, h (facultatif), et j de nouveau à la fin.

Variables utilisées dans les commandes (à taper une fois au début de la session) :

```bash
DOMAIN=antoine.moulin.13h37.io
APP=/var/www/tekkos
STAMP=$(date +%Y%m%d-%H%M)
```

---

## a. État des lieux (lecture seule)

```bash
cat /etc/debian_version
apache2ctl -S
apache2ctl -M | sort
ls -l /etc/apache2/sites-enabled/ /etc/apache2/conf-enabled/
grep -RniE '^\s*(DocumentRoot|Header|ServerTokens)' /etc/apache2/sites-enabled/ /etc/apache2/conf-enabled/ /etc/apache2/apache2.conf
certbot certificates
ls /etc/letsencrypt/renewal/ && cat /etc/letsencrypt/renewal/$DOMAIN.conf
systemctl list-timers | grep -i certbot
php -v && php -m
mariadb --version
node -v; npm -v; composer --version
ls -la /root/tekkos
git -C /root/tekkos status --short && git -C /root/tekkos log --oneline -5
ls -la /root/tekkos/storage
mariadb -e 'SELECT id, email, role, is_verified FROM projetweb.users'
ss -tlnp
```

**Ce que ça fait** : rien n'est modifié. Tu relèves l'existant.

**Ce qu'il faut noter** :

- le fichier de site qui sert le domaine sur 443 (souvent `000-default-le-ssl.conf` ou `default-ssl.conf`) et son `DocumentRoot` (le 17/12, la prod servait la page par défaut d'Apache, donc probablement `/var/www/html`) ;
- les en-têtes posés en dehors des sites (le 17/12, la prod envoyait une `Content-Security-Policy`, `X-Frame-Options`, `Permissions-Policy` et un HSTS `includeSubDomains`) : note le fichier qui les pose, l'étape e s'en occupe ;
- le chemin du certificat (`Certificate Path`), sa date d'expiration (17/01/2027 au 17/12) et, dans le fichier de renouvellement, la ligne `authenticator` (`apache`, `webroot` ou `standalone`) et l'éventuel `webroot_path` ;
- la présence de `/root/tekkos/.env` et le contenu de `/root/tekkos/storage/` ;
- qui écoute sur 3306 (`ss -tlnp`) : `127.0.0.1:3306` est bien, `0.0.0.0:3306` ou `*:3306` est à corriger (étape f) ;
- le port de SSH (22 normalement) pour le pare-feu (étape g).

**Vérifier** : les comptes Alice et Bruno apparaissent dans la dernière requête SQL.

**Revenir en arrière** : rien à défaire.

---

## b. Sauvegardes

```bash
mkdir -p ~/sauvegardes && chmod 700 ~/sauvegardes
mariadb-dump --single-transaction --hex-blob --routines --triggers projetweb > ~/sauvegardes/projetweb-$STAMP.sql
tar -czf ~/sauvegardes/root-tekkos-$STAMP.tar.gz -C /root tekkos
tar -czf ~/sauvegardes/etc-apache2-$STAMP.tar.gz -C /etc apache2
tar -czf ~/sauvegardes/etc-php-$STAMP.tar.gz -C /etc php
tar -czf ~/sauvegardes/etc-letsencrypt-$STAMP.tar.gz -C /etc letsencrypt
chmod 600 ~/sauvegardes/*
ls -lh ~/sauvegardes
```

**Ce que ça fait** : copie de la base (sans la modifier), du dépôt actuel avec son `.env` et ses fichiers déposés, et des configurations Apache, PHP et Let's Encrypt. Le dossier n'est lisible que par root (il contient des secrets).

**Vérifier** :

```bash
tail -n 1 ~/sauvegardes/projetweb-$STAMP.sql          # doit afficher « -- Dump completed on … »
grep -c 'CREATE TABLE' ~/sauvegardes/projetweb-$STAMP.sql   # 8 tables attendues
tar -tzf ~/sauvegardes/root-tekkos-$STAMP.tar.gz | head
```

Copie aussi ces fichiers hors du serveur, depuis ta machine (`scp root@$DOMAIN:sauvegardes/* .`), avant de continuer.

**Revenir en arrière** (seulement en cas de catastrophe, jamais par réflexe) :

- base : `mariadb projetweb < ~/sauvegardes/projetweb-<STAMP>.sql` (remplace les tables par leur copie) ;
- configuration : `tar -xzf ~/sauvegardes/etc-apache2-<STAMP>.tar.gz -C /etc && systemctl reload apache2` (même principe pour php et letsencrypt).

---

## c. Paquets

```bash
apt update
apt install -y apache2 libapache2-mod-php8.4 php8.4-cli php8.4-mysql php8.4-mbstring \
  php8.4-xml php8.4-zip php8.4-curl php8.4-intl composer nodejs npm git unzip \
  certbot python3-certbot-apache
a2enmod ssl headers rewrite setenvif
systemctl reload apache2
```

**Ce que ça fait** : installe ce qui manque (les paquets déjà présents sont laissés tels quels) et active les modules Apache dont le vhost a besoin. `fileinfo` fait partie de `php8.4-common`, installé avec PHP. L'installation peut redémarrer Apache quelques secondes.

**Vérifier** :

```bash
php -m | grep -iE '^(pdo_mysql|mbstring|xml|zip|curl|intl|fileinfo)$'   # 7 lignes
apache2ctl -M | grep -E 'ssl|headers|rewrite|setenvif|php'               # 5 modules
node -v     # 20.19 au minimum (Debian 13 fournit Node 20.19)
composer --version
certbot --version
```

Si `node -v` est inférieur à 20.19, ne lance pas `deploy.sh` avec un `package.json` : préviens Claude, il faudra une autre source pour Node.

**Revenir en arrière** : `a2dismod <module> && systemctl reload apache2` pour un module ; `apt remove <paquet>` pour un paquet (rarement utile).

---

## d. Code dans /var/www/tekkos

```bash
git clone https://github.com/antoinemoulin-epita/tekkos.git $APP
cd $APP
git switch front            # tant que le travail n'est pas fusionné dans main
```

**Ce que ça fait** : un clone propre depuis GitHub (le dépôt est public, aucune clé n'est nécessaire pour lire). On ne copie pas `/root/tekkos` : le serveur suit le dépôt, rien d'autre.

Puis le `.env` et les fichiers déposés :

```bash
cp /root/tekkos/.env $APP/.env
cp -a /root/tekkos/storage/. $APP/storage/
chown root:www-data $APP/.env && chmod 640 $APP/.env
chown -R www-data:www-data $APP/storage && chmod 770 $APP/storage
nano $APP/.env
```

Dans `nano`, garde les lignes existantes d'Anna et ajoute ce qui manque (liste complète dans `.env.example`) :

```ini
EMBED_PROVIDER=cohere
RAG_TOP_K=5
RAG_MAX_DISTANCE=0.50
APP_ENV=production
APP_DEBUG=false
APP_URL=https://antoine.moulin.13h37.io
SESSION_LIFETIME=7200
VITE_DEV_SERVER=
; MAIL_* : étape i ; LLM_* : valeurs données par Isa
```

Une valeur qui contient des caractères spéciaux (`! ( ) ; # = & "` ou `$`) se met entre guillemets doubles, sinon `parse_ini_file` la coupe ou refuse le fichier.

Ensuite, première exécution du déploiement (dépendances Composer, build du front, droits) :

```bash
cd $APP && bash infra/deploy.sh origin/front
```

**Vérifier** :

```bash
ls -l $APP/.env                 # -rw-r----- root www-data
ls -ld $APP/storage             # drwxrwx--- www-data www-data
ls $APP/vendor/autoload.php
cd $APP && runuser -u www-data -- php -r 'require "src/db.php"; echo db()->query("SELECT COUNT(*) FROM users")->fetchColumn(), " comptes\n";'
```

La dernière commande lit le `.env` et se connecte à la base avec les droits d'Apache : elle doit afficher le nombre de comptes.

**Prévenir Anna** (et Isa) : `/root/tekkos` n'est plus la référence. Le code arrive par GitHub (PR fusionnée), puis `bash /var/www/tekkos/infra/deploy.sh` ; rien ne se modifie à la main sur le serveur. Garde `/root/tekkos` intact jusqu'à la fin du projet (copie de secours).

**Revenir en arrière** : `rm -rf /var/www/tekkos`. Rien d'autre n'a changé (l'ancien site sert toujours tant que l'étape e n'est pas faite).

---

## e. Hôte virtuel, réglages PHP et certificat

### e1. Certificat

Cas 1, un certificat valide existe pour le domaine (cas du 17/12) : on le réutilise. Si son chemin n'est pas `/etc/letsencrypt/live/antoine.moulin.13h37.io/`, modifie la ligne `Define TEKKOS_CERT_DIR` de `infra/apache/tekkos.conf` au moment de la copie (e2).

Si le fichier `/etc/letsencrypt/renewal/$DOMAIN.conf` contient `authenticator = webroot` avec un `webroot_path` qui n'est pas `/var/www/tekkos/public`, corrige-le, sinon le renouvellement échouera après la migration :

```bash
cp /etc/letsencrypt/renewal/$DOMAIN.conf ~/sauvegardes/renewal-$STAMP.conf
nano /etc/letsencrypt/renewal/$DOMAIN.conf      # webroot_path et [[webroot_map]] -> /var/www/tekkos/public
```

Cas 2, aucun certificat : obtiens-le **avant** d'activer `tekkos.conf` (sinon `configtest` échoue faute de fichier), avec le site par défaut encore actif sur le port 80 :

```bash
certbot certonly --apache -d $DOMAIN
```

### e2. Installation de la configuration

```bash
cp $APP/infra/apache/tekkos.conf /etc/apache2/sites-available/tekkos.conf
cp $APP/infra/php/99-tekkos.ini /etc/php/8.4/apache2/conf.d/99-tekkos.ini
a2dissite 000-default default-ssl 000-default-le-ssl    # les noms relevés à l'étape a
a2ensite tekkos
apache2ctl configtest
systemctl reload apache2
```

**Ce que ça fait** : le domaine est servi par `tekkos.conf` (DocumentRoot `/var/www/tekkos/public`, redirection HTTP vers HTTPS, en-têtes, Authorization transmis à PHP, limite de 15 Mio). Les anciens sites sont désactivés, pas supprimés. `a2dissite` sur un nom qui n'existe pas affiche une erreur sans conséquence.

Désactiver l'ancien site HTTPS est indispensable : deux hôtes virtuels avec le même `ServerName` sur 443, c'est le premier par ordre alphabétique qui répond (`000-default-le-ssl` passerait avant `tekkos`).

**En-têtes posés hors des sites** : si l'étape a a trouvé une `Content-Security-Policy`, un `X-Frame-Options` ou un `Permissions-Policy` dans `conf-enabled/` ou `apache2.conf`, désactive ces lignes (commente-les, ou `a2disconf <fichier>` s'il ne contient que ça). Le CSP de Tekkos est posé par PHP (`src/web/headers.php`, THE_PLAN §4.7) ; un second CSP global s'ajouterait au premier et le navigateur appliquerait les deux, ce qui bloque notamment les images et les workers en `blob:` (PDF.js, 3D). Garde `ServerTokens Prod`. Puis `apache2ctl configtest && systemctl reload apache2`.

**Vérifier** :

```bash
apache2ctl -S                       # *:80 et *:443 du domaine -> tekkos.conf
curl -sI http://$DOMAIN/ | head -3  # 301 vers https://antoine.moulin.13h37.io/
curl -sI https://$DOMAIN/           # HSTS, nosniff, Referrer-Policy ; pas de second CSP
PHP_INI_SCAN_DIR=/etc/php/8.4/apache2/conf.d php -c /etc/php/8.4/apache2/php.ini -i \
  | grep -E '^(upload_max_filesize|post_max_size|display_errors|session.cookie_secure) '
certbot renew --dry-run             # doit finir par « Congratulations, all simulated renewals succeeded »
```

La commande `php -i` simule la configuration d'Apache avec le PHP en ligne de commande : attendu `12M`, `14M`, `Off`, `On`.

Tant que `public/index.php` n'existe pas dans la branche déployée (prompt 03a), `https://…/` répond 403 : c'est normal.

**Revenir en arrière** :

```bash
a2dissite tekkos
a2ensite 000-default 000-default-le-ssl     # les noms désactivés plus haut
rm /etc/php/8.4/apache2/conf.d/99-tekkos.ini
apache2ctl configtest && systemctl reload apache2
```

Pour les en-têtes globaux : décommente les lignes ou `a2enconf <fichier>`. Pour le fichier de renouvellement : recopie `~/sauvegardes/renewal-<STAMP>.conf`.

---

## f. MariaDB

### f1. Écoute locale seulement

Si l'étape a montre 3306 ouvert sur toutes les adresses :

```bash
printf '[mariadbd]\nbind-address = 127.0.0.1\n' > /etc/mysql/mariadb.conf.d/99-tekkos.cnf
systemctl restart mariadb
```

**Ce que ça fait** : la base n'est plus joignable depuis Internet, seulement depuis le serveur. Coupure de quelques secondes.

**Vérifier** : `ss -tlnp | grep 3306` affiche `127.0.0.1:3306`.

**Revenir en arrière** : `rm /etc/mysql/mariadb.conf.d/99-tekkos.cnf && systemctl restart mariadb`.

### f2. Utilisateur applicatif dédié

```bash
cp $APP/.env ~/sauvegardes/env-$STAMP && chmod 600 ~/sauvegardes/env-$STAMP
DB_PASS_NEW=$(openssl rand -hex 24)
mariadb -e "CREATE USER 'tekkos'@'localhost' IDENTIFIED BY '$DB_PASS_NEW'"
mariadb -e "GRANT SELECT, INSERT, UPDATE, DELETE ON projetweb.* TO 'tekkos'@'localhost'"
sed -i "s/^DB_USER=.*/DB_USER=tekkos/; s/^DB_PASS=.*/DB_PASS=$DB_PASS_NEW/; s/^DB_HOST=.*/DB_HOST=localhost/" $APP/.env
unset DB_PASS_NEW
```

**Ce que ça fait** : le site ne se connecte plus en root mais avec un compte limité aux données de `projetweb` (lire, ajouter, modifier, supprimer des lignes ; pas de changement de schéma). Le mot de passe est aléatoire, en hexadécimal (aucun caractère spécial pour `parse_ini_file`), et n'apparaît pas dans l'historique du shell. Les changements de schéma (demandes R-B-08 et suivantes) se feront en root, à la main, après sauvegarde.

**Vérifier** :

```bash
grep -E '^DB_(HOST|NAME|USER)=' $APP/.env
cd $APP && runuser -u www-data -- php -r 'require "src/db.php"; echo db()->query("SELECT COUNT(*) FROM users")->fetchColumn(), " comptes\n";'
```

**Revenir en arrière** :

```bash
cp ~/sauvegardes/env-<STAMP> $APP/.env && chown root:www-data $APP/.env && chmod 640 $APP/.env
mariadb -e "DROP USER 'tekkos'@'localhost'"
```

---

## g. Pare-feu et mises à jour automatiques

```bash
apt install -y ufw unattended-upgrades
ufw allow 22/tcp          # ou le port SSH relevé à l'étape a : À FAIRE AVANT ufw enable
ufw allow 80/tcp
ufw allow 443/tcp
ufw show added
ufw enable
dpkg-reconfigure -plow unattended-upgrades     # répondre Oui
```

**Ce que ça fait** : seuls SSH, HTTP et HTTPS restent ouverts ; les mises à jour de sécurité de Debian s'installent seules.

**Vérifier** :

```bash
ufw status verbose                                 # 22, 80, 443 ALLOW ; Default: deny (incoming)
cat /etc/apt/apt.conf.d/20auto-upgrades            # les deux lignes valent "1"
unattended-upgrade --dry-run 2>&1 | tail -3
```

Puis, **depuis un second terminal**, ouvre une nouvelle session SSH avant de fermer la première.

**Revenir en arrière** : `ufw disable` (depuis la session encore ouverte) ; `dpkg-reconfigure -plow unattended-upgrades` en répondant Non.

---

## h. Durcissement SSH (facultatif, avec garde-fous)

Avant : préviens Anna et Isa (elles se connectent aussi en root par clé). Vérifie que leurs clés sont bien dans `/root/.ssh/authorized_keys` (une ligne par personne). Ne ferme jamais ta session ouverte avant la fin des tests.

```bash
cat /root/.ssh/authorized_keys | awk '{print $1, $NF}'      # type et commentaire de chaque clé
cat > /etc/ssh/sshd_config.d/00-hardening.conf <<'EOF'
# Tekkos : connexion par clé seulement (root compris, mais jamais par mot de passe)
PasswordAuthentication no
KbdInteractiveAuthentication no
PermitRootLogin prohibit-password
PubkeyAuthentication yes
EOF
sshd -t
sshd -T | grep -Ei 'passwordauthentication|permitrootlogin|pubkeyauthentication'
systemctl reload ssh
```

**Ce que ça fait** : interdit toute connexion par mot de passe. Le fichier commence par `00-` parce que sshd garde la première valeur lue et que d'autres fichiers du dossier (par exemple `50-cloud-init.conf`) peuvent réactiver les mots de passe.

**Vérifier**, dans l'ordre :

1. `sshd -t` n'affiche rien (sinon : n'applique pas, supprime le fichier) ;
2. `sshd -T` affiche `passwordauthentication no`, `permitrootlogin without-password`, `pubkeyauthentication yes` ;
3. après le `reload`, **dans un second terminal** : `ssh root@antoine.moulin.13h37.io` doit fonctionner par clé ;
4. toujours dans le second terminal : `ssh -o PubkeyAuthentication=no root@antoine.moulin.13h37.io` doit être refusé (`Permission denied (publickey)`) ;
5. Anna et Isa confirment qu'elles se connectent encore.

**Revenir en arrière** (depuis la session restée ouverte) :

```bash
rm /etc/ssh/sshd_config.d/00-hardening.conf && sshd -t && systemctl reload ssh
```

---

## i. E-mails (validation de compte, mot de passe oublié)

```bash
apt install -y postfix mailutils
# Écran de configuration : « Site Internet » ; nom de courrier : antoine.moulin.13h37.io
postconf -e 'inet_interfaces = loopback-only'
postconf -e "myhostname = $DOMAIN"
systemctl restart postfix
echo "Test d'envoi Tekkos" | mail -s "Test Tekkos" tekkos-test@yopmail.com
```

**Ce que ça fait** : postfix envoie les e-mails du site directement aux serveurs des destinataires. `loopback-only` : il n'accepte des messages que du serveur lui-même (aucun relais ouvert, et le port 25 reste fermé par ufw).

**Vérifier** :

```bash
journalctl -u 'postfix*' -n 30 --no-pager     # status=sent attendu (ou /var/log/mail.log s'il existe)
mailq                                         # file d'attente vide
```

Puis ouvre `https://yopmail.com` avec l'adresse `tekkos-test` : le message doit y être (regarde aussi les indésirables). Si `mailq` garde le message avec `Connection timed out` vers le port 25, l'hébergeur bloque les envois directs : il faudra un relais SMTP (préviens Claude, la configuration change).

Réglages à mettre dans le `.env` de la prod :

```ini
MAIL_HOST=127.0.0.1
MAIL_PORT=25
MAIL_USER=
MAIL_PASS=
MAIL_ENCRYPTION=
MAIL_FROM=no-reply@antoine.moulin.13h37.io
MAIL_FROM_NAME=Tekkos
```

**Revenir en arrière** : `systemctl disable --now postfix` (ou `apt purge postfix`).

---

## j. Vérification finale

Depuis ta machine (pas depuis le serveur), dans le dépôt :

```bash
bash infra/checks/smoke.sh https://antoine.moulin.13h37.io
```

Pour le test avec jeton, crée un jeton pour Alice sur le serveur (une seule ligne ajoutée dans `api_tokens`, le jeton s'affiche une fois) :

```bash
cd $APP && mariadb -e 'SELECT id, email FROM projetweb.users'
php -r 'require "src/api_auth.php"; echo create_api_token((int) $argv[1]), "\n";' <id_alice>
```

Puis, sur ta machine : `bash infra/checks/smoke.sh https://antoine.moulin.13h37.io <jeton>`. Tout doit être `OK`.

Test du dépôt de 10 Mo (fichier aléatoire : il traverse Apache et PHP puis est refusé pour son format, sans appel à Cohere) :

```bash
head -c 10000000 /dev/urandom > /tmp/test-10mo.bin
curl -s -H "Authorization: Bearer <jeton>" -F "file=@/tmp/test-10mo.bin" https://antoine.moulin.13h37.io/api.php/documents
rm /tmp/test-10mo.bin
```

Attendu : `{"error":"format_non_supporte"}`. Les réponses `fichier_manquant` ou `413` signalent une limite de taille trop basse (étape e).

Dernier contrôle : `certbot renew --dry-run` réussit, et le compte Alice se connecte (dès que la page de connexion existe).

**Revenir en arrière** : rien à défaire. Si un test échoue, reprends l'étape concernée.

---

## Déploiements suivants

Une fois la migration faite, chaque mise en production se résume à :

```bash
cd /var/www/tekkos && bash infra/deploy.sh                # origin/main
cd /var/www/tekkos && bash infra/deploy.sh origin/front   # une autre branche
```

Puis `bash infra/checks/smoke.sh https://antoine.moulin.13h37.io <jeton>` depuis ta machine. Si `deploy.sh` signale que `tekkos.conf` ou `99-tekkos.ini` a changé dans le dépôt, refais l'étape e2 (copie, `configtest`, `reload`).
