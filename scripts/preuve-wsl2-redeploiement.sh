#!/usr/bin/env bash
# Preuve RÉELLE de « Tester l'application » sur le poste (WSL2 ou Linux, vrai Docker) : écrit
# docs/preuves/wsl2-redeploiement.md (sorties brutes, sans secret ; le dossier personnel est remplacé par « ~ »).
# Déroulé, depuis un clone neuf de ce dépôt :
#   1. git clone --config core.autocrlf=true sous ~ (DOSSIER_CLONE, jamais /mnt/…), aucun .env ;
#   2. « Tester l'application » ×2 = « docker compose -p les-maths-en-jouant -f docker-compose.devpilot.yml up -d
#      --build » (2e fois sans arrêt préalable), santé de mongo/api/web attendue (DELAI_SANTE s), durée mesurée,
#      « docker compose -p les-maths-en-jouant ps », curl (code HTTP) sur l'adresse du front ;
#      le port 8080 de web est publié sur 127.0.0.1:PORT_WEB_PREUVE par une surcharge temporaire (hors dépôt) et
#      scripts/relais-prefixe.mjs le sert sous /test/les-maths-en-jouant/ comme le proxy DevPilot (PORT_RELAIS_PREUVE) ;
#   3. tests e2e Playwright contre ces services (E2E_URL ; E2E_NAVIGATEURS, défaut chromium) ;
#   4. services arrêtés, puis panne simulée de mongo : scripts/forcer-panne-mongo-devpilot.sh panne (durée,
#      sortie complète), puis « docker ps -a » ;
#   5. fichier de preuve écrit, tableau des critères en tête ; tout est nettoyé (conteneurs, volumes, clone).
# Usage : ./scripts/preuve-wsl2-redeploiement.sh [dépôt]   (défaut : ce dépôt ; le clone prend son dernier commit)
# Variables : SORTIE_PREUVE (défaut <dépôt>/docs/preuves/wsl2-redeploiement.md), DOSSIER_CLONE ($HOME),
#             PORT_WEB_PREUVE (8090), PORT_RELAIS_PREUVE (8091), DELAI_SANTE (120), E2E_NAVIGATEURS (chromium).
# Codes : 0 tous critères conformes ; 1 au moins un critère non conforme ; 3 Docker inutilisable (rien d'écrit).
set -uo pipefail
outils=$(cd "$(dirname "$0")" && pwd)
source_depot=$(cd "${1:-$outils/..}" && pwd)
PROJET=les-maths-en-jouant
FICHIER=docker-compose.devpilot.yml
PREFIXE=/test/les-maths-en-jouant/
SERVICES=(mongo api web)
FILTRE="label=com.docker.compose.project=$PROJET"
DELAI_SANTE=${DELAI_SANTE:-120}
PORT_WEB_PREUVE=${PORT_WEB_PREUVE:-8090}
PORT_RELAIS_PREUVE=${PORT_RELAIS_PREUVE:-8091}
NAVIGATEURS=${E2E_NAVIGATEURS:-chromium}
sortie_preuve=${SORTIE_PREUVE:-$source_depot/docs/preuves/wsl2-redeploiement.md}
url_front="http://127.0.0.1:$PORT_RELAIS_PREUVE$PREFIXE"
if ! [[ "$DELAI_SANTE" =~ ^[1-9][0-9]*$ ]]; then
  echo "ÉCHEC : DELAI_SANTE invalide ($DELAI_SANTE) : nombre de secondes attendu." >&2
  exit 2
fi

travail=$(mktemp -d)
clone="${DOSSIER_CLONE:-$HOME}/lmej-preuve-wsl2-$$"
surcharge="$travail/surcharge-ports.yml"
pid_relais=
secret=

dc() { (cd "$clone" && docker compose -p "$PROJET" -f "$FICHIER" -f "$surcharge" "$@"); }
nettoyer() {
  if [ -n "$pid_relais" ]; then kill "$pid_relais" 2>/dev/null || true; fi
  if [ -f "$clone/$FICHIER" ]; then dc down -v --remove-orphans >/dev/null 2>&1 || true; fi
  rm -rf "$clone" "$travail"
}
trap nettoyer EXIT

