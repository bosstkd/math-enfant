#!/usr/bin/env bash
# Preuve RÉELLE (story #218, pièce jointe de #209) : MongoDB 4.4.29 en bonne santé sur le poste WSL2 du décideur et
# toute la suite de tests au vert. Écrit docs/preuves/mongodb-44-wsl2.md (sorties brutes, sans secret ; le dossier
# personnel est remplacé par « ~ »). Exige le vrai Docker (code 3 sinon, rien d'écrit).
# Déroulé :
#   1. « docker compose down -v --remove-orphans » des trois projets du dépôt (lmej-test, lmej-e2e,
#      les-maths-en-jouant), depuis ce dépôt ;
#   2. copie neuve : git clone --config core.autocrlf=true sous ~ (DOSSIER_CLONE, jamais /mnt/…), aucun .env ;
#   3. commande unique de test (./scripts/tests-conteneurs.sh) dans la copie ; dès l'étape des tests (services
#      attendus prêts), état de mongo relevé : image, santé et état (docker inspect), db.version() par le client
#      « mongo », ligne « Build Info » de ses journaux ; puis la sortie Vitest (« Serveur MongoDB des tests
#      d'intégration : 4.4.x », « Tous les tests Vitest passent. ») ;
#   4. 2e lancement enchaîné aussitôt, sans nettoyage manuel : code 0, aucun conflit de port ;
#   5. MONGODB_URI_E2E vers le conteneur de scripts/mongo-e2e.sh (healthy, 4.4.x) : test buildInfo
#      server/test/versionE2e.integration.test.js (VERSION_E2E_OBLIGATOIRE=1), puis mongo-e2e.sh arreter ;
#   6. mongod suspendu pendant l'attente du démarrage : scripts/forcer-echecs-conteneurs.sh attente-mongo
#      (unhealthy, attente arrêtée avant son délai, « ÉCHEC : service mongo », nettoyage complet, aucun processus
#      Compose restant) ;
#   7. fichier de preuve (statut + tableau des critères en tête), clone supprimé.
# Usage : ./scripts/preuve-mongodb-44.sh [dépôt]   (défaut : ce dépôt ; la copie prend son dernier commit)
# Variables : SORTIE_PREUVE (défaut <dépôt>/docs/preuves/mongodb-44-wsl2.md), DOSSIER_CLONE ($HOME).
# CI : GITHUB_ACTIONS=true → annotations « ::notice|error title=preuve-mongodb-44:: » (statut, chaque critère non
#      conforme avec un extrait de la sortie concernée, Docker inutilisable, clone impossible), lisibles sans jeton.
# Codes : 0 tous critères conformes ; 1 au moins un critère non conforme ; 3 Docker inutilisable (rien d'écrit).
set -uo pipefail
outils=$(cd "$(dirname "$0")" && pwd)
source_depot=$(cd "${1:-$outils/..}" && pwd)
PROJET=lmej-test
FICHIER=docker-compose.test.yml
FILTRE="label=com.docker.compose.project=$PROJET"
IMAGE_MONGO=mongo:4.4.29@sha256:52c42cbab240b3c5b1748582cc13ef46d521ddacae002bbbda645cebed270ec0
sortie_preuve=${SORTIE_PREUVE:-$source_depot/docs/preuves/mongodb-44-wsl2.md}

travail=$(mktemp -d)
clone="${DOSSIER_CLONE:-$HOME}/lmej-preuve-mongo44-$$"

dct() { (cd "$clone" && docker compose -p "$PROJET" -f "$FICHIER" "$@"); }
nettoyer() {
  if [ -f "$clone/$FICHIER" ]; then
    dct down -v --remove-orphans >/dev/null 2>&1 || true
    (cd "$clone" && bash scripts/mongo-e2e.sh arreter) >/dev/null 2>&1 || true
  fi
  rm -rf "$clone" "$travail"
}
trap nettoyer EXIT

