#!/usr/bin/env bash
# Panne forcée de mongo sur scripts/verifier-compose-devpilot.sh (vrai Docker, D543) : fichier Compose de surcharge
# passé par FICHIER_SURCHARGE, healthcheck de mongo rendu faux. Cas :
#   panne : healthcheck « false » (mongo unhealthy en quelques secondes) → échec signalé sans attendre le délai ;
#   delai : healthcheck qui ne conclut jamais (mongo reste « starting ») → échec au bout de DELAI_SANTE
#           (DELAI_CAS_DELAI, 20 s par défaut).
# Exige pour chaque cas : code ≠ 0, durée ≤ DELAI_SANTE + 10 s, « Le service mongo n'est pas en bonne santé »,
# journaux de mongo affichés, aucun conteneur du projet les-maths-en-jouant ni processus docker compose restant.
# Usage : ./scripts/forcer-panne-mongo-devpilot.sh [panne|delai|tous]   (défaut tous ; job CI « compose-devpilot »)
# Codes : 0 conforme, 1 non conforme, 3 Docker inutilisable ou pgrep absent.
set -uo pipefail
cd "$(dirname "$0")/.." || exit 1

projet=les-maths-en-jouant
fichier=docker-compose.devpilot.yml
MARGE=10
cas_demandes=("${1:-tous}")
[ "${cas_demandes[0]}" = tous ] && cas_demandes=(panne delai)

if ! command -v pgrep >/dev/null 2>&1; then
  echo "pgrep introuvable (paquet procps) : processus docker compose restants non vérifiables." >&2
  exit 3
fi
if ! docker info >/dev/null 2>&1; then
  echo "Docker inutilisable : panne forcée non exécutée." >&2
  exit 3
fi

dossier=$(mktemp -d)
trap 'rm -rf "$dossier"; docker compose -p "$projet" -f "$fichier" down -v --remove-orphans >/dev/null 2>&1 || true' EXIT

# Images construites d'abord : la durée mesurée est celle du démarrage et de l'attente, pas de la construction.
echo "Construction préalable des images ($projet)"
if ! docker compose -p "$projet" -f "$fichier" build >"$dossier/construction.log" 2>&1; then
  cat "$dossier/construction.log" >&2
  echo "ÉCHEC : construction préalable des images" >&2
  exit 1
fi

non_conforme=0
manque() { echo "NON CONFORME ($1) : $2" >&2; non_conforme=1; }

lancer_cas() {
  local cas=$1 delai test surcharge="$dossier/surcharge-$1.yml" sortie="$dossier/$1.log" code debut duree restes processus
  case "$cas" in
    panne) delai=120 test='["CMD", "false"]' ;;
    delai) delai=${DELAI_CAS_DELAI:-20} test='["CMD", "sh", "-c", "sleep 1; false"]' ;;
    *) echo "Cas inconnu : $cas (panne, delai ou tous)" >&2; exit 2 ;;
  esac
  # Cas « delai » : 1000 essais avant « unhealthy » → mongo reste « starting » bien au-delà du délai.
  cat >"$surcharge" <<YAML
services:
  mongo:
    healthcheck:
      test: $test
      interval: 2s
      timeout: 5s
      retries: $([ "$cas" = panne ] && echo 3 || echo 1000)
      start_period: 0s
YAML
  echo "=== Cas $cas : DELAI_SANTE=$delai, healthcheck de mongo $test ==="
  debut=$SECONDS
  FICHIER_SURCHARGE=$surcharge DELAI_SANTE=$delai ./scripts/verifier-compose-devpilot.sh >"$sortie" 2>&1
  code=$?
  duree=$((SECONDS - debut))
  cat "$sortie"
  restes=$(docker ps -a -q --filter "label=com.docker.compose.project=$projet")
  processus=$(pgrep -fa 'docker compose|docker-compose compose' || true)
  echo "--- Cas $cas : code $code, durée $duree s (maximum $((delai + MARGE)) s)"
  [ "$code" != 0 ] || manque "$cas" "code de sortie 0"
  [ "$duree" -le $((delai + MARGE)) ] || manque "$cas" "durée $duree s > $((delai + MARGE)) s"
  grep -q "Le service mongo n'est pas en bonne santé" "$sortie" || manque "$cas" "service mongo non nommé"
  grep -q "journaux du service mongo" "$sortie" || manque "$cas" "journaux de mongo absents"
  [ -z "$restes" ] || manque "$cas" "conteneurs restants : $restes"
  [ -z "$processus" ] || manque "$cas" "processus docker compose restants : $processus"
}

for cas in "${cas_demandes[@]}"; do lancer_cas "$cas"; done

if [ "$non_conforme" = 0 ]; then
  echo "OK : panne de mongo signalée et nommée dans le délai, aucun conteneur ni processus docker compose restant (${cas_demandes[*]})."
fi
exit "$non_conforme"
