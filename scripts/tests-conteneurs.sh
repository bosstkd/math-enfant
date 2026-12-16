#!/usr/bin/env bash
# Suite de tests conteneurisée (docker-compose.test.yml) : SEUL script de la commande de test, même commande en local
# et en CI (job « tests » : « ./scripts/tests-conteneurs.sh », sans argument), rejouable à volonté sans nettoyage manuel.
# Alias npm : npm run test:docker[:étape] = ./scripts/tests-conteneurs.sh [étape].
#   npm run test:docker              → nettoyer (down -v) avant, construire, up --build --wait, run du service tests ;
#                                      nettoyage final par trap EXIT, qui conserve le code de sortie d'origine
#   npm run test:docker:construire   → images construites une à une : « Échec de construction de l'image <service> »
#   npm run test:docker:demarrer     → up --build --wait de mongo, api, front (sains) en
#                                      DELAI_DEMARRAGE secondes au plus (défaut 300) ; sinon diagnostic (service + logs)
#   npm run test:docker:tester       → toute la suite Vitest (run du service « tests ») ; code ≠ 0 si un test échoue,
#                                      avec diagnostic (service arrêté ou non sain nommé, sinon « tests »)
# Tout échec affiche « ÉCHEC : service <nom> » (+ ps et logs pour un conteneur) AVANT le nettoyage du trap.
#   npm run test:docker:nettoyer     → down -v --remove-orphans, puis contrôle : aucun conteneur ni volume du projet
# Projet Compose fixe « lmej-test » (-p) : chaque lancement retrouve et supprime les restes du précédent (même
# interrompu), sans toucher aux autres projets. Aucun port publié (réseau interne) : un MongoDB local sur 27017
# ne gêne pas.
# Aucune configuration propre à la CI ni fichier .env requis : chaque variable du fichier a sa valeur de test par
# défaut (un .env copié de .env.example donne les mêmes valeurs).
# Docker inutilisable (absent, socket refusé, démon arrêté, Compose v2 absent) : cause nommée avant toute étape.
set -euo pipefail
cd "$(dirname "$0")/.."

FICHIER=docker-compose.test.yml
PROJET=lmej-test
COMPOSE=(docker compose -p "$PROJET" -f "$FICHIER")
# Images téléchargées (image:) puis construites (build:) ; testé contre docker-compose.test.yml.
IMAGES_TELECHARGEES=(mongo)
IMAGES_CONSTRUITES=(api front tests)
# Services à démarrer et attendre (healthcheck) avant les tests.
SERVICES_DEMARRES=(mongo api front)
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
  conseil=$(bash scripts/etat-docker.sh 2>&1 >/dev/null) || true
  etat=$(bash scripts/etat-docker.sh 2>/dev/null) && return 0
  echec "Docker inutilisable ($etat) : $conseil"
}

construire() {
  echo "=== Construction des images ($FICHIER, projet $PROJET) ==="
  for service in "${IMAGES_TELECHARGEES[@]}"; do
    "${COMPOSE[@]}" pull "$service" || echec "Échec de construction de l'image $service (téléchargement impossible)"
  done
  for service in "${IMAGES_CONSTRUITES[@]}"; do
    echo "--- image $service ---"
    if ! "${COMPOSE[@]}" build "$service"; then
      echo "ÉCHEC : service $service (construction de l'image, voir la sortie du build ci-dessus)" >&2
      echec "Échec de construction de l'image $service"
    fi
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
      kill "$pid" 2>/dev/null || true
      wait "$pid" 2>/dev/null || true
      return "$CODE_DELAI_DEPASSE"
    fi
    sleep 1
    ecoule=$((ecoule + 1))
  done
  wait "$pid"
}

# Diagnostic après un échec (démarrage ou tests), AVANT tout nettoyage (appelé avant « echec », donc avant le trap
# EXIT) : pour chaque service non sain ou arrêté (lu dans « docker compose ps --format json »),
# « ÉCHEC : service <nom> », « docker compose -p lmej-test ps » et ses 50 dernières lignes de logs
# (scripts/diagnostic-conteneurs.sh). Tous sains : le service <par_defaut> (s'il est donné) est mis en cause.
diagnostiquer() {
  local par_defaut=${1:-}
  bash scripts/diagnostic-conteneurs.sh -p "$PROJET" "$FICHIER" "${SERVICES_DEMARRES[@]}" && [ -n "$par_defaut" ] || return 0
  echo "ÉCHEC : service $par_defaut (services ${SERVICES_DEMARRES[*]} sains ; sortie de $par_defaut ci-dessus)" >&2
  echo "--- docker compose -p $PROJET ps ---"
  "${COMPOSE[@]}" ps --all || true
}

