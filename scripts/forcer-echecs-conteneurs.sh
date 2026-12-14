#!/usr/bin/env bash
# Rejoue, avec le vrai Docker, les échecs forcés de la commande de test (scripts/tests-conteneurs.sh) et vérifie
# que chacun donne un code ≠ 0 et nomme le service en cause (« ÉCHEC : service <nom> ») :
#   arret-mongo   → « docker compose stop mongo » pendant les tests                      → service mongo
#   sante-mongo   → healthcheck de mongo remplacé par une commande qui échoue toujours     → service mongo
#   build-api     → étape « RUN exit 1 » ajoutée à server/Dockerfile (image du service api) → service api
#   attente-mongo → (story #218, hors cas par défaut) mongod suspendu (« docker kill --signal STOP ») PENDANT
#                   l'attente du démarrage (up --wait), avant son premier contrôle de santé : le healthcheck réel
#                   (client « mongo » de MongoDB 4.4, commande inchangée) n'obtient plus de réponse, le conteneur
#                   passe « unhealthy », l'attente s'arrête (code ≠ 0) et nomme mongo ; nettoyage complet ensuite.
#                   Dans la copie seulement, le healthcheck de mongo est espacé (interval 30s, retries 3) pour que la
#                   suspension précède à coup sûr le premier contrôle (sinon mongo serait déjà « healthy »).
# Chaque cas tourne sur une copie neuve du dépôt (git ls-files, sans .env), jamais sur le dépôt lui-même.
# Sorties complètes gardées en preuve dans DOSSIER_PREUVES (défaut : dossier temporaire affiché), <cas>.log.
# Chaque sortie commence par « Docker (serveur) : <version> » (démon réel interrogé) ; à la fin, les preuves sont
# relues par le mode --verifier, utilisable seul sur un artefact téléchargé (« preuves-echecs-forces » de la CI) :
#   ./scripts/forcer-echecs-conteneurs.sh --verifier <dossier>   → OK/KO par cas, code 0 si les trois sont prouvés
#   (version réelle du démon, code ≠ 0, « ÉCHEC : service <nom> » et marque propre au cas).
# Usage : ./scripts/forcer-echecs-conteneurs.sh [cas...]   (défaut : les trois premiers ; --verifier aussi)
# Code : 0 si chaque cas échoue comme attendu, 1 sinon. Projet Compose lmej-test : à ne pas lancer pendant un
# « npm run test:docker ».
set -uo pipefail
racine=$(cd "$(dirname "$0")/.." && pwd)
CAS_CONNUS=(arret-mongo sante-mongo build-api)
# Cas jouables à la demande seulement (ni par défaut, ni exigés par --verifier) : scripts/preuve-mongodb-44.sh.
CAS_SUPPLEMENTAIRES=(attente-mongo)
MARQUE_ATTENTE='mongod suspendu pendant l'"'"'attente (échec forcé)'
# Attente de l'étape des tests avant d'arrêter mongo (construction + démarrage compris), en secondes.
ATTENTE_TESTS=${ATTENTE_TESTS:-1200}

service_attendu() {
  case "$1" in
    arret-mongo | sante-mongo | attente-mongo) echo mongo ;;
    build-api) echo api ;;
  esac
}

# Copie neuve du dépôt (fichiers suivis et nouveaux non ignorés), comme verifier-readme-tests-docker.sh.
copier() {
  local copie=$1
  mkdir -p "$copie"
  while IFS= read -r -d '' f; do
    if [ -e "$racine/$f" ]; then printf '%s\0' "$f"; fi
  done < <(git -C "$racine" ls-files --cached --others --exclude-standard -z) |
    tar -C "$racine" --null -T - -cf - | tar -C "$copie" -xf -
}

# Marque propre à chaque cas dans sa sortie (preuve que l'échec vient bien de la cause forcée).
marque_attendue() {
  case "$1" in
    arret-mongo) echo 'stop mongo (échec forcé)' ;;
    sante-mongo) echo 'santé : unhealthy' ;;
    build-api) echo "Échec de construction de l'image api" ;;
    attente-mongo) echo "$MARQUE_ATTENTE" ;;
  esac
}

