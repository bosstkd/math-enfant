#!/usr/bin/env bash
# Prépare Chromium (Playwright) pour les tests navigateur du client, sans sudo :
#   1. télécharge le navigateur s'il manque (npx playwright install chromium) ;
#   2. sur Debian/Ubuntu, si des bibliothèques système manquent, télécharge leurs paquets .deb
#      et les extrait dans un cache utilisateur (aucune installation système).
# Affiche sur la sortie standard le dossier à ajouter à LD_LIBRARY_PATH (vide si inutile).
# Code de sortie non nul si Chromium reste impossible à lancer.
# Usage : dossier=$(./scripts/preparer-chromium.sh) && LD_LIBRARY_PATH="$dossier" npm run test:e2e
set -euo pipefail
cd "$(dirname "$0")/../client"

cache=${MATHS_CACHE_LIBS:-${XDG_CACHE_HOME:-$HOME/.cache}/maths-en-jouant/libs-chromium}
libs="$cache/racine/usr/lib/x86_64-linux-gnu"
PAQUETS=(libatk1.0-0 libatk-bridge2.0-0 libatspi2.0-0 libxcomposite1 libxdamage1 libxfixes3 libxrandr2
  libgbm1 libxkbcommon0 libwayland-server0 libdrm2 libxi6 libxtst6 libxext6 libxrender1 libasound2
  libnss3 libnspr4 libcups2 libdbus-1-3 libpango-1.0-0 libcairo2 libx11-6 libxcb1)

lancable() { LD_LIBRARY_PATH="${1:-}" node e2e/navigateurDisponible.js >/dev/null 2>&1; }

if lancable; then echo ""; exit 0; fi
if [ -d "$libs" ] && lancable "$libs"; then echo "$libs"; exit 0; fi

echo "Chromium : installation du navigateur (si absent)…" >&2
npx playwright install chromium >&2 || true
if lancable; then echo ""; exit 0; fi

# Bibliothèques système manquantes : paquets Debian extraits dans le cache (sans sudo).
code=$(. /etc/os-release 2>/dev/null && echo "${VERSION_CODENAME:-}")
if [ -z "$code" ] || ! command -v dpkg-deb >/dev/null 2>&1 || [ "$(uname -m)" != x86_64 ]; then
  echo "Chromium : bibliothèques système absentes et téléchargement local impossible ici." >&2
  exit 1
fi
. /etc/os-release
miroir=https://deb.debian.org/debian
sections=(main)
if [ "${ID:-}" = ubuntu ]; then miroir=http://archive.ubuntu.com/ubuntu; sections=(main universe); fi
echo "Chromium : téléchargement des bibliothèques ($ID $code) dans $cache…" >&2
mkdir -p "$cache/debs" "$cache/racine"
index="$cache/Packages"
: > "$index"
for section in "${sections[@]}"; do
  curl -fsSL "$miroir/dists/$code/$section/binary-amd64/Packages.gz" 2>/dev/null | gunzip 2>/dev/null >> "$index" || true
done
for p in "${PAQUETS[@]}"; do
  f=$(awk -v p="$p" '$1=="Package:"{c=($2==p)} c&&$1=="Filename:"{print $2; exit}' "$index")
  [ -n "$f" ] || continue
  curl -fsSL -o "$cache/debs/${f##*/}" "$miroir/$f" && dpkg-deb -x "$cache/debs/${f##*/}" "$cache/racine"
done
rm -f "$index"
if lancable "$libs"; then echo "$libs"; exit 0; fi
echo "Chromium : impossible à lancer malgré les bibliothèques téléchargées." >&2
exit 1
