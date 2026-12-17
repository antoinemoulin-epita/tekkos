#!/usr/bin/env bash
# Point d'entrée du conteneur « web » local (infra/dev/compose.yaml).
#
# 1. Écrit /var/www/tekkos/.env À L'INTÉRIEUR du conteneur, à partir des variables
#    d'environnement du service (valeurs de dev de compose.yaml, ou celles de ton shell).
#    Aucun .env n'existe sur ta machine : le code d'Anna (src/db.php) lit ce fichier-ci.
# 2. Donne storage/ à www-data, comme en production.
# 3. Lance la commande demandée (par défaut apache2-foreground).
set -euo pipefail

app_dir=/var/www/tekkos
env_file="$app_dir/.env"

# Variables recopiées dans le .env (CONTRACTS §8)
pattern='^((DB|EMBED|RAG|LLM|APP|MAIL)_[A-Z0-9_]+|SESSION_LIFETIME|VITE_DEV_SERVER)$'

# Valeur entre guillemets pour parse_ini_file : \ " et $ sont échappés, ce qui laisse passer
# les caractères spéciaux d'un mot de passe ou d'une clé (! ( ) ; # = &...).
ini_quote() {
  local value=$1
  value=${value//\\/\\\\}
  value=${value//\"/\\\"}
  value=${value//\$/\\\$}
  printf '"%s"' "$value"
}

tmp_file=$(mktemp "$app_dir/.env.XXXXXX")
{
  echo "; Généré par infra/dev/entrypoint.sh au démarrage du conteneur. Ne pas modifier :"
  echo "; changer infra/dev/compose.yaml ou les variables de ton shell, puis relancer up -d."
  while IFS= read -r name; do
    value=${!name}
    if [[ $value == *$'\n'* ]]; then
      echo "entrypoint : $name contient un saut de ligne, variable ignorée" >&2
      continue
    fi
    printf '%s=%s\n' "$name" "$(ini_quote "$value")"
  done < <(compgen -e | grep -E "$pattern" | sort || true)
} >"$tmp_file"

chown root:www-data "$tmp_file"
chmod 640 "$tmp_file"
mv -f "$tmp_file" "$env_file"

# storage/ est un volume Docker : il appartient à root à sa création
mkdir -p "$app_dir/storage"
chown -R www-data:www-data "$app_dir/storage"
chmod 770 "$app_dir/storage"

exec docker-php-entrypoint "$@"
