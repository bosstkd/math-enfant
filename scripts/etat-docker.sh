#!/usr/bin/env bash
# Diagnostic de Docker sur cette machine : affiche un seul mot sur la sortie standard, puis la cause
# et la marche à suivre sur la sortie d'erreur. Code 0 seulement si Docker est utilisable (« pret »).
#   pret            démon joignable et Docker Compose v2 présent
#   absent          commande docker introuvable
#   compose-absent  démon joignable mais « docker compose » (v2) indisponible
#   permission      démon présent mais accès au socket refusé (utilisateur hors du groupe docker)
#   injoignable     démon arrêté ou socket introuvable
set -uo pipefail

if ! command -v docker >/dev/null 2>&1; then
  echo absent
  echo "Docker absent : installer Docker Engine et Docker Compose v2." >&2
  exit 1
fi
if sortie=$(docker info 2>&1); then
  if docker compose version >/dev/null 2>&1; then
    echo pret
    exit 0
  fi
  echo compose-absent
  echo "Docker Compose v2 absent : installer le greffon « docker compose »." >&2
  exit 1
fi
if grep -qi 'permission denied' <<<"$sortie"; then
  echo permission
  echo "Accès au démon Docker refusé : ajouter l'utilisateur au groupe docker (droits administrateur) puis rouvrir la session." >&2
else
  echo injoignable
  echo "Démon Docker injoignable : le démarrer (ou vérifier DOCKER_HOST)." >&2
fi
exit 1
