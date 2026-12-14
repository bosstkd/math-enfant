#!/usr/bin/env bash
# MongoDB 4.4.29 des tests Playwright (job CI « e2e ») : service « mongo » de docker-compose.test.yml (image
# mongo:4.4.29, seule version du dépôt), publié sur 127.0.0.1:${PORT_MONGO_E2E:-27018} par docker-compose.e2e.yml,
# projet Compose distinct « lmej-e2e ».
#   scripts/mongo-e2e.sh demarrer : up --detach --wait mongo, état « healthy » contrôlé et affiché, version du
#     serveur lue dans le conteneur (client « mongo » de MongoDB 4.4 : db.version()) et affichée dans le journal,
#     « 4.4. » exigé ; puis l'adresse à donner à MONGODB_URI_E2E affichée (celle de l'étape Playwright du job e2e).
#   scripts/mongo-e2e.sh arreter : down -v --remove-orphans (toujours, même après un échec).
# Échec : « ÉCHEC : service mongo (…) » sur stderr (+ ::error:: sous GitHub Actions), état et 50 lignes de logs.
set -euo pipefail
cd "$(dirname "$0")/.."

PROJET=lmej-e2e
PORT="${PORT_MONGO_E2E:-27018}"
BASE=maths-en-jouant-e2e

compose() { docker compose -p "$PROJET" -f docker-compose.test.yml -f docker-compose.e2e.yml "$@"; }

echouer() {
  echo "ÉCHEC : service mongo ($1)" >&2
  if [ "${GITHUB_ACTIONS:-}" = true ]; then echo "::error title=mongo-e2e::ÉCHEC : service mongo ($1)"; fi
  compose ps --all || true
  compose logs --no-color --tail=50 mongo || true
  exit 1
}

demarrer() {
  compose up --detach --wait mongo || echouer "démarrage ou healthcheck en échec"
  local conteneur sante version uri
  conteneur="$(compose ps -q mongo)"
  [ -n "$conteneur" ] || echouer "conteneur absent"
  sante="$(docker inspect --format '{{.State.Health.Status}}' "$conteneur")"
  echo "Service mongo : $sante"
  [ "$sante" = healthy ] || echouer "santé : $sante"
  version="$(compose exec -T mongo mongo --quiet --eval 'db.version()' | tr -d '\r[:space:]' || true)"
  echo "Version du serveur MongoDB (db.version()) : $version"
  case "$version" in
    4.4.*) ;;
    *) echouer "version ${version:-inconnue} au lieu de 4.4.x" ;;
  esac
  uri="mongodb://127.0.0.1:${PORT}/${BASE}"
  echo "MONGODB_URI_E2E=$uri"
}

arreter() {
  compose down -v --remove-orphans
}

case "${1:-}" in
  demarrer) demarrer ;;
  arreter) arreter ;;
  *) echo "Usage : $0 demarrer|arreter" >&2; exit 2 ;;
esac
