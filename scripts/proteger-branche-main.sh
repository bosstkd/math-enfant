#!/usr/bin/env bash
# Active la protection de la branche main sur GitHub : push --force et suppression interdits,
# y compris pour les administrateurs. N'impose ni revue ni statut de CI (les envois directs restent possibles).
# Nécessite GitHub CLI (« gh ») authentifié avec un compte ADMINISTRATEUR du dépôt.
# Usage : ./scripts/proteger-branche-main.sh [propriétaire/dépôt] [branche]
#         (défaut : dépôt déduit du remote origin, branche main).
# Contrôle (job CI « protection-main ») :
#         ./scripts/proteger-branche-main.sh --verifier [propriétaire/dépôt] [branche]
#         Branche protégée → OK. Non protégée et jeton administrateur fourni (GH_TOKEN_ADMIN, secret GitHub
#         PROTECTION_ADMIN_TOKEN) → protection appliquée automatiquement avec ce jeton, puis relue.
#         Sinon → avertissement (annotation GitHub Actions) ; code 1 si PROTECTION_OBLIGATOIRE=1.
set -euo pipefail

verifier=0
if [ "${1:-}" = "--verifier" ]; then
  verifier=1
  shift
fi
depot=${1:-}
branche=${2:-main}

if [ -z "$depot" ]; then
  origine=$(git remote get-url origin)
  depot=$(sed -E 's#^(https://([^/@]*@)?github\.com/|git@github\.com:|ssh://git@github\.com/)##; s#\.git$##; s#/$##' <<<"$origine")
fi
if ! [[ "$depot" =~ ^[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+$ ]]; then
  echo "Dépôt GitHub non reconnu : « $depot » (attendu : propriétaire/dépôt)." >&2
  exit 1
fi

if [ "$verifier" = 1 ]; then
  protegee=$(gh api "repos/$depot/branches/$branche" --jq '.protected' 2>/dev/null) || protegee=inconnu
  if [ "$protegee" = "true" ]; then
    echo "OK : $branche est protégée sur GitHub ($depot)."
    exit 0
  fi
  if [ -n "${GH_TOKEN_ADMIN:-}" ]; then
    # Application automatique avec le jeton administrateur (jamais affiché, passé par l'environnement de gh).
    echo "$branche non protégée (état : $protegee) : application automatique avec le jeton administrateur."
    if GH_TOKEN="$GH_TOKEN_ADMIN" GH_TOKEN_ADMIN= bash "${BASH_SOURCE[0]}" "$depot" "$branche"; then
      exit 0
    fi
    protegee="échec de l'application automatique (jeton sans droit d'administration ?)"
  fi
  message="$branche n'est pas protégée sur GitHub ($depot, état : $protegee). Renseignez le secret PROTECTION_ADMIN_TOKEN (jeton administrateur) pour que la CI l'applique, ou lancez une fois ./scripts/proteger-branche-main.sh $depot"
  echo "::warning title=Protection de $branche::$message"
  echo "$message" >&2
  [ "${PROTECTION_OBLIGATOIRE:-0}" = 1 ] && exit 1
  exit 0
fi

echo "Protection de $depot@$branche…"
gh api --method PUT -H "Accept: application/vnd.github+json" "repos/$depot/branches/$branche/protection" --input - >/dev/null <<'JSON'
{
  "required_status_checks": null,
  "enforce_admins": true,
  "required_pull_request_reviews": null,
  "restrictions": null,
  "allow_force_pushes": false,
  "allow_deletions": false
}
JSON

# Contrôle : relit la protection appliquée.
etat=$(gh api "repos/$depot/branches/$branche/protection" --jq '[.allow_force_pushes.enabled, .allow_deletions.enabled, .enforce_admins.enabled] | map(tostring) | join(",")')
if [ "$etat" != "false,false,true" ]; then
  echo "Protection incomplète (force push, suppression, admins) : $etat" >&2
  exit 1
fi
echo "OK : push --force et suppression de $branche refusés par GitHub."
