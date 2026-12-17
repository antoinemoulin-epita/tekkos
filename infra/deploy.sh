#!/usr/bin/env bash
# Déploiement de Tekkos sur le serveur de production.
#
# Lancé par un humain, en root, sur le serveur (jamais par Claude) :
#   cd /var/www/tekkos && bash infra/deploy.sh                 # déploie origin/main
#   cd /var/www/tekkos && bash infra/deploy.sh origin/front    # déploie une autre branche
#
# Étapes :
#   1. vérifie le dossier, le .env et l'absence de modifications locales ;
#   2. récupère le dépôt, se place sur la branche demandée et l'avance en avance rapide
#      seulement (git merge --ff-only : jamais de fusion ni d'écrasement sur le serveur) ;
#   3. installe les dépendances PHP (Composer, sans les outils de développement) ;
#   4. construit le front si package.json existe (npm ci puis npm run build) ;
#   5. remet les droits de storage/ et du .env ;
#   6. vérifie la configuration Apache, puis la recharge sans couper les connexions.
# Relançable sans risque (idempotent). Aucune commande sur la base de données : les
# changements de schéma se font à la main, après sauvegarde (MIGRATION-SERVEUR.md).
#
# Tout le script est dans main() : bash le lit en entier avant de l'exécuter, donc la mise à
# jour de ce fichier par git pendant le déploiement ne perturbe pas l'exécution en cours.

set -euo pipefail

main() {
  local app_dir="${TEKKOS_DIR:-/var/www/tekkos}"
  local ref="${1:-origin/main}"

  # --- 1. Vérifications ---

  [[ $EUID -eq 0 ]] || fail "lance ce script en root (droits de storage/ et rechargement d'Apache)."

  local script_root
  script_root="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd -P)"
  [[ "$script_root" == "$app_dir" ]] \
    || fail "ce script doit être celui de $app_dir (trouvé : $script_root). /root/tekkos n'est plus la référence."
  cd "$app_dir"

  [[ -d .git && -d public && -f composer.json ]] || fail "$app_dir n'est pas un clone du dépôt Tekkos."
  [[ -f .env ]] || fail ".env absent dans $app_dir (voir infra/MIGRATION-SERVEUR.md, étape d)."

  if ! git diff --quiet || ! git diff --cached --quiet; then
    git status --short
    fail "modifications locales dans $app_dir. Rien ne se modifie à la main sur le serveur : passe par une PR, puis annule ces changements (git stash) et relance."
  fi
  if [[ -n "$(git ls-files --others --exclude-standard)" ]]; then
    warn "fichiers non suivis (non bloquant) :"
    git ls-files --others --exclude-standard | sed 's/^/  /' >&2
  fi

  [[ "$ref" == */* ]] || fail "référence attendue sous la forme distant/branche (exemple : origin/main), reçu : $ref"
  local remote="${ref%%/*}"
  local branch="${ref#*/}"
  git remote get-url "$remote" >/dev/null 2>&1 || fail "dépôt distant inconnu : $remote"

  # --- 2. Code ---

  step "Récupération de $remote"
  git fetch --prune "$remote"
  git rev-parse --verify --quiet "$ref^{commit}" >/dev/null || fail "référence introuvable : $ref"

  local before current
  before="$(git rev-parse --short HEAD)"
  current="$(git symbolic-ref --quiet --short HEAD || true)"
  if [[ "$current" != "$branch" ]]; then
    step "Passage de la branche « ${current:-HEAD détachée} » à « $branch »"
    if git show-ref --verify --quiet "refs/heads/$branch"; then
      git switch "$branch"
    else
      git switch --create "$branch" --track "$ref"
    fi
  fi

  step "Avance rapide vers $ref"
  git merge --ff-only "$ref" \
    || fail "la branche locale $branch a divergé de $ref : aucune fusion n'est faite sur le serveur. Regarde git log $branch..$ref et $ref..$branch."

  # --- 3. Dépendances PHP ---

  step "Dépendances PHP (Composer)"
  command -v composer >/dev/null || fail "composer absent (MIGRATION-SERVEUR.md, étape c)."
  COMPOSER_ALLOW_SUPERUSER=1 composer install --no-dev --optimize-autoloader --no-interaction --no-progress

  # --- 4. Front ---

  if [[ -f package.json ]]; then
    step "Front (npm ci, npm run build)"
    command -v npm >/dev/null || fail "npm absent (MIGRATION-SERVEUR.md, étape c)."
    node -e 'const [a, b] = process.versions.node.split(".").map(Number); process.exit(a > 20 || (a === 20 && b >= 19) ? 0 : 1)' \
      || fail "Node $(node -v) trop ancien : Vite demande 20.19 au minimum."
    [[ -f package-lock.json ]] || fail "package-lock.json absent : npm ci en a besoin."
    npm ci --include=dev --no-audit --no-fund
    npm run build
  else
    step "Pas de package.json : construction du front ignorée"
  fi

  # --- 5. Droits ---

  step "Droits (storage/ et .env)"
  mkdir -p storage
  chown -R www-data:www-data storage
  find storage -type d -exec chmod 770 {} +
  find storage -type f -exec chmod 660 {} +
  chown root:www-data .env
  chmod 640 .env

  # --- 6. Apache ---

  step "Configuration Apache"
  apache2ctl configtest
  systemctl reload apache2

  # Rappel si la conf du dépôt a changé : la copier dans /etc reste un geste volontaire
  if ! cmp -s infra/apache/tekkos.conf /etc/apache2/sites-available/tekkos.conf; then
    warn "infra/apache/tekkos.conf diffère de /etc/apache2/sites-available/tekkos.conf : voir MIGRATION-SERVEUR.md, étape e."
  fi
  if ! cmp -s infra/php/99-tekkos.ini /etc/php/8.4/apache2/conf.d/99-tekkos.ini; then
    warn "infra/php/99-tekkos.ini diffère de /etc/php/8.4/apache2/conf.d/99-tekkos.ini : voir MIGRATION-SERVEUR.md, étape e."
  fi

  # --- Résumé ---

  local after
  after="$(git rev-parse --short HEAD)"
  step "Terminé"
  printf 'Branche    : %s (suit %s)\n' "$branch" "$ref"
  printf 'Avant      : %s\n' "$before"
  printf 'Maintenant : %s\n' "$(git log -1 --format='%h %s (%an, %ad)' --date=short)"
  if [[ "$before" != "$after" ]]; then
    echo "Commits déployés :"
    git --no-pager log --oneline "$before..$after" | sed 's/^/  /'
  else
    echo "Aucun nouveau commit (code déjà à jour)."
  fi
  echo "Vérification : bash infra/checks/smoke.sh https://antoine.moulin.13h37.io [JETON]"
}

step() { printf '\n==> %s\n' "$*"; }
warn() { printf 'ATTENTION : %s\n' "$*" >&2; }
fail() {
  printf '\nERREUR : %s\n' "$*" >&2
  exit 1
}

main "$@"
exit