# En CI (GITHUB_ACTIONS=true) : annotation lisible par l'API anonyme des annotations (story #241), comme
# preuve-demarrer-app.sh ; dossier personnel → « ~ », « % » et fins de ligne encodés.
annoter() { # niveau (notice|error), texte
  [ "${GITHUB_ACTIONS:-}" = true ] || return 0
  local t=${2//"$HOME"/\~}
  t=${t//%/%25}
  t=${t//$'\r'/%0D}
  echo "::$1 title=preuve-mongodb-44::${t//$'\n'/%0A}"
}
# Extrait d'une sortie pour l'annotation : lignes utiles et échecs (Vitest « FAIL », annotations des scripts
# imbriqués, enfermées sinon dans le journal), couleurs retirées, 15 dernières.
extrait() {
  [ -f "$1" ] || return 0
  sed -E "s/"$'\033'"\\[[0-9;]*m//g" "$1" |
    grep -E '^===|ÉCHEC|FAIL|::error|Test Files|^ *Tests |Serveur MongoDB|Tous les tests|code de sortie|already allocated|address already in use|Délai' |
    tail -n 15 || true
}

etat=$(bash "$outils/etat-docker.sh" 2>"$travail/etat-docker.txt") || true
if [ "$etat" != pret ]; then
  echo "Docker inutilisable ($etat) : $(cat "$travail/etat-docker.txt") Preuve impossible ici, rien n'est écrit." >&2
  annoter error "Docker inutilisable (${etat:-inconnu}) : preuve impossible, rien n'est écrit."
  exit 3
fi

# Critères : « libellé|OK » ou « libellé|NON CONFORME (détail) », dans l'ordre de la story.
# 3e argument facultatif : sortie dont l'extrait accompagne l'annotation d'un critère non conforme.
criteres=()
critere() {
  criteres+=("$1|$2")
  echo "[$2] $1"
  if [ "$2" != OK ]; then
    local texte="$1 : $2" f
    for f in "${@:3}"; do [ -s "$f" ] && texte+=$'\n'"$(extrait "$f")"; done
    annoter error "$texte"
  fi
}
verdict() { if [ -z "$1" ]; then echo OK; else echo "NON CONFORME (${1%, })"; fi; }

# ---------- Environnement ----------
{
  echo "Date (UTC) : $(date -u +%Y-%m-%dT%H:%M:%SZ)"
  echo "Système : $(uname -srm)"
  if grep -qi microsoft /proc/version 2>/dev/null; then echo "WSL2 : oui"; else echo "WSL2 : non"; fi
  if grep -qw avx /proc/cpuinfo 2>/dev/null; then echo "AVX : oui"; else echo "AVX : non (ou inconnu)"; fi
  echo "Commit testé : $(git -C "$source_depot" rev-parse HEAD 2>/dev/null || echo inconnu)"
} >"$travail/environnement.txt"
{
  echo "\$ docker version"
  docker version 2>&1
  echo
  echo "\$ docker compose version"
  docker compose version 2>&1
} >"$travail/versions.txt"

# ---------- 1. down -v préalable ----------
echo "=== docker compose down -v des projets du dépôt ==="
detail=
{
  for projet in "lmej-test:-f docker-compose.test.yml" "lmej-e2e:-f docker-compose.test.yml -f docker-compose.e2e.yml" \
    "les-maths-en-jouant:-f docker-compose.devpilot.yml"; do
    nom=${projet%%:*}
    read -r -a fichiers <<<"${projet#*:}"
    echo "\$ docker compose -p $nom ${fichiers[*]} down -v --remove-orphans"
    (cd "$source_depot" && docker compose -p "$nom" "${fichiers[@]}" down -v --remove-orphans) 2>&1 || echo "code ≠ 0 ($nom)"
  done
} >"$travail/down.txt"
if grep -q '^code ≠ 0' "$travail/down.txt"; then detail+="$(grep '^code ≠ 0' "$travail/down.txt" | tr '\n' ' '), "; fi
critere "docker compose down -v préalable (lmej-test, lmej-e2e, les-maths-en-jouant)" "$(verdict "$detail")"

# ---------- 2. Copie neuve ----------
echo "=== Copie neuve : $clone (core.autocrlf=true, sans .env) ==="
if ! git clone --quiet --config core.autocrlf=true "$source_depot" "$clone"; then
  echo "ÉCHEC : clone de $source_depot impossible" >&2
  annoter error "ÉCHEC : clone de $source_depot impossible"
  exit 1
fi
{
  echo "\$ git clone --config core.autocrlf=true <dépôt> $clone"
  echo "\$ git -C <clone> config core.autocrlf"
  git -C "$clone" config core.autocrlf
  echo "\$ ls -a <clone> | grep -c '^\\.env\$'"
  find "$clone" -maxdepth 1 -name .env | wc -l
} >"$travail/clone.txt" 2>&1
detail=
case "$clone" in /mnt/*) detail+="copie sous /mnt, " ;; esac
[ "${clone#"$HOME"/}" != "$clone" ] || detail+="copie hors de ~, "
[ ! -e "$clone/.env" ] || detail+=".env présent, "
critere "Copie neuve sous ~ (pas /mnt/c), sans .env" "$(verdict "$detail")"

# ---------- 3 et 4. Commande unique de test, deux fois de suite ----------
# État de mongo relevé pendant l'étape des tests (services attendus sains) : les conteneurs sont supprimés à la fin.
releve_mongo() {
  local id
  id=$(dct ps -q mongo </dev/null 2>/dev/null | head -n 1) || id=""
  echo "\$ docker inspect --format '{{.Config.Image}} {{.State.Health.Status}} {{.State.Status}}' <mongo>"
  if [ -n "$id" ]; then docker inspect --format '{{.Config.Image}} {{.State.Health.Status}} {{.State.Status}}' "$id" 2>&1; else echo "conteneur mongo absent"; fi
  echo "\$ docker compose -p $PROJET -f $FICHIER exec -T mongo mongo --quiet --eval 'db.version()'"
  dct exec -T mongo mongo --quiet --eval 'db.version()' 2>&1 | tr -d '\r'
  echo "\$ docker compose -p $PROJET -f $FICHIER logs --no-color mongo | grep 'Build Info'"
  grep -m 1 'Build Info' < <(dct logs --no-color mongo </dev/null 2>&1) || echo "(ligne « Build Info » absente)"
}

lancer() {
  local n=$1
  local pid code vu=0 journal="$travail/lancement-$n.log" debut
  echo "=== Lancement $n de ./scripts/tests-conteneurs.sh ===" >&2
  debut=$SECONDS
  (cd "$clone" && exec ./scripts/tests-conteneurs.sh) >"$journal" 2>&1 &
  pid=$!
  while kill -0 "$pid" 2>/dev/null; do
    if grep -q '^=== Tests Vitest' "$journal"; then
      releve_mongo >"$travail/mongo-$n.txt"
      vu=1
      break
    fi
    sleep 1
  done
  wait "$pid"
  code=$?
  [ "$vu" = 1 ] || { [ -f "$travail/mongo-$n.txt" ] || echo "État de mongo non relevé : étape des tests jamais atteinte." >"$travail/mongo-$n.txt"; }
  echo "code de sortie : $code ; durée : $((SECONDS - debut)) s" >>"$journal"
  {
    echo "\$ docker ps -a -q --filter $FILTRE"
    docker ps -a -q --filter "$FILTRE" 2>&1
    echo "\$ docker volume ls -q --filter $FILTRE"
    docker volume ls -q --filter "$FILTRE" 2>&1
  } >"$travail/restes-$n.txt"
  echo "$code"
}

restes() { grep -vc '^\$ ' "$travail/restes-$1.txt"; }
# Lignes utiles de la sortie (étapes, santé, versions, bilan Vitest), couleurs retirées.
essentiel() {
  sed -E "s/"$'\033'"\\[[0-9;]*m//g" "$1" |
    grep -E '^===|Services prêts|Serveur MongoDB|Tous les tests|Test Files|^ *Tests |ÉCHEC|Aucun conteneur|code de sortie|already allocated|address already in use' || true
}

code1=$(lancer 1 | tail -n 1)
code2=$(lancer 2 | tail -n 1)

# Critère 1 : mongo 4.4.29 healthy pendant la commande unique (1er lancement, copie neuve).
detail=
[ "$code1" = 0 ] || detail+="code $code1, "
grep -qxF "$IMAGE_MONGO healthy running" "$travail/mongo-1.txt" || detail+="mongo non relevé « $IMAGE_MONGO healthy running », "
critere "Commande unique sur la copie neuve : mongo $IMAGE_MONGO healthy, code 0" "$(verdict "$detail")" \
  "$travail/mongo-1.txt" "$travail/lancement-1.log"

# Critère 2a : version 4.4.x dans les journaux (db.version(), Build Info, sortie Vitest).
detail=
grep -qE '^4\.4\.[0-9]+$' "$travail/mongo-1.txt" || detail+="db.version() ≠ 4.4.x, "
grep -q '"version":"4\.4\.' "$travail/mongo-1.txt" || detail+="Build Info 4.4.x absente des journaux, "
grep -q "Serveur MongoDB des tests d'intégration : 4\.4\." "$travail/lancement-1.log" || detail+="version absente de la sortie Vitest, "
critere "Journaux : version 4.4.x (db.version(), Build Info, tests d'intégration)" "$(verdict "$detail")" \
  "$travail/mongo-1.txt"

# Critère 4 : 2e lancement enchaîné sans nettoyage manuel, sans conflit de port.
detail=
[ "$code2" = 0 ] || detail+="code $code2, "
if grep -qiE 'port is already allocated|address already in use' "$travail/lancement-2.log"; then detail+="conflit de port, "; fi
grep -qxF "$IMAGE_MONGO healthy running" "$travail/mongo-2.txt" || detail+="mongo non healthy, "
for n in 1 2; do [ "$(restes "$n")" = 0 ] || detail+="$(restes "$n") reste(s) après le lancement $n, "; done
critere "2e lancement enchaîné sans nettoyage manuel : code 0, aucun conflit de port, rien ne reste" "$(verdict "$detail")" \
  "$travail/lancement-2.log"

# ---------- 5. buildInfo avec MONGODB_URI_E2E vers le conteneur ----------
echo "=== MONGODB_URI_E2E vers le conteneur mongo (scripts/mongo-e2e.sh) : test buildInfo ==="
(cd "$clone" && bash scripts/mongo-e2e.sh demarrer) >"$travail/mongo-e2e.log" 2>&1
code_mongo_e2e=$?
uri_e2e=$(sed -n 's/^MONGODB_URI_E2E=//p' "$travail/mongo-e2e.log" | tail -n 1)
(
  cd "$clone/server" || exit 1
  npm ci --no-audit --no-fund >/dev/null 2>&1 || { echo "ÉCHEC : npm ci (server)"; exit 1; }
  echo "\$ MONGODB_URI_E2E=$uri_e2e VERSION_E2E_OBLIGATOIRE=1 npx vitest run test/versionE2e.integration.test.js"
  MONGODB_URI_E2E=$uri_e2e VERSION_E2E_OBLIGATOIRE=1 npx vitest run test/versionE2e.integration.test.js
) >"$travail/buildinfo.log" 2>&1
code_buildinfo=$?
echo "code de sortie : $code_buildinfo" >>"$travail/buildinfo.log"
{
  echo "\$ bash scripts/mongo-e2e.sh arreter"
  (cd "$clone" && bash scripts/mongo-e2e.sh arreter) 2>&1
} >>"$travail/mongo-e2e.log"
detail=
[ "$code_mongo_e2e" = 0 ] || detail+="mongo-e2e.sh code $code_mongo_e2e, "
grep -qx 'Service mongo : healthy' "$travail/mongo-e2e.log" || detail+="conteneur non healthy, "
grep -qE '^Version du serveur MongoDB \(db\.version\(\)\) : 4\.4\.' "$travail/mongo-e2e.log" || detail+="version 4.4.x non affichée, "
[ -n "$uri_e2e" ] || detail+="MONGODB_URI_E2E absente, "
[ "$code_buildinfo" = 0 ] || detail+="test buildInfo code $code_buildinfo, "
grep -q 'Serveur MongoDB des tests e2e : 4\.4\.' "$travail/buildinfo.log" || detail+="buildInfo 4.4.x absent, "
critere "Test buildInfo « 4.4. » avec MONGODB_URI_E2E vers le conteneur mongo" "$(verdict "$detail")" \
  "$travail/mongo-e2e.log" "$travail/buildinfo.log"

# ---------- 6. mongod suspendu pendant l'attente ----------
echo "=== mongod suspendu pendant l'attente (scripts/forcer-echecs-conteneurs.sh attente-mongo) ==="
debut=$SECONDS
(cd "$clone" && DOSSIER_PREUVES="$travail/echecs" ./scripts/forcer-echecs-conteneurs.sh attente-mongo) >"$travail/panne.log" 2>&1
code_panne=$?
duree_panne=$((SECONDS - debut))
cas="$travail/echecs/attente-mongo.log"
[ -f "$cas" ] || : >"$cas"
{
  echo "\$ docker ps -a -q --filter $FILTRE"
  docker ps -a -q --filter "$FILTRE" 2>&1
  echo "\$ docker volume ls -q --filter $FILTRE"
  docker volume ls -q --filter "$FILTRE" 2>&1
  echo "\$ pgrep -fa 'docker compose -p $PROJET'"
  if command -v pgrep >/dev/null; then pgrep -fa "docker compose -p $PROJET" 2>&1 || true; else echo "\$ (pgrep absent : processus non contrôlés)"; fi
} >"$travail/restes-panne.txt"
detail=
[ "$code_panne" = 0 ] || detail+="échec forcé non obtenu (code $code_panne), "
grep -q "mongod suspendu pendant l'attente" "$cas" || detail+="mongod non suspendu, "
grep -qF 'ÉCHEC : service mongo (état : running, santé : unhealthy)' "$cas" || detail+="mongo non nommé unhealthy, "
! grep -q 'Délai de démarrage dépassé' "$cas" || detail+="attente arrêtée par son délai et non par unhealthy, "
grep -qE '^code de sortie : [1-9]' "$cas" || detail+="code ≠ 0 absent, "
grep -q 'Aucun conteneur ni volume du projet lmej-test.' "$cas" || detail+="nettoyage non constaté, "
[ "$(grep -vc '^\$ ' "$travail/restes-panne.txt")" = 0 ] || detail+="conteneur, volume ou processus Compose restant, "
critere "mongo suspendu pendant l'attente : unhealthy, attente arrêtée proprement, mongo nommé" "$(verdict "$detail")" \
  "$travail/panne.log"

# ---------- Critère 5 : suite complète verte ----------
detail=
for n in 1 2; do grep -q 'Tous les tests Vitest passent.' "$travail/lancement-$n.log" || detail+="lancement $n non vert, "; done
critere "Suite de tests complète verte sur le poste (deux lancements)" "$(verdict "$detail")" \
  "$travail/lancement-1.log" "$travail/lancement-2.log"

# ---------- 7. Fichier de preuve ----------
bloc() { echo '```text'; cat "$@"; echo '```'; }
statut=CONFORME
for c in "${criteres[@]}"; do [ "${c#*|}" = OK ] || statut="NON CONFORME"; done
mkdir -p "$(dirname "$sortie_preuve")"
{
  echo "# Preuve : MongoDB 4.4 en bonne santé sur le poste WSL2"
  echo
  echo "Statut : $statut"
  echo
  echo "Fichier généré par \`./scripts/preuve-mongodb-44.sh\` (sorties brutes, sans secret ; le dossier personnel est"
  echo "remplacé par « ~ »). Pièce jointe de la preuve #209 ([wsl2-redeploiement.md](wsl2-redeploiement.md)). Commande"
  echo "unique de test : \`./scripts/tests-conteneurs.sh\` (projet \`$PROJET\`, image \`$IMAGE_MONGO\`)."
  echo
  echo "Validation de la story #218 : par la preuve de mise en service ([mise-en-service/README.md](mise-en-service/README.md)),"
  echo "qui relève une seule fois la version du serveur MongoDB sur le poste ; aucun second relevé n'est exigé ici."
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
  echo "## Nettoyage préalable (down -v)"
  echo
  bloc "$travail/down.txt"
  echo
  echo "## Copie neuve"
  echo
  bloc "$travail/clone.txt"
  for n in 1 2; do
    echo
    echo "## Lancement $n de la commande unique de test"
    echo
    echo "État de mongo relevé pendant l'étape des tests :"
    echo
    bloc "$travail/mongo-$n.txt"
    echo
    echo "Lignes essentielles de la sortie ($(wc -l <"$travail/lancement-$n.log" | tr -d ' ') lignes au total) :"
    echo
    essentiel "$travail/lancement-$n.log" | bloc
    echo
    echo "Fin de la sortie (60 dernières lignes) :"
    echo
    tail -n 60 "$travail/lancement-$n.log" | bloc
    echo
    echo "Restes du projet après le lancement :"
    echo
    bloc "$travail/restes-$n.txt"
  done
  echo
  echo "## Test buildInfo avec MONGODB_URI_E2E"
  echo
  bloc "$travail/mongo-e2e.log"
  echo
  bloc "$travail/buildinfo.log"
  echo
  echo "## mongod suspendu pendant l'attente"
  echo
  echo "Durée totale (copie et construction comprises) : $duree_panne s ; code du script : $code_panne"
  echo
  bloc "$travail/panne.log"
  echo
  echo "Sortie de la commande unique pendant ce cas :"
  echo
  bloc "$cas"
  echo
  echo "Après l'échec :"
  echo
  bloc "$travail/restes-panne.txt"
} >"$travail/preuve.md"

sed -i "s#$HOME#~#g" "$travail/preuve.md"
cp "$travail/preuve.md" "$sortie_preuve"
echo
printf '%s\n' "${criteres[@]}" | sed 's/|/ : /'
echo "Statut : $statut — preuve écrite dans $sortie_preuve"
annoter notice "Statut : $statut (commit $(git -C "$source_depot" rev-parse --short HEAD 2>/dev/null || echo inconnu))"
[ "$statut" = CONFORME ]