# Relit les preuves d'un dossier (<cas>.log) ; code 0 si chacun des cas connus est prouvé par le vrai Docker.
verifier_preuves() {
  local dossier=$1 cas fichier attendu manque code=0
  for cas in "${CAS_CONNUS[@]}"; do
    fichier="$dossier/$cas.log"
    attendu=$(service_attendu "$cas")
    manque=""
    if [ ! -s "$fichier" ]; then
      manque="sortie absente"
    else
      grep -qE '^Docker \(serveur\) : [0-9]' "$fichier" || manque+="version du démon Docker absente ; "
      grep -qE '^code de sortie : [1-9]' "$fichier" || manque+="code ≠ 0 absent ; "
      grep -qF "ÉCHEC : service $attendu" "$fichier" || manque+="« ÉCHEC : service $attendu » absent ; "
      grep -qF "$(marque_attendue "$cas")" "$fichier" || manque+="« $(marque_attendue "$cas") » absent ; "
    fi
    if [ -z "$manque" ]; then
      echo "Preuve OK $cas : $(grep -m1 '^Docker (serveur)' "$fichier"), $(grep -m1 '^code de sortie' "$fichier"), $(grep -m1 -F "ÉCHEC : service $attendu" "$fichier")"
    else
      echo "Preuve KO $cas : ${manque% ; }" >&2
      if [ "${GITHUB_ACTIONS:-}" = true ]; then echo "::error title=Preuve $cas::${manque% ; }"; fi
      code=1
    fi
  done
  return "$code"
}

if [ "${1:-}" = --verifier ]; then
  verifier_preuves "${2:?Usage : $0 --verifier <dossier de preuves>}"
  exit $?
fi

preuves=${DOSSIER_PREUVES:-$(mktemp -d)}
mkdir -p "$preuves"
travail=$(mktemp -d)
trap 'rm -rf "$travail"' EXIT

# Modification volontaire de la copie ; échoue si le fichier visé n'a plus la forme attendue.
casser() {
  local cas=$1 copie=$2
  case "$cas" in
    sante-mongo)
      grep -q '"mongo", "--quiet"' "$copie/docker-compose.test.yml" || return 1
      sed -i.orig 's/test: \["CMD", "mongo", "--quiet".*\]/test: ["CMD", "false"]/' "$copie/docker-compose.test.yml"
      grep -q 'test: \["CMD", "false"\]' "$copie/docker-compose.test.yml"
      ;;
    build-api)
      printf '\n# Échec forcé (scripts/forcer-echecs-conteneurs.sh)\nRUN echo "build du serveur volontairement cassé" && exit 1\n' >>"$copie/server/Dockerfile"
      ;;
    attente-mongo)
      # Healthcheck de mongo espacé dans le bloc du service mongo seulement (mongo-compat intact), commande gardée.
      awk '
        /^  [a-z-]+:$/ { dans = ($0 == "  mongo:") }
        dans && /^      interval: / { print "      interval: 30s"; next }
        dans && /^      retries: / { print "      retries: 3"; next }
        { print }
        $0 == "  mongo:" { print "    # Échec forcé attente-mongo (scripts/forcer-echecs-conteneurs.sh)" }
      ' "$copie/docker-compose.test.yml" >"$copie/docker-compose.test.yml.attente" &&
        mv "$copie/docker-compose.test.yml.attente" "$copie/docker-compose.test.yml"
      grep -q 'Échec forcé attente-mongo' "$copie/docker-compose.test.yml" &&
        grep -q '"mongo", "--quiet"' "$copie/docker-compose.test.yml" &&
        grep -q '^      interval: 30s$' "$copie/docker-compose.test.yml"
      ;;
    arret-mongo) return 0 ;;
  esac
}

# Lance la commande de test dans la copie ; pour arret-mongo, arrête mongo dès que l'étape des tests commence.
lancer() {
  local cas=$1 copie=$2 sortie=$3 pid ecoule=0
  # Ajout (>>) : les lignes écrites ici pendant l'exécution ne sont pas écrasées par celles de la commande.
  : >"$sortie"
  local version
  version=$(docker version --format '{{.Server.Version}}' 2>/dev/null) || version=""
  echo "Docker (serveur) : ${version:-inconnu}" >>"$sortie"
  (cd "$copie" && exec bash scripts/tests-conteneurs.sh) >>"$sortie" 2>&1 &
  pid=$!
  if [ "$cas" = arret-mongo ]; then
    while kill -0 "$pid" 2>/dev/null && ! grep -q '^=== Tests Vitest' "$sortie" && [ "$ecoule" -lt "$ATTENTE_TESTS" ]; do
      sleep 1
      ecoule=$((ecoule + 1))
    done
    if grep -q '^=== Tests Vitest' "$sortie"; then
      echo "--- docker compose stop mongo (échec forcé) ---" >>"$sortie"
      (cd "$copie" && docker compose -p lmej-test -f docker-compose.test.yml stop mongo) >>"$sortie" 2>&1
    fi
  fi
  if [ "$cas" = attente-mongo ]; then
    suspendre_mongo "$copie" "$sortie" "$pid"
  fi
  wait "$pid"
}

