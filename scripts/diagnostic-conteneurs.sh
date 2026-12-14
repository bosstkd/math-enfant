#!/usr/bin/env bash
# Diagnostic d'un démarrage ou de tests Compose en échec. L'état des services est lu dans
# « docker compose ps --all --format json » (une ligne JSON par conteneur, ou tableau JSON des anciennes versions
# de Compose). Pour chaque service en échec (arrêté, en redémarrage, « unhealthy », jamais prêt ou absent) :
#   ÉCHEC : service <nom> (état : …[, code …][, santé : …])
#   puis « docker compose ps --all » et « docker compose logs --tail=50 <nom> ».
# Usage : scripts/diagnostic-conteneurs.sh [-p <projet>] <fichier compose> [service...]  (défaut : tous les services)
# Code de sortie : 1 si au moins un service est en échec, 0 sinon.
set -uo pipefail
cd "$(dirname "$0")/.."

PROJET=()
if [ "${1:-}" = -p ]; then
  PROJET=(-p "${2:?Usage : $0 [-p <projet>] <fichier compose> [service...]}")
  shift 2
fi
FICHIER=${1:?Usage : $0 [-p <projet>] <fichier compose> [service...]}
shift
COMPOSE=(docker compose ${PROJET[@]+"${PROJET[@]}"} -f "$FICHIER")
LIGNES_LOGS=50

if [ $# -gt 0 ]; then
  services=("$@")
else
  mapfile -t services < <("${COMPOSE[@]}" config --services)
fi

# JSON de « ps --format json » → une ligne « service<TAB>état<TAB>code<TAB>santé » par conteneur (« - » = absent :
# les tabulations consécutives seraient fusionnées par « read »). Vrai analyseur JSON en awk POSIX
# (scripts/etats-compose.awk) : clés du premier niveau seulement, chaînes déséchappées, objets imbriqués ignorés ;
# accepte un objet par ligne (Compose ≥ 2.21) comme un tableau JSON (versions antérieures).
etats_json() {
  awk -f scripts/etats-compose.awk
}

json=$("${COMPOSE[@]}" ps --all --format json 2>/dev/null) || json=""
etats=$(etats_json <<<"$json")

en_echec=()
for service in "${services[@]}"; do
  statut="" code="" sante=""
  # Premier conteneur du service.
  ligne=$(awk -F '\t' -v s="$service" '$1 == s { print; exit }' <<<"$etats")
  if [ -n "$ligne" ]; then IFS=$'\t' read -r _ statut code sante <<<"$ligne"; fi
  [ "$statut" != - ] || statut=""
  [ "$code" != - ] || code=""
  [ "$sante" != - ] || sante=""
  case "${statut:-absent}:${sante:-}" in
    running:healthy | running:) continue ;; # prêt (sain, ou sans contrôle de santé)
    created:*)
      # Jamais lancé : attend une dépendance en échec (signalée à part).
      echo "Service $service : non démarré (attend ses dépendances)"
      continue
      ;;
  esac
  en_echec+=("$service")
  detail="état : ${statut:-absent}"
  if [ "${statut:-}" = exited ] && [ -n "$code" ]; then detail+=", code $code"; fi
  if [ -n "$sante" ]; then detail+=", santé : $sante"; fi
  message="ÉCHEC : service $service ($detail)"
  echo "$message" >&2
  if [ "${GITHUB_ACTIONS:-}" = true ]; then echo "::error title=Conteneurs::$message"; fi
  echo "--- docker compose ${PROJET[*]+${PROJET[*]} }ps ---"
  "${COMPOSE[@]}" ps --all
  echo "--- $service : $LIGNES_LOGS dernières lignes de logs ---"
  journal=$("${COMPOSE[@]}" logs --no-color --tail="$LIGNES_LOGS" "$service" 2>&1)
  echo "$journal"
  # Cause connue (postes WSL2 / machines virtuelles) : MongoDB 5+ arrêté faute d'instructions AVX.
  if grep -qiE 'requires a CPU with AVX|Illegal instruction' <<<"$journal"; then
    echo "Cause : processeur sans AVX, exigé par MongoDB 8 (service $service). Sous WSL2, vérifier que l'hyperviseur expose AVX à la machine virtuelle." >&2
  fi
done

if [ ${#en_echec[@]} -eq 0 ]; then
  echo "Aucun conteneur en échec identifié."
  exit 0
fi
echo "Services en échec : ${en_echec[*]}" >&2
exit 1
