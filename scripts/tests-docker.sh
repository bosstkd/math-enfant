#!/usr/bin/env bash
# Suite de tests conteneurisée (docker-compose.test.yml), même commande en local et en CI :
#   npm run test:docker              → construire, démarrer, tester, puis nettoyer (toujours)
#   npm run test:docker:construire   → images construites une à une : « Échec de construction de l'image <service> »
#   npm run test:docker:demarrer     → mongo, api, front démarrés et sains (--wait) en DELAI_DEMARRAGE secondes au plus
#                                      (défaut 300) ; sinon diagnostic (service + logs)
#   npm run test:docker:tester       → toute la suite Vitest (service « tests ») ; code ≠ 0 si un test échoue
#   npm run test:docker:nettoyer     → docker compose down -v (conteneurs, réseau et volumes supprimés)
# Aucune configuration propre à la CI ni fichier .env requis : chaque variable du fichier a sa valeur de test par
# défaut (un .env copié de .env.example donne les mêmes valeurs).
# Docker inutilisable (absent, socket refusé, démon arrêté, Compose v2 absent) : cause nommée avant toute étape.
set -uo pipefail
cd "$(dirname "$0")/.."

FICHIER=docker-compose.test.yml
COMPOSE=(docker compose -f "$FICHIER")
# Images téléchargées (image:) puis construites (build:) ; testé contre docker-compose.test.yml.
IMAGES_TELECHARGEES=(mongo mongo-compat)
IMAGES_CONSTRUITES=(api front tests)
# Services à démarrer et attendre (healthcheck) avant les tests.
SERVICES_DEMARRES=(mongo mongo-compat api front)
# Limite de temps du démarrage (secondes), appliquée par le script lui-même : l’option « wait-timeout » de up est absente des
# anciennes versions de Compose, et un service bloqué en « starting » attendrait sinon la limite du job CI.
DELAI_DEMARRAGE=${DELAI_DEMARRAGE:-300}
CODE_DELAI_DEPASSE=124

echec() {
  echo "$1" >&2
  # Annotation visible dans le résumé GitHub Actions (simple ligne de texte ailleurs).
  if [ "${GITHUB_ACTIONS:-}" = true ]; then echo "::error title=Tests Docker::$1"; fi
  exit 1
}

# Docker utilisable ? (scripts/etat-docker.sh) Sinon : cause exacte et marche à suivre, au lieu d'un faux
# « échec de construction ».
verifier_docker() {
  local etat conseil
  conseil=$(bash scripts/etat-docker.sh 2>&1 >/dev/null)
  etat=$(bash scripts/etat-docker.sh 2>/dev/null) && return 0
  echec "Docker inutilisable ($etat) : $conseil"
}

# MongoDB 5+ (donc mongo:8) exige un processeur avec AVX : sans AVX, le conteneur « mongo » s'arrête aussitôt
# (« Illegal instruction », code 132). Simple avertissement : le démon Docker peut tourner sur une autre machine.
avertir_avx() {
  local cpu=${FICHIER_CPU:-/proc/cpuinfo}
  [ -z "${DOCKER_HOST:-}" ] && [ -r "$cpu" ] || return 0
  grep -qw avx "$cpu" && return 0
  echo "Attention : processeur sans AVX (WSL2 : AVX masqué par l'hyperviseur ?) : MongoDB 8 ne pourra pas démarrer." >&2
}

construire() {
  echo "=== Construction des images ($FICHIER) ==="
  for service in "${IMAGES_TELECHARGEES[@]}"; do
    "${COMPOSE[@]}" pull "$service" || echec "Échec de construction de l'image $service (téléchargement impossible)"
  done
  for service in "${IMAGES_CONSTRUITES[@]}"; do
    echo "--- image $service ---"
    "${COMPOSE[@]}" build "$service" || echec "Échec de construction de l'image $service"
  done
  echo "Images construites : ${IMAGES_TELECHARGEES[*]} ${IMAGES_CONSTRUITES[*]}"
}

# avec_delai <secondes> <commande...> : lance la commande et l'interrompt (code 124) si elle dure plus longtemps.
# Bash seul (pas de « timeout » de coreutils, absent de macOS).
avec_delai() {
  local delai=$1 ecoule=0 pid
  shift
  "$@" &
  pid=$!
  while kill -0 "$pid" 2>/dev/null; do
    if [ "$ecoule" -ge "$delai" ]; then
      kill "$pid" 2>/dev/null
      wait "$pid" 2>/dev/null
      return "$CODE_DELAI_DEPASSE"
    fi
    sleep 1
    ecoule=$((ecoule + 1))
  done
  wait "$pid"
}

demarrer() {
  [[ "$DELAI_DEMARRAGE" =~ ^[1-9][0-9]*$ ]] || echec "DELAI_DEMARRAGE invalide ($DELAI_DEMARRAGE) : nombre de secondes attendu"
  avertir_avx
  echo "=== Démarrage : ${SERVICES_DEMARRES[*]} (attente des contrôles de santé, $DELAI_DEMARRAGE s au plus) ==="
  avec_delai "$DELAI_DEMARRAGE" "${COMPOSE[@]}" up --detach --wait "${SERVICES_DEMARRES[@]}"
  local code=$?
  if [ "$code" != 0 ]; then
    bash scripts/diagnostic-conteneurs.sh "$FICHIER" "${SERVICES_DEMARRES[@]}"
    if [ "$code" = "$CODE_DELAI_DEPASSE" ]; then
      echec "Délai de démarrage dépassé ($DELAI_DEMARRAGE s) : conteneurs encore en démarrage (voir le diagnostic ci-dessus)"
    fi
    echec "Échec du démarrage des conteneurs (voir le diagnostic ci-dessus)"
  fi
  echo "Services prêts : ${SERVICES_DEMARRES[*]}"
}

tester() {
  echo "=== Tests Vitest (service tests) ==="
  "${COMPOSE[@]}" run --rm -T tests
  local code=$?
  [ "$code" = 0 ] || echec "Échec des tests Vitest (code $code) : voir la sortie ci-dessus"
  echo "Tous les tests Vitest passent."
}

nettoyer() {
  echo "=== Nettoyage (docker compose down -v) ==="
  "${COMPOSE[@]}" down -v --remove-orphans
}

case "${1:-tout}" in
  construire | demarrer | tester | nettoyer | tout) verifier_docker ;;
esac

case "${1:-tout}" in
  construire) construire ;;
  demarrer) demarrer ;;
  tester) tester ;;
  nettoyer) nettoyer ;;
  tout)
    # Sous-shell : un échec (exit) d'une étape n'empêche jamais le nettoyage ; son code est conservé.
    (construire && demarrer && tester)
    code=$?
    nettoyer
    exit "$code"
    ;;
  *)
    echo "Usage : $0 [construire|demarrer|tester|nettoyer|tout]" >&2
    exit 2
    ;;
esac
