#!/usr/bin/env bash
# Tests de fumée d'un site Tekkos en HTTPS. Lecture seule : uniquement des GET (curl) et une
# lecture du certificat (openssl). Se lance depuis n'importe quelle machine.
#
# Usage : bash infra/checks/smoke.sh https://antoine.moulin.13h37.io [JETON_API]
#   JETON_API (facultatif) : jeton Bearer d'un compte de test, pour vérifier que l'en-tête
#   Authorization arrive bien jusqu'à PHP (GET /api.php/documents doit répondre 200).
#
# Une ligne OK ou ÉCHEC par test ; code de sortie 1 si au moins un test échoue.

set -uo pipefail

url="${1:-}"
token="${2:-}"
if [[ ! "$url" =~ ^https://[^/]+ ]]; then
  echo "Usage : bash infra/checks/smoke.sh https://domaine [JETON_API]" >&2
  exit 2
fi
url="${url%/}"
host="${url#https://}"
host="${host%%/*}"

failures=0
ok() { printf 'OK     %s\n' "$1"; }
ko() {
  printf 'ÉCHEC  %s (%s)\n' "$1" "$2"
  failures=$((failures + 1))
}

# Code HTTP d'une requête GET (000 si la connexion échoue). Arguments supplémentaires passés à curl.
http_code() {
  curl -s -o /dev/null --max-time 15 -w '%{http_code}' "$@"
}

echo "Tests de fumée : $url"

# 1. HTTP redirige vers HTTPS en 301
read -r code location < <(curl -s -o /dev/null --max-time 15 -w '%{http_code} %{redirect_url}\n' "http://$host/" || true)
if [[ "${code:-000}" == 301 && "${location:-}" == "https://$host/"* ]]; then
  ok "http redirige vers https en 301"
else
  ko "http redirige vers https en 301" "reçu ${code:-000} vers ${location:-rien}"
fi

# 2. La page d'accueil répond 200 en HTTPS (certificat vérifié par curl)
code="$(http_code "$url/")"
curl_status=$?
if [[ "$code" == 200 ]]; then
  ok "https répond 200"
else
  ko "https répond 200" "reçu $code, code de sortie curl $curl_status"
fi

# 3. En-têtes de sécurité posés par Apache
headers="$(curl -s -D - -o /dev/null --max-time 15 "$url/" | tr -d '\r')"
check_header() {
  local label=$1 regex=$2
  if grep -qiE "$regex" <<<"$headers"; then
    ok "en-tête $label"
  else
    ko "en-tête $label" "absent ou incorrect"
  fi
}
check_header "Strict-Transport-Security (max-age=31536000)" '^strict-transport-security: *max-age=31536000'
check_header "X-Content-Type-Options: nosniff" '^x-content-type-options: *nosniff *$'
check_header "Referrer-Policy" '^referrer-policy: *[a-z-]+'

# 4. Fichiers qui ne doivent jamais être servis
for path in /.env /.git/config /composer.json /src/db.php /build/.vite/manifest.json; do
  code="$(http_code "$url$path")"
  if [[ "$code" == 403 || "$code" == 404 ]]; then
    ok "$path refusé ($code)"
  else
    ko "$path refusé (403 ou 404)" "reçu $code"
  fi
done

# 5. API REST : 401 sans jeton, 200 avec un jeton valide
code="$(http_code "$url/api.php/documents")"
if [[ "$code" == 401 ]]; then
  ok "/api.php/documents sans jeton : 401"
else
  ko "/api.php/documents sans jeton : 401" "reçu $code"
fi
if [[ -n "$token" ]]; then
  # Le jeton passe par l'entrée standard (-H @-) : il n'apparaît pas dans la liste des processus
  code="$(printf 'Authorization: Bearer %s\n' "$token" | http_code -H @- "$url/api.php/documents")"
  if [[ "$code" == 200 ]]; then
    ok "/api.php/documents avec jeton : 200 (Authorization arrive à PHP)"
  else
    ko "/api.php/documents avec jeton : 200" "reçu $code"
  fi
else
  echo "-      /api.php/documents avec jeton : non testé (aucun jeton fourni)"
fi

# 6. Certificat valide encore plus de 20 jours
if command -v openssl >/dev/null; then
  cert="$(openssl s_client -connect "$host:443" -servername "$host" </dev/null 2>/dev/null)"
  end_date="$(openssl x509 -noout -enddate <<<"$cert" 2>/dev/null | cut -d= -f2)"
  if [[ -n "$end_date" ]] && openssl x509 -noout -checkend $((20 * 86400)) <<<"$cert" >/dev/null 2>&1; then
    ok "certificat valide plus de 20 jours (expire le $end_date)"
  else
    ko "certificat valide plus de 20 jours" "expire le ${end_date:-inconnu}"
  fi
else
  ko "certificat valide plus de 20 jours" "openssl absent sur cette machine"
fi

echo
if ((failures > 0)); then
  echo "$failures test(s) en échec."
  exit 1
fi
echo "Tous les tests sont au vert."