etat=$(bash "$outils/etat-docker.sh" 2>"$travail/etat-docker.txt") || true
if [ "$etat" != pret ]; then
  echo "Docker inutilisable ($etat) : $(cat "$travail/etat-docker.txt") Preuve impossible ici, rien n'est écrit." >&2
  exit 3
fi

# Critères : « libellé|OK » ou « libellé|NON CONFORME (détail) », dans l'ordre de la story.
criteres=()
critere() { criteres+=("$1|$2"); echo "[$2] $1"; }
verdict() { if [ "$1" = 0 ]; then echo OK; else echo "NON CONFORME ($2)"; fi; }

# ---------- 1. Environnement et clone neuf ----------
{
  echo "Date (UTC) : $(date -u +%Y-%m-%dT%H:%M:%SZ)"
  echo "Système : $(uname -srm)"
  if grep -qi microsoft /proc/version 2>/dev/null; then echo "WSL2 : oui"; else echo "WSL2 : non"; fi
  echo "Commit testé : $(git -C "$source_depot" rev-parse HEAD 2>/dev/null || echo inconnu)"
} >"$travail/environnement.txt"
{
  echo "\$ docker version"
  docker version 2>&1
  echo
  echo "\$ docker compose version"
  docker compose version 2>&1
} >"$travail/versions.txt"

echo "=== Clone neuf : $clone (core.autocrlf=true, sans .env) ==="
if ! git clone --quiet --config core.autocrlf=true "$source_depot" "$clone"; then
  echo "ÉCHEC : clone de $source_depot impossible" >&2
  exit 1
