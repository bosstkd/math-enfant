#!/usr/bin/env bash
# Rejoue, avec le vrai Docker, les échecs forcés de la commande de test (scripts/tests-conteneurs.sh) et vérifie
# que chacun donne un code ≠ 0 et nomme le service en cause (« ÉCHEC : service <nom> ») :
#   arret-mongo   → « docker compose stop mongo » pendant les tests                      → service mongo
#   sante-mongo   → healthcheck de mongo remplacé par une commande qui échoue toujours     → service mongo
#   build-api     → étape « RUN exit 1 » ajoutée à server/Dockerfile (image du service api) → service api
# Chaque cas tourne sur une copie neuve du dépôt (git ls-files, sans .env), jamais sur le dépôt lui-même.
# Sorties complètes gardées en preuve dans DOSSIER_PREUVES (défaut : dossier temporaire affiché), <cas>.log.
# Usage : ./scripts/forcer-echecs-conteneurs.sh [cas...]   (défaut : les trois)
# Code : 0 si chaque cas échoue comme attendu, 1 sinon. Projet Compose lmej-test : à ne pas lancer pendant un
# « npm run test:docker ».
set -uo pipefail
racine=$(cd "$(dirname "$0")/.." && pwd)
CAS_CONNUS=(arret-mongo sante-mongo build-api)
# Attente de l'étape des tests avant d'arrêter mongo (construction + démarrage compris), en secondes.
ATTENTE_TESTS=${ATTENTE_TESTS:-1200}
preuves=${DOSSIER_PREUVES:-$(mktemp -d)}
mkdir -p "$preuves"
travail=$(mktemp -d)
trap 'rm -rf "$travail"' EXIT

service_attendu() {
  case "$1" in
    arret-mongo | sante-mongo) echo mongo ;;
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

# Modification volontaire de la copie ; échoue si le fichier visé n'a plus la forme attendue.
casser() {
  local cas=$1 copie=$2
  case "$cas" in
    sante-mongo)
      grep -q '"mongosh", "--quiet"' "$copie/docker-compose.test.yml" || return 1
      sed -i.orig 's/test: \["CMD", "mongosh", "--quiet".*\]/test: ["CMD", "false"]/' "$copie/docker-compose.test.yml"
      grep -q 'test: \["CMD", "false"\]' "$copie/docker-compose.test.yml"
      ;;
    build-api)
      printf '\n# Échec forcé (scripts/forcer-echecs-conteneurs.sh)\nRUN echo "build du serveur volontairement cassé" && exit 1\n' >>"$copie/server/Dockerfile"
      ;;
    arret-mongo) return 0 ;;
  esac
}

# Lance la commande de test dans la copie ; pour arret-mongo, arrête mongo dès que l'étape des tests commence.
lancer() {
  local cas=$1 copie=$2 sortie=$3 pid ecoule=0
  # Ajout (>>) : les lignes écrites ici pendant l'exécution ne sont pas écrasées par celles de la commande.
  : >"$sortie"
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
  wait "$pid"
}

cas_choisis=("$@")
[ ${#cas_choisis[@]} -gt 0 ] || cas_choisis=("${CAS_CONNUS[@]}")
for cas in "${cas_choisis[@]}"; do
  [ -n "$(service_attendu "$cas")" ] || { echo "Cas inconnu : $cas (connus : ${CAS_CONNUS[*]})" >&2; exit 2; }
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
  elif [ "$code" != 0 ] && grep -q "ÉCHEC : service $attendu" "$sortie"; then
    echo "OK $cas : code $code, $(grep -m1 "ÉCHEC : service $attendu" "$sortie")"
  else
    echo "KO $cas : code $code, « ÉCHEC : service $attendu » $(grep -q "ÉCHEC : service $attendu" "$sortie" && echo présent || echo absent)" >&2
    if [ "${GITHUB_ACTIONS:-}" = true ]; then echo "::error title=Échec forcé $cas::service $attendu non nommé ou code 0"; fi
    resultat=1
  fi
done
echo "Sorties (preuves) : $preuves"
exit "$resultat"