# attente-mongo : dès que le conteneur mongo tourne (pendant « up --wait »), mongod (PID 1) est suspendu par SIGSTOP.
# Le conteneur reste « running » mais ne répond plus : le healthcheck réel échoue jusqu'à « unhealthy ».
suspendre_mongo() {
  local copie=$1 sortie=$2 pid=$3 ecoule=0 id=""
  while kill -0 "$pid" 2>/dev/null && [ "$ecoule" -lt "$ATTENTE_TESTS" ]; do
    if grep -q '^=== Démarrage' "$sortie"; then
      id=$(cd "$copie" && docker compose -p lmej-test -f docker-compose.test.yml ps -q mongo </dev/null 2>/dev/null | head -n 1) || id=""
      if [ -n "$id" ] && [ "$(docker inspect --format '{{.State.Running}}' "$id" 2>/dev/null)" = true ]; then
        echo "--- $MARQUE_ATTENTE : docker kill --signal STOP $id ---" >>"$sortie"
        docker kill --signal STOP "$id" >>"$sortie" 2>&1
        return 0
      fi
    fi
    sleep 1
    ecoule=$((ecoule + 1))
  done
}

cas_choisis=("$@")
[ ${#cas_choisis[@]} -gt 0 ] || cas_choisis=("${CAS_CONNUS[@]}")
for cas in "${cas_choisis[@]}"; do
  [ -n "$(service_attendu "$cas")" ] || { echo "Cas inconnu : $cas (connus : ${CAS_CONNUS[*]} ${CAS_SUPPLEMENTAIRES[*]})" >&2; exit 2; }
done

resultat=0
for cas in "${cas_choisis[@]}"; do
  attendu=$(service_attendu "$cas")
  copie="$travail/$cas"
  sortie="$preuves/$cas.log"
  echo "=== Cas $cas (service attendu : $attendu) ==="
  copier "$copie" || { echo "KO $cas : copie du dépôt impossible" >&2; resultat=1; continue; }
  casser "$cas" "$copie" || { echo "KO $cas : modification impossible (fichier changé ?)" >&2; resultat=1; continue; }
  lancer "$cas" "$copie" "$sortie"
  code=$?
  echo "code de sortie : $code" >>"$sortie"
  if [ "$cas" = arret-mongo ] && ! grep -q 'stop mongo (échec forcé)' "$sortie"; then
    echo "KO $cas : étape des tests jamais atteinte (mongo non arrêté), code $code" >&2
    resultat=1
  elif [ "$cas" = attente-mongo ] && ! grep -qF "$MARQUE_ATTENTE" "$sortie"; then
    echo "KO $cas : conteneur mongo jamais vu en marche pendant l'attente (non suspendu), code $code" >&2
    resultat=1
  elif [ "$cas" = attente-mongo ] && ! grep -qF 'ÉCHEC : service mongo (état : running, santé : unhealthy)' "$sortie"; then
    echo "KO $cas : code $code, mongo non signalé « unhealthy » par le diagnostic" >&2
    resultat=1
  elif [ "$code" != 0 ] && grep -q "ÉCHEC : service $attendu" "$sortie"; then
    echo "OK $cas : code $code, $(grep -m1 "ÉCHEC : service $attendu" "$sortie")"
  else
    echo "KO $cas : code $code, « ÉCHEC : service $attendu » $(grep -q "ÉCHEC : service $attendu" "$sortie" && echo présent || echo absent)" >&2
    if [ "${GITHUB_ACTIONS:-}" = true ]; then echo "::error title=Échec forcé $cas::service $attendu non nommé ou code 0"; fi
    resultat=1
  fi
done
echo "Sorties (preuves) : $preuves"
# Relecture des preuves (tous les cas joués ici) : mêmes contrôles que sur un artefact téléchargé.
if [ "$resultat" = 0 ] && [ ${#cas_choisis[@]} -eq ${#CAS_CONNUS[@]} ]; then
  verifier_preuves "$preuves" || resultat=1
fi
exit "$resultat"
