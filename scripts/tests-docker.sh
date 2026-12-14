#!/usr/bin/env bash
# Suite de tests conteneurisée (docker-compose.test.yml), même commande en local et en CI :
#   npm run test:docker              → construire, démarrer, tester, puis nettoyer (toujours)
#   npm run test:docker:construire   → images construites une à une : « Échec de construction de l'image <service> »
#   npm run test:docker:demarrer     → mongo, api, front démarrés et sains (--wait) ; sinon diagnostic (service + logs)
#   npm run test:docker:tester       → toute la suite Vitest (service « tests ») ; code ≠ 0 si un test échoue
#   npm run test:docker:nettoyer     → docker compose down -v (conteneurs, réseau et volumes supprimés)
# Aucune configuration propre à la CI : seules les valeurs de .env (copié de .env.example) et les défauts du fichier.
set -uo pipefail
cd "$(dirname "$0")/.."

FICHIER=docker-compose.test.yml
COMPOSE=(docker compose -f "$FICHIER")
# Images téléchargées (image:) puis construites (build:) ; testé contre docker-compose.test.yml.
IMAGES_TELECHARGEES=(mongo)
IMAGES_CONSTRUITES=(api front tests)
# Services à démarrer et attendre (healthcheck) avant les tests.
SERVICES_DEMARRES=(mongo api front)

echec() {
  echo "$1" >&2
  # Annotation visible dans le résumé GitHub Actions (simple ligne de texte ailleurs).
  if [ "${GITHUB_ACTIONS:-}" = true ]; then echo "::error title=Tests Docker::$1"; fi
  exit 1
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

demarrer() {
  echo "=== Démarrage : ${SERVICES_DEMARRES[*]} (attente des contrôles de santé) ==="
  if ! "${COMPOSE[@]}" up --detach --wait "${SERVICES_DEMARRES[@]}"; then
    bash scripts/diagnostic-conteneurs.sh "$FICHIER" "${SERVICES_DEMARRES[@]}"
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
