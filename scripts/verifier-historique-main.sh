#!/usr/bin/env bash
# Garde de l'historique de main, SANS aucun secret (job CI « historique-main », à chaque envoi sur main) :
# complète la protection GitHub (scripts/proteger-branche-main.sh, qui exige un jeton administrateur) et le hook
# local .githooks/pre-push (qu'un poste peut ne pas avoir).
# Usage : ./scripts/verifier-historique-main.sh <commit avant> <commit après> [forcé : true|false]
#         (CI : github.event.before, github.event.after, github.event.forced)
#   - avance normale (avant ancêtre de après, même envoyée avec --force) ou création de la branche : OK ;
#   - réécriture (push --force : avant absent de l'historique de après) ou suppression : ÉCHEC (code 1,
#     annotation ::error::) et l'ancien sommet est SAUVEGARDÉ sur le dépôt distant sous l'étiquette
#     « sauvegarde-main-<date>-<commit> » (rien n'est perdu) ;
#   - puis RESTAURATION AUTOMATIQUE, sans push --force (donc permise au jeton de la CI, sans droit d'administration) :
#     réécriture → commit de fusion « Restauration de l'historique de main » (parents : nouveau sommet + ancien
#     sommet, contenu du nouveau sommet) poussé en avance rapide : les commits écartés reviennent dans l'historique
#     de main, le contenu poussé est gardé ; suppression → main recréée sur l'ancien sommet. Le job reste en échec
#     (signal) mais l'historique n'est plus perdu. main déplacée entre-temps → restauration refusée par GitHub,
#     signalée (étiquette toujours là).
# Variables : DEPOT_DISTANT (défaut origin), SAUVEGARDE=0 pour ne pas pousser d'étiquette, RESTAURATION=0 pour ne
# pas restaurer (CI : variable de dépôt RESTAURATION_MAIN, à mettre à 0 avant une réécriture voulue, ex. retrait
# d'un secret), HORODATAGE (tests).
set -euo pipefail

avant=${1:-}
apres=${2:-}
force=${3:-false}
distant=${DEPOT_DISTANT:-origin}
nul='^0+$'

if [ -z "$apres" ]; then
  echo "Usage : $0 <commit avant> <commit après> [forcé]" >&2
  exit 2
fi
if [ -z "$avant" ] || [[ "$avant" =~ $nul ]]; then
  echo "OK : création de main ($apres), aucun historique à garder."
  exit 0
fi

probleme=""
if [[ "$apres" =~ $nul ]]; then
  probleme="main a été supprimée"
else
  # L'ancien sommet n'est plus sur une branche après un push --force : on le demande par son identifiant.
  git cat-file -e "${avant}^{commit}" 2>/dev/null || git fetch --quiet --no-tags "$distant" "$avant" 2>/dev/null || true
  if ! git cat-file -e "${avant}^{commit}" 2>/dev/null || ! git merge-base --is-ancestor "$avant" "$apres" 2>/dev/null; then
    probleme="historique de main réécrit"
    if [ "$force" = true ]; then probleme="$probleme (push --force)"; fi
  fi
fi

if [ -z "$probleme" ]; then
  echo "OK : main avance sans réécriture (${avant:0:12} → ${apres:0:12})."
  exit 0
fi

message="$probleme (ancien sommet ${avant})."
if [ "${SAUVEGARDE:-1}" != 0 ] && git cat-file -e "${avant}^{commit}" 2>/dev/null; then
  etiquette="sauvegarde-main-${HORODATAGE:-$(date -u +%Y%m%d%H%M%S)}-${avant:0:12}"
  if git push --quiet "$distant" "${avant}:refs/tags/${etiquette}"; then
    message="$message Ancien sommet sauvegardé sous l'étiquette ${etiquette} ; restauration par un administrateur : git push --force-with-lease origin ${etiquette}^{commit}:refs/heads/main (après accord de l'équipe)."
  else
    message="$message Sauvegarde impossible : notez ce commit pour le restaurer."
  fi
else
  message="$message Commit introuvable ici : retrouvez-le dans un clone à jour avant tout nettoyage."
fi
if [ "${RESTAURATION:-1}" != 0 ] && git cat-file -e "${avant}^{commit}" 2>/dev/null; then
  if [[ "$apres" =~ $nul ]]; then
    restauration="${avant}"
  else
    restauration=$(git -c user.name="${GIT_COMMITTER_NAME:-github-actions[bot]}" \
      -c user.email="${GIT_COMMITTER_EMAIL:-41898282+github-actions[bot]@users.noreply.github.com}" \
      commit-tree "${apres}^{tree}" -p "$apres" -p "$avant" \
      -m "Restauration de l'historique de main" -m "Ancien sommet ${avant} réintégré après une réécriture (contenu de ${apres} gardé).")
  fi
  # Avance rapide (ou recréation) : jamais de --force.
  if git push --quiet "$distant" "${restauration}:refs/heads/main"; then
    message="$message Historique restauré automatiquement : main = ${restauration:0:12} (ancien sommet réintégré, sans push --force)."
  else
    message="$message Restauration automatique refusée (main déplacée entre-temps ?) : restaurez depuis l'étiquette."
  fi
fi
message="$message Protégez main : secret PROTECTION_ADMIN_TOKEN ou ./scripts/proteger-branche-main.sh."
echo "::error title=Historique de main::$message"
echo "$message" >&2
exit 1