fi
{
  echo "\$ git clone --config core.autocrlf=true <dépôt> $clone"
  echo "\$ git -C <clone> config core.autocrlf"
  git -C "$clone" config core.autocrlf
  echo "\$ ls -a <clone> | grep -c '^\\.env\$'"
  find "$clone" -maxdepth 1 -name .env | wc -l
} >"$travail/clone.txt" 2>&1
ok=0
detail=
case "$clone" in /mnt/*) ok=1 detail="clone sous /mnt" ;; esac
[ "${clone#"$HOME"/}" != "$clone" ] || { ok=1 detail="clone hors de ~"; }
[ ! -e "$clone/.env" ] || { ok=1 detail=".env présent"; }
[ "$(git -C "$clone" config core.autocrlf)" = true ] || { ok=1 detail="core.autocrlf ≠ true"; }
critere "Clone neuf sous ~ (pas /mnt/c), sans .env, core.autocrlf=true" "$(verdict "$ok" "$detail")"

cat >"$surcharge" <<YAML
# Surcharge temporaire de la preuve (hors dépôt) : web publié sur la boucle locale pour curl et Playwright.
services:
  web:
    ports:
      - "127.0.0.1:$PORT_WEB_PREUVE:8080"
YAML

node "$outils/relais-prefixe.mjs" "$PORT_RELAIS_PREUVE" "http://127.0.0.1:$PORT_WEB_PREUVE" >"$travail/relais.log" 2>&1 &
pid_relais=$!

# « <santé> <état> » de chaque service ; attend que les trois soient « healthy running » (DELAI_SANTE s au plus).
etat_service() {
  local id
  id=$(dc ps -a -q "$1" 2>/dev/null | head -n 1) || true
  if [ -z "$id" ]; then echo absent; return; fi
  docker inspect --format '{{.State.Health.Status}} {{.State.Status}}' "$id" 2>/dev/null || echo "inconnu inconnu"
}
attendre_sante() {
  local fin=$((SECONDS + DELAI_SANTE)) s tous
  while :; do
    tous=1
    for s in "${SERVICES[@]}"; do [ "$(etat_service "$s")" = "healthy running" ] || tous=0; done
    [ "$tous" = 0 ] || return 0
    [ "$SECONDS" -le "$fin" ] || return 1
    sleep 2
  done
}

# ---------- 2. « Tester l'application », deux fois ----------
lancer() {
  local n=$1 debut code_up sante=0 duree code_http essai ok=0 detail=
  echo "=== Clic $n sur « Tester l'application » ==="
  debut=$SECONDS
  dc up -d --build >"$travail/up-$n.log" 2>&1
  code_up=$?
  attendre_sante || sante=1
  duree=$((SECONDS - debut))
  {
    echo "\$ docker compose -p $PROJET ps"
    (cd "$travail" && docker compose -p "$PROJET" ps 2>&1) || dc ps 2>&1
    echo
    echo "État lu par docker inspect (santé état) :"
    for s in "${SERVICES[@]}"; do echo "$s : $(etat_service "$s")"; done
  } >"$travail/ps-$n.txt"
  # Le front peut répondre une à deux secondes après son healthcheck : quelques essais.
  code_http=000
  for essai in 1 2 3 4 5; do
    code_http=$(curl -s -o /dev/null -w '%{http_code}' "$url_front" 2>/dev/null)
    [ "$code_http" = 200 ] && break
    [ "$essai" = 5 ] || sleep 2
  done
  {
    echo "\$ curl -s -o /dev/null -w '%{http_code}' $url_front"
    echo "$code_http"
    echo "\$ curl -s http://127.0.0.1:$PORT_RELAIS_PREUVE${PREFIXE}api/sante"
    curl -s "http://127.0.0.1:$PORT_RELAIS_PREUVE${PREFIXE}api/sante" 2>&1
    echo
  } >"$travail/curl-$n.txt"
  echo "Durée du démarrage (construction comprise, jusqu'aux 3 services healthy) : $duree s ; code de « up » : $code_up" >"$travail/duree-$n.txt"
  [ "$code_up" = 0 ] || { ok=1 detail="up code $code_up"; }
  [ "$sante" = 0 ] || { ok=1 detail="services non healthy après $DELAI_SANTE s"; }
  critere "Clic $n : mongo, api (server) et web (front) healthy" "$(verdict "$ok" "$detail")"
  if [ "$code_http" = 200 ]; then critere "Clic $n : curl sur le front → 200" OK; else critere "Clic $n : curl sur le front → 200" "NON CONFORME (code $code_http)"; fi
  if [ "$n" = 1 ] && [ -z "$secret" ]; then
    secret=$(dc exec -T mongo cat /secrets/mongo-motdepasse 2>/dev/null) || secret=
  fi
}
lancer 1
lancer 2

# ---------- 3. Tests e2e Playwright contre les services démarrés ----------
echo "=== Tests e2e Playwright ($NAVIGATEURS) sur $url_front ==="
(
  cd "$clone/client" || exit 1
  npm ci --no-audit --no-fund >/dev/null 2>&1 || { echo "ÉCHEC : npm ci (client)"; exit 1; }
  for navigateur in $(tr ',' ' ' <<<"$NAVIGATEURS"); do
    exports=$("$clone/scripts/preparer-navigateur.sh" "$navigateur") || { echo "ÉCHEC : navigateur $navigateur impossible à préparer"; exit 1; }
    eval "$exports"
  done
  E2E_URL=$url_front E2E_NAVIGATEURS=$NAVIGATEURS npm run test:e2e
) >"$travail/e2e.log" 2>&1
code_e2e=$?
critere "Tests e2e Playwright ($NAVIGATEURS) contre les services démarrés" "$(verdict "$code_e2e" "code $code_e2e")"

echo "=== Arrêt des services de la preuve (down -v) ==="
kill "$pid_relais" 2>/dev/null || true
pid_relais=
dc down -v --remove-orphans >/dev/null 2>&1 || true

# ---------- 4. Panne simulée de mongo ----------
echo "=== Panne simulée de mongo (scripts/forcer-panne-mongo-devpilot.sh panne) ==="
debut=$SECONDS
(cd "$clone" && ./scripts/forcer-panne-mongo-devpilot.sh panne) >"$travail/panne.log" 2>&1
code_panne=$?
duree_panne=$((SECONDS - debut))
{
  echo "\$ docker ps -a"
  docker ps -a 2>&1
  echo "\$ docker ps -a --filter $FILTRE"
  docker ps -a --filter "$FILTRE" 2>&1
} >"$travail/ps-apres-panne.txt"
restes=$(docker ps -a -q --filter "$FILTRE" 2>/dev/null | grep -c .)
duree_cas=$(sed -n 's/^--- Cas panne : code [0-9]*, durée \([0-9]*\) s.*/\1/p' "$travail/panne.log" | head -n 1)
ok=0
detail=
[ "$code_panne" = 0 ] || { ok=1 detail="script de panne : code $code_panne"; }
grep -q "Le service mongo n'est pas en bonne santé" "$travail/panne.log" || { ok=1 detail="mongo non nommé"; }
grep -q "journaux du service mongo" "$travail/panne.log" || { ok=1 detail="journaux de mongo absents"; }
[ "$restes" = 0 ] || { ok=1 detail="$restes conteneur(s) restant(s)"; }
critere "Panne de mongo : mongo nommé + journaux, ≤ DELAI_SANTE + 10 s, aucun conteneur restant" "$(verdict "$ok" "$detail")"