demarrer() {
  [[ "$DELAI_DEMARRAGE" =~ ^[1-9][0-9]*$ ]] || echec "DELAI_DEMARRAGE invalide ($DELAI_DEMARRAGE) : nombre de secondes attendu"
  echo "=== Démarrage : ${SERVICES_DEMARRES[*]} (attente des contrôles de santé, $DELAI_DEMARRAGE s au plus) ==="
  local code=0
  avec_delai "$DELAI_DEMARRAGE" "${COMPOSE[@]}" up --detach --build --wait "${SERVICES_DEMARRES[@]}" || code=$?
  if [ "$code" != 0 ]; then
    diagnostiquer
    if [ "$code" = "$CODE_DELAI_DEPASSE" ]; then
      echec "Délai de démarrage dépassé ($DELAI_DEMARRAGE s) : conteneurs encore en démarrage (voir le diagnostic ci-dessus)"
    fi
    echec "Échec du démarrage des conteneurs (voir le diagnostic ci-dessus)"
  fi
  echo "Services prêts : ${SERVICES_DEMARRES[*]}"
}

# Tests en échec d'après la sortie (couleurs retirées, sans doublon, 10 au plus) : lignes « FAIL … » de Vitest et
# lignes « ✘  n [moteur] › fichier:ligne › titre (durée) » du rapporteur « list » de Playwright (story #261 : les
# tests navigateur de l'image de test, propres au vrai Docker, sont nommés eux aussi ; durée retirée).
tests_en_echec() {
  sed -E "s/"$'\033'"\\[[0-9;]*m//g" "$1" \
    | sed -nE -e 's/^[[:space:]]*FAIL[[:space:]]+//p' \
      -e '/^[[:space:]]*✘[[:space:]]+[0-9]+[[:space:]]/{s/^[[:space:]]*✘[[:space:]]+[0-9]+[[:space:]]+//;s/[[:space:]]+\([0-9.]+(ms|s|m)\)[[:space:]]*$//;p;}' \
    | awk '!vu[$0]++' | head -n 10
}

# Suites en échec nommées par tests/lancer-tests.sh (« SUITE EN ÉCHEC : <suite> ») : visibles même sans test nommé.
suites_en_echec() {
  sed -nE 's/^SUITE EN ÉCHEC : (.+)$/\1/p' "$1" | awk '!vu[$0]++'
}

tester() {
  echo "=== Tests Vitest (service tests) ==="
  local code=0 journal_tests test
  journal_tests=$(mktemp)
  "${COMPOSE[@]}" run --rm -T tests 2>&1 | tee "$journal_tests" || code=$?
  if [ "$code" != 0 ]; then
    # Chaque test en échec nommé (et annoté en CI : lisible sans jeton par l'API GitHub, relu par
    # scripts/constater-ci-main.sh, alors que les journaux complets du job exigent une authentification).
    while IFS= read -r test; do
      echo "Test en échec : $test" >&2
      if [ "${GITHUB_ACTIONS:-}" = true ]; then echo "::error title=Test en échec::$test"; fi
    done < <(tests_en_echec "$journal_tests")
    while IFS= read -r test; do
      echo "Suite en échec : $test" >&2
      if [ "${GITHUB_ACTIONS:-}" = true ]; then echo "::error title=Suite en échec::$test"; fi
    done < <(suites_en_echec "$journal_tests")
    rm -f "$journal_tests"
    # Un service arrêté pendant les tests (ex. « docker compose stop mongo ») est nommé ; sinon : service tests.
    diagnostiquer tests
    echec "Échec des tests Vitest (code $code) : voir la sortie et le diagnostic ci-dessus"
  fi
  rm -f "$journal_tests"
  echo "Tous les tests Vitest passent."
}

# Restes du projet (conteneurs, volumes) : rien ne doit survivre à un nettoyage.
restes() {
  docker ps -a -q --filter "label=com.docker.compose.project=$PROJET"
  docker volume ls -q --filter "label=com.docker.compose.project=$PROJET"
}

nettoyer() {
  echo "=== Nettoyage (docker compose -p $PROJET down -v) ==="
  "${COMPOSE[@]}" down -v --remove-orphans || echec "Échec du nettoyage (docker compose -p $PROJET down -v)"
  local reste
  reste=$(restes) || echec "Contrôle du nettoyage impossible (docker ps / docker volume ls)"
  [ -z "$reste" ] || echec "Nettoyage incomplet : conteneurs ou volumes du projet $PROJET encore présents : $(echo $reste)"
  echo "Aucun conteneur ni volume du projet $PROJET."
}

# Nettoyage final (trap EXIT) : toujours exécuté, sans jamais masquer le code d'origine ; un échec du nettoyage
# lui-même fait échouer une exécution qui avait réussi.
nettoyer_a_la_sortie() {
  local code=$? code_nettoyage=0
  trap - EXIT
  (nettoyer) || code_nettoyage=$?
  if [ "$code" = 0 ]; then code=$code_nettoyage; fi
  exit "$code"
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
    # Restes d'un lancement précédent (interrompu, autre copie du dépôt) supprimés avant de commencer.
    nettoyer
    trap nettoyer_a_la_sortie EXIT
    trap 'exit 130' INT
    trap 'exit 143' TERM
    construire
    demarrer
    tester
    ;;
  *)
    echo "Usage : $0 [construire|demarrer|tester|nettoyer|tout]" >&2
    exit 2
    ;;
esac
