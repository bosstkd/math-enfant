#!/usr/bin/env bash
# Recherche de secrets avec gitleaks, même commande en local (devpilot-verify.sh) et en CI (job « secrets ») :
#   1. fichiers du projet (gitleaks detect --no-git) ;
#   2. historique Git complet (gitleaks detect, sans --no-git) — refusé sur un clone superficiel (historique tronqué).
# gitleaks est pris dans le PATH, sinon la version figée (VERSION_GITLEAKS) est téléchargée une fois dans
# ~/.cache/maths-en-jouant/gitleaks-<version>/ (sans sudo).
# Règles : .gitleaks.toml du projet (règles par défaut + exception « valeur-fictive-… » limitée à server|client/test/),
# passé explicitement (--config), quel que soit le dépôt analysé. Aucune empreinte de commit (.gitleaksignore interdit).
# Codes : 0 = aucun secret ; 1 = secret trouvé ; 3 = gitleaks indisponible (téléchargement impossible) ;
# 4 = historique absent ou incomplet (hors Git, clone superficiel), après l'analyse des fichiers.
# Option --fichiers <dossier> : fichiers du dossier seulement, sans historique (ex. dossier de preuves, story #223).
set -euo pipefail

VERSION_GITLEAKS=8.30.1
fichiers_seuls=0
if [ "${1:-}" = --fichiers ]; then fichiers_seuls=1; shift; fi
depot="${1:-.}"
configuration="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)/.gitleaks.toml"

erreur() {
  echo "ÉCHEC : $*" >&2
  if [ "${GITHUB_ACTIONS:-}" = true ]; then echo "::error title=gitleaks::$*"; fi
}

obtenir_gitleaks() {
  if command -v gitleaks >/dev/null 2>&1; then
    command -v gitleaks
    return 0
  fi
  local dossier="${XDG_CACHE_HOME:-$HOME/.cache}/maths-en-jouant/gitleaks-$VERSION_GITLEAKS"
  if [ ! -x "$dossier/gitleaks" ]; then
    local archive
    case "$(uname -m)" in
      x86_64) archive="gitleaks_${VERSION_GITLEAKS}_linux_x64.tar.gz" ;;
      aarch64 | arm64) archive="gitleaks_${VERSION_GITLEAKS}_linux_arm64.tar.gz" ;;
      *) echo "Architecture non prise en charge : $(uname -m)" >&2; return 1 ;;
    esac
    mkdir -p "$dossier"
    curl -fsSL --retry 3 -o "$dossier/archive.tar.gz.part" \
      "https://github.com/gitleaks/gitleaks/releases/download/v${VERSION_GITLEAKS}/${archive}" || return 1
    tar -xzf "$dossier/archive.tar.gz.part" -C "$dossier" gitleaks || return 1
    rm -f "$dossier/archive.tar.gz.part"
    chmod +x "$dossier/gitleaks"
  fi
  echo "$dossier/gitleaks"
}

if [ ! -f "$configuration" ]; then
  erreur "configuration gitleaks absente : $configuration"
  exit 1
fi

if ! binaire=$(obtenir_gitleaks); then
  echo "gitleaks $VERSION_GITLEAKS indisponible (absent du PATH, téléchargement impossible)." >&2
  exit 3
fi

echo "=== gitleaks : fichiers du projet ==="
"$binaire" detect --no-git --source "$depot" --config "$configuration" --redact --no-banner || { erreur "secret trouvé dans les fichiers du projet"; exit 1; }
if [ "$fichiers_seuls" = 1 ]; then
  echo "OK : aucun secret dans les fichiers de $depot"
  exit 0
fi

if ! git -C "$depot" rev-parse --is-inside-work-tree >/dev/null 2>&1; then
  erreur "$depot n'est pas un dépôt Git : historique impossible à analyser"
  exit 4
fi
if [ "$(git -C "$depot" rev-parse --is-shallow-repository)" = true ]; then
  erreur "clone superficiel : historique incomplet (CI : actions/checkout avec fetch-depth: 0)"
  exit 4
fi
echo "=== gitleaks : historique Git complet ($(git -C "$depot" rev-list --count HEAD) commits) ==="
"$binaire" detect --source "$depot" --config "$configuration" --redact --no-banner || { erreur "secret trouvé dans l'historique Git"; exit 1; }
echo "OK : aucun secret (fichiers et historique complet)"