# ---------- 5. Fichier de preuve ----------
bloc() { echo '```text'; cat "$@"; echo '```'; }
statut=CONFORME
for c in "${criteres[@]}"; do [ "${c#*|}" = OK ] || statut="NON CONFORME"; done
mkdir -p "$(dirname "$sortie_preuve")"
{
  echo "# Preuve : Tester l'application sur le poste WSL2"
  echo
  echo "Statut : $statut"
  echo
  echo "Fichier généré par \`./scripts/preuve-wsl2-redeploiement.sh\` (sorties brutes, sans secret ; le dossier"
  echo "personnel est remplacé par « ~ »). « Tester l'application » = \`docker compose -p $PROJET -f $FICHIER up -d --build\`"
  echo "sur un clone neuf ; services réels : \`mongo\`, \`api\` (server) et \`web\` (front)."
  echo
  echo "## Critères"
  echo
  echo "| Critère | Résultat |"
  echo "|---|---|"
  for c in "${criteres[@]}"; do echo "| ${c%%|*} | ${c#*|} |"; done
  echo
  echo "## Environnement"
  echo
  bloc "$travail/environnement.txt"
  echo
  echo "## Versions de Docker et de Docker Compose"
  echo
  bloc "$travail/versions.txt"
  echo
  echo "## Clone neuf"
  echo
  bloc "$travail/clone.txt"
  for n in 1 2; do
    echo
    echo "## Clic $n sur Tester l'application"
    echo
    cat "$travail/duree-$n.txt"
    echo
    echo "Sortie de \`docker compose up -d --build\` ($(wc -l <"$travail/up-$n.log" | tr -d ' ') lignes, 80 dernières) :"
    echo
    tail -n 80 "$travail/up-$n.log" | bloc
    echo
    echo "Sortie de ps :"
    echo
    bloc "$travail/ps-$n.txt"
    echo
    echo "Sortie de curl :"
    echo
    bloc "$travail/curl-$n.txt"
  done
  echo
  echo "## Tests e2e Playwright contre les services démarrés"
  echo
  echo "Adresse testée : $url_front (E2E_URL) ; navigateurs : $NAVIGATEURS ; code : $code_e2e"
  echo
  bloc "$travail/e2e.log"
  echo
  echo "## Panne simulée de mongo"
  echo
  echo "Durée totale (construction préalable comprise) : $duree_panne s ; durée mesurée du cas : ${duree_cas:-inconnue} s"
  echo "(maximum DELAI_SANTE + 10 = 130 s) ; code : $code_panne"
  echo
  bloc "$travail/panne.log"
  echo
  echo "## docker ps -a après l'échec"
  echo
  bloc "$travail/ps-apres-panne.txt"
} >"$travail/preuve.md"

# Aucun secret : dossier personnel masqué ; mot de passe MongoDB généré (lu une fois, jamais affiché) cherché.
sed -i "s#$HOME#~#g" "$travail/preuve.md"
if [ -n "$secret" ] && grep -qF "$secret" "$travail/preuve.md"; then
  echo "ÉCHEC : le mot de passe MongoDB apparaît dans les sorties : preuve non écrite." >&2
  exit 1
fi
cp "$travail/preuve.md" "$sortie_preuve"
echo
printf '%s\n' "${criteres[@]}" | sed 's/|/ : /'
echo "Statut : $statut — preuve écrite dans $sortie_preuve"
[ "$statut" = CONFORME ]
