#!/usr/bin/env bash
# Diagnostic d'un démarrage Compose en échec : état des conteneurs (docker compose ps), puis, pour chaque service
# en échec (arrêté, en redémarrage, « unhealthy » ou jamais prêt), son nom et ses 50 dernières lignes de logs.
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

echo "=== État des conteneurs ($FICHIER) ==="
"${COMPOSE[@]}" ps --all

en_echec=()
for service in "${services[@]}"; do
  etat=$("${COMPOSE[@]}" ps --all --format '{{.State}} {{.Health}}' "$service" 2>/dev/null | head -n 1)
  read -r statut sante <<<"$etat"
  case "${statut:-absent}:${sante:-}" in
    running:healthy | running:) continue ;; # prêt (sain, ou sans contrôle de santé)
    created:*)
      # Jamais lancé : attend une dépendance en échec (signalée à part).
      echo "Service $service : non démarré (attend ses dépendances)"
      continue
      ;;
  esac
  en_echec+=("$service")
  message="Conteneur en échec : $service (état : ${statut:-absent}${sante:+, santé : $sante})"
  echo "$message" >&2
  if [ "${GITHUB_ACTIONS:-}" = true ]; then echo "::error title=Démarrage::$message"; fi
  echo "--- $service : $LIGNES_LOGS dernières lignes de logs ---"
  journal=$("${COMPOSE[@]}" logs --no-color --tail "$LIGNES_LOGS" "$service" 2>&1)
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
