# Environnement local (Docker)

Le site tourne en local dans les mêmes conditions que la prod : PHP 8.4 sous Apache (mod_php), MariaDB 11.8, même hôte virtuel (en HTTP), même `php.ini` (sauf le cookie `Secure` et l'affichage des erreurs). Aucun PHP ni MariaDB n'est nécessaire sur ta machine, seulement Docker.

| Service | Rôle | Adresse sur ta machine |
|---|---|---|
| `web` | Apache + PHP 8.4, le site | http://localhost:8080 |
| `db` | MariaDB 11.8, base `projetweb` (schéma d'Anna importé à la création) | `127.0.0.1:3307`, utilisateur `tekkos`, mot de passe `tekkos` |
| `mailpit` | reçoit tous les e-mails envoyés par le site | http://localhost:8025 (SMTP sur 1025) |
| `fake-embed` | faux serveur d'embeddings au format Cohere v2 | `http://fake-embed:8000/v2/embed`, depuis les conteneurs seulement |

Les ports ne sont ouverts que sur `127.0.0.1` : rien n'est joignable depuis le réseau de l'école.

Toutes les commandes se lancent depuis la racine du dépôt.

## Démarrer, arrêter

```bash
docker compose -f infra/dev/compose.yaml up -d --build    # première fois, ou après un changement de infra/
docker compose -f infra/dev/compose.yaml up -d            # les fois suivantes
docker compose -f infra/dev/compose.yaml exec web composer install   # première fois, puis à chaque changement de composer.lock
docker compose -f infra/dev/compose.yaml ps
docker compose -f infra/dev/compose.yaml logs -f web      # journaux d'Apache et de PHP
docker compose -f infra/dev/compose.yaml stop             # arrête sans rien effacer
```

Le code est monté dans le conteneur : une modification de `public/`, `src/` ou `templates/` est visible immédiatement, sans redémarrer. Pour le front, lance `npm run dev` sur ta machine et démarre le site avec `VITE_DEV_SERVER=http://localhost:5173 docker compose -f infra/dev/compose.yaml up -d`.

## Remettre la base à zéro

```bash
docker compose -f infra/dev/compose.yaml down -v
docker compose -f infra/dev/compose.yaml up -d
```

`down -v` supprime les volumes : la base locale **et** les fichiers déposés en local. Au redémarrage, MariaDB recrée une base vide et réimporte `sql/schema.sql`. Le schéma n'est importé qu'à la création du volume : après une modification de `sql/schema.sql`, il faut cette remise à zéro pour la voir. Cela ne touche jamais la base de production.

## Voir les e-mails

Ouvre http://localhost:8025. Tous les e-mails envoyés par le site (validation de compte, mot de passe oublié) y arrivent, quelle que soit l'adresse du destinataire ; rien ne part sur Internet. Les tests Playwright lisent les liens par l'API de Mailpit sur la même adresse.

## Lancer une commande PHP ou SQL

```bash
docker compose -f infra/dev/compose.yaml exec web php -v
docker compose -f infra/dev/compose.yaml exec web php bin/create-user.php ...
docker compose -f infra/dev/compose.yaml exec web php -l public/index.php
docker compose -f infra/dev/compose.yaml exec db mariadb -utekkos -ptekkos projetweb -e 'SHOW TABLES'
```

Le dossier de travail du conteneur est `/var/www/tekkos` (la racine du site, comme en prod).

## Pourquoi il n'y a pas de .env sur ta machine

En production, la configuration est dans `/var/www/tekkos/.env`, lu par `env()` d'Anna (`src/db.php`). En local, aucun `.env` n'existe dans le dépôt : il contiendrait tôt ou tard une vraie clé, et Claude n'a pas le droit de le lire ni de l'écrire.

À la place, `compose.yaml` donne à chaque variable une valeur de dev (`${VAR:-défaut}`) et, au démarrage du conteneur `web`, `infra/dev/entrypoint.sh` écrit `/var/www/tekkos/.env` **à l'intérieur du conteneur seulement**. Seuls les dossiers utiles du dépôt sont montés (`public`, `src`, `templates`, `bin`, `sql`, `vendor`, `tests`, `composer.json`, `composer.lock`), jamais la racine : ce fichier ne peut donc pas apparaître dans ton dépôt.

Pour changer une valeur, passe-la dans ton shell au lancement ; elle remplace la valeur de dev :

```bash
APP_DEBUG=false docker compose -f infra/dev/compose.yaml up -d
```

Les valeurs du `.env` sont des chaînes : `APP_DEBUG` vaut `"true"` ou `"false"` (à lire avec `filter_var(..., FILTER_VALIDATE_BOOLEAN)`).

## Embeddings : faux serveur ou vraie clé Cohere

Par défaut, le site appelle `fake-embed` (`infra/dev/fake-embed/index.php`) : même requête et même réponse que Cohere, sans coût ni réseau. Le quota gratuit de Cohere est de 1 000 appels par mois ; les tests de bout en bout le consommeraient vite. Les vecteurs du faux serveur sont calculés à partir des mots : deux textes qui partagent des mots sont proches (distance d'environ 0,4), deux textes sans rapport sont à environ 0,65. L'ordre des résultats a du sens, les valeurs exactes non : le seuil `RAG_MAX_DISTANCE` se règle avec Cohere.

Pour utiliser la vraie clé Cohere en local (la clé reste dans ton shell, jamais dans un fichier du dépôt) :

```bash
EMBED_PROVIDER=cohere EMBED_API_URL=https://api.cohere.com/v2/embed EMBED_API_KEY=ta_cle \
  docker compose -f infra/dev/compose.yaml up -d
```

Pour revenir au faux serveur : relance `docker compose -f infra/dev/compose.yaml up -d` sans ces variables. Attention : des vecteurs du faux serveur et des vecteurs Cohere ne sont pas comparables entre eux. Après un changement de fournisseur, remets la base à zéro ou redépose les documents.

Le même principe vaut pour la génération (partie C) : `LLM_PROVIDER`, `LLM_API_URL`, `LLM_API_KEY`, `LLM_MODEL`.
