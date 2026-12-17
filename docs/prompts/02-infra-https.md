# 02 : HTTPS, vhost, déploiement, environnement local (P0-01, P0-02)

| | |
|---|---|
| Jalon | H0 → H1 « Créer le dépôt Git et lancer le site en HTTPS » |
| Branche | `a/p0-infra` |
| Modèle et effort | Opus 5.5, `high` |
| Durée | 2 à 3 h (dont 1 h de commandes sur le serveur, par toi) |
| Prérequis | prompt 01 ; Docker installé ; préviens Anna (elle a cloné le dépôt dans `/root/tekkos` sur le serveur) |

## Prompt

```text
Session infra, rôle A. Objectif : jalon H1 « lancer le site en HTTPS » proprement, et un environnement local identique à la prod.
Règle absolue : tu ne te connectes jamais au serveur. Tu écris des fichiers et une procédure ; Antoine exécute les commandes sur le serveur.

Lis d'abord : docs/THE_PLAN.md §4.4, §4.7 et P0-01, P0-02 (§5) ; docs/CONTRACTS.md §5 (SSE) et §8 (variables) ; la section 2.2 R-B-05 (audit).

État réel du serveur (ne rien réinitialiser) :
- VPS Debian 13, domaine antoine.moulin.13h37.io, accès root par clé SSH (Antoine et ses coéquipières).
- Apache 2, PHP 8.4 et MariaDB 11.8 installés. Base « projetweb » existante avec des données (comptes Alice et Bruno) : ne jamais recréer, vider ou migrer la base dans cette session.
- Le dépôt est cloné dans /root/tekkos. Cible : /var/www/tekkos, DocumentRoot /var/www/tekkos/public.
- Le site répond peut-être déjà en HTTPS : la procédure commence par vérifier l'existant (certbot certificates, apache2ctl -S) et réutilise un certificat valide.
- Problèmes connus (audit du 17/12) : l'en-tête Authorization n'arrive pas à PHP sous mod_php ; un DocumentRoot sur la racine du dépôt exposerait .env ; upload_max_filesize vaut 2M par défaut (les dépôts de 10 Mo échouent).

Produis :
1. infra/apache/tekkos.conf : vhost *:80 (redirection 301 vers https, sauf /.well-known/acme-challenge/) et *:443 : DocumentRoot …/public ; Options -Indexes -MultiViews ; AllowOverride None ; refus de tout chemin dont un segment commence par un point (sauf /.well-known/) ; SetEnvIf Authorization "(.*)" HTTP_AUTHORIZATION=$1 ; en-têtes HSTS (max-age=31536000), X-Content-Type-Options nosniff, Referrer-Policy ; compression désactivée pour /chat_stream.php (SetEnvIfNoCase Request_URI "^/chat_stream\.php$" no-gzip=1) ; LimitRequestBody 15728640 ; /build/.vite/ interdit ; journaux dédiés. Chemins de certificat en variables commentées, à adapter.
2. infra/php/99-tekkos.ini : upload_max_filesize=12M, post_max_size=14M, expose_php=Off, display_errors=Off, log_errors=On, session.cookie_httponly=1, session.cookie_secure=1, session.cookie_samesite=Lax, session.use_strict_mode=1, max_execution_time=120, memory_limit=256M.
3. infra/deploy.sh (lancé sur le serveur par Antoine, depuis /var/www/tekkos) : set -euo pipefail ; vérifie le dossier et l'absence de modifications locales ; git fetch puis git merge --ff-only origin/main ; composer install --no-dev --optimize-autoloader --no-interaction ; si package.json existe : npm ci puis npm run build ; droits (storage/ www-data:www-data 770 ; .env root:www-data 640) ; apache2ctl configtest puis systemctl reload apache2 ; résumé. Idempotent. Aucune commande sur la base.
4. infra/MIGRATION-SERVEUR.md : procédure pas à pas. Pour chaque étape : la commande, ce qu'elle fait, comment vérifier, comment revenir en arrière.
   a. état des lieux : apache2ctl -S, certbot certificates, php -v, versions, ls /root/tekkos ;
   b. sauvegardes : mariadb-dump projetweb vers ~/sauvegardes/, copie de /root/tekkos et de /etc/apache2 ;
   c. paquets : modules Apache ssl, headers, rewrite, setenvif ; extensions PHP pdo_mysql, mbstring, xml, zip, curl, intl, fileinfo ; composer ; nodejs et npm de Debian 13 (vérifier la version, 20.19 minimum) ; certbot et python3-certbot-apache ;
   d. code : git clone du dépôt dans /var/www/tekkos (pas de copie de /root/tekkos), report du .env et du contenu de storage/, propriétaires et droits ; prévenir Anna que /root/tekkos n'est plus la référence ;
   e. vhost : installation de tekkos.conf et de 99-tekkos.ini, a2ensite, a2dissite de l'ancien site, configtest, reload ; certificat : réutilisation ou certbot --apache -d antoine.moulin.13h37.io ; certbot renew --dry-run ;
   f. MariaDB : bind-address 127.0.0.1 ; utilisateur applicatif dédié limité à projetweb (pas root) et mise à jour du .env ;
   g. pare-feu ufw (22, 80, 443) et unattended-upgrades ;
   h. durcissement SSH optionnel avec garde-fous : fichier /etc/ssh/sshd_config.d/00-hardening.conf ; sshd -t avant toute chose ; sshd -T | grep -Ei 'passwordauthentication|permitrootlogin|pubkeyauthentication' pour vérifier ; systemctl reload ssh (pas restart) ; test de connexion par clé dans un second terminal AVANT de fermer la session ouverte ; prévenir Anna et Isa avant (elles se connectent aussi) ;
   i. e-mails : postfix en « Internet Site » pour que les mails de validation arrivent sur yopmail ; test avec mail ou sendmail ; noter les réglages SMTP à mettre dans .env (MAIL_*) ;
   j. vérification finale avec infra/checks/smoke.sh.
5. infra/checks/smoke.sh URL [JETON] : tests curl en lecture seule : http vers https en 301 ; https en 200 ; en-têtes HSTS, nosniff, Referrer-Policy présents ; /.env, /.git/config, /composer.json, /src/db.php, /build/.vite/manifest.json en 403 ou 404 ; /api.php/documents sans jeton en 401 et avec jeton en 200 si JETON est fourni ; certificat valide plus de 20 jours. Une ligne OK ou ÉCHEC par test, code de sortie non nul si un test échoue.
6. infra/dev/ : environnement local identique à la prod.
   - Dockerfile : php:8.4-apache, mêmes modules et extensions, même php.ini (sauf cookie_secure=0 et display_errors en local), conf Apache adaptée au HTTP local (même DocumentRoot, même SetEnvIf, même refus des fichiers cachés) ;
   - compose.yaml : web (port 8080, dépôt monté), db mariadb:11.8 (volume nommé, import initial de sql/schema.sql), mailpit (SMTP 1025, interface 8025) ;
   - README.md : démarrer, arrêter, remettre la base locale à zéro, voir les e-mails, lancer une commande PHP dans le conteneur.
7. .env.example (fichier partagé) : AJOUTE seulement les variables de A de docs/CONTRACTS.md §8 (valeurs vides, une ligne de commentaire par groupe), sans modifier les lignes d'Anna.
8. Mets à jour la section « Commandes » de CLAUDE.md si une commande a changé.

Tests locaux : docker compose -f infra/dev/compose.yaml config ; construction ; démarrage ; curl -sI http://localhost:8080 ; bash -n sur chaque script ; shellcheck s'il est installé. Puis propose de lancer bash infra/checks/smoke.sh https://antoine.moulin.13h37.io (lecture seule) et rapporte l'état actuel de la prod.

Fin : fichiers créés, résultats des tests, état actuel de la prod d'après smoke.sh, et la liste ordonnée des commandes qu'Antoine doit exécuter sur le serveur (renvoi aux étapes de MIGRATION-SERVEUR.md).
```

## Vérifications d'Antoine

- [ ] Tu as lu `infra/MIGRATION-SERVEUR.md` en entier avant de taper une commande sur le serveur.
- [ ] Sauvegardes faites (base et dossiers) avant toute modification.
- [ ] Après la migration : `bash infra/checks/smoke.sh https://antoine.moulin.13h37.io <jeton>` est entièrement vert.
- [ ] Un dépôt de 10 Mo passe par l'API ; `/.env` répond 403 ou 404.
- [ ] Si tu as durci SSH : connexion par clé testée dans un second terminal avant de fermer le premier ; Anna et Isa peuvent toujours se connecter.
- [ ] En local : `docker compose -f infra/dev/compose.yaml up -d`, puis http://localhost:8080 et http://localhost:8025 répondent.
- [ ] Preuve du jalon H1 : site en HTTPS, comptes Alice et Bruno présents.
