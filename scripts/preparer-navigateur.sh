#!/usr/bin/env bash
# Prépare un navigateur Playwright (chromium, firefox ou webkit) pour les tests navigateur du client :
#   1. télécharge le navigateur s'il manque (npx playwright install <navigateur>) ;
#   2. si des bibliothèques système manquent :
#      a. droits administrateur sans mot de passe (sudo -n) → npx playwright install-deps (installation réelle) ;
#      b. sinon, sur Debian/Ubuntu (x64/arm64), télécharge les paquets listés par Playwright pour ce navigateur
#         et cette distribution, plus leurs dépendances absentes (scripts/paquets-navigateur.mjs), et les extrait
#         dans un cache utilisateur (aucune installation système). Miroir réglable : MIROIR_PAQUETS.
# Affiche sur la sortie standard les « export » à évaluer (rien si inutile) : LD_LIBRARY_PATH, et pour WebKit
# le pilote EGL logiciel extrait. Code de sortie non nul si le navigateur reste impossible à lancer.
# Usage : eval "$(./scripts/preparer-navigateur.sh firefox)" && npx playwright test --project=firefox
set -euo pipefail
navigateur=${1:-chromium}
case "$navigateur" in chromium | firefox | webkit) ;; *) echo "Navigateur inconnu : $navigateur (chromium, firefox, webkit)" >&2; exit 2 ;; esac
scripts=$(cd "$(dirname "$0")" && pwd)
cd "$scripts/../client"

cache=${MATHS_CACHE_LIBS:-${XDG_CACHE_HOME:-$HOME/.cache}/maths-en-jouant/libs-navigateurs}
racine="$cache/racine"
case "$(uname -m)" in x86_64) triplet=x86_64-linux-gnu; arch=amd64; pw=x64 ;; aarch64) triplet=aarch64-linux-gnu; arch=arm64; pw=arm64 ;; *) triplet=; arch=; pw= ;; esac

# Variables d'environnement pour utiliser les bibliothèques extraites dans le cache.
exports_cache() {
  echo "export LD_LIBRARY_PATH='$racine/usr/lib/$triplet:$racine/lib/$triplet:$racine/usr/lib'\${LD_LIBRARY_PATH:+:\$LD_LIBRARY_PATH}"
  if [ "$navigateur" = webkit ]; then
    # Contrôle préalable de Playwright fondé sur « ldconfig -p » (ignore LD_LIBRARY_PATH) : désactivé, le
    # lancement réel (navigateurDisponible.js) fait foi. Pilote EGL logiciel (Mesa) extrait dans le cache.
    echo "export PLAYWRIGHT_SKIP_VALIDATE_HOST_REQUIREMENTS=1"
    echo "export __EGL_VENDOR_LIBRARY_DIRS='$racine/usr/share/glvnd/egl_vendor.d'"
    echo "export LIBGL_DRIVERS_PATH='$racine/usr/lib/$triplet/dri'"
  fi
}

# Le lanceur de WebKit (MiniBrowser) remplace LD_LIBRARY_PATH par ses propres dossiers (lib, sys/lib) :
# les bibliothèques extraites y sont liées (liens symboliques, sans écraser les siennes).
lier_webkit() {
  [ "$navigateur" = webkit ] || return 0
  local exe sys f
  exe=$(node -e "import('@playwright/test').then((p) => console.log(p.webkit.executablePath()))" 2>/dev/null) || return 0
  for sys in "$(dirname "$exe")"/minibrowser-*/sys/lib; do
    [ -d "$sys" ] || continue
    for f in "$racine/usr/lib/$triplet"/*.so* "$racine/lib/$triplet"/*.so*; do
      [ -e "$f" ] && [ ! -e "$sys/${f##*/}" ] && ln -s "$f" "$sys/${f##*/}"
    done
  done
  return 0
}

lancable() { node e2e/navigateurDisponible.js "$navigateur" >/dev/null 2>&1; }
lancable_cache() { [ -d "$racine" ] && lier_webkit && (eval "$(exports_cache)" && lancable); }

if lancable; then exit 0; fi
if lancable_cache; then exports_cache; exit 0; fi

echo "$navigateur : installation du navigateur (si absent)…" >&2
npx playwright install "$navigateur" >&2 || true
if lancable; then exit 0; fi

# a. Administrateur sans mot de passe (CI, conteneur root) : vraie installation des dépendances.
if command -v sudo >/dev/null 2>&1 && sudo -n true 2>/dev/null; then
  echo "$navigateur : installation des dépendances système (sudo)…" >&2
  sudo -n env "PATH=$PATH" npx playwright install-deps "$navigateur" >&2 || true
  if lancable; then exit 0; fi
fi

# b. Paquets extraits dans le cache utilisateur (sans sudo).
if [ ! -r /etc/os-release ] || [ -z "$arch" ] || ! command -v dpkg-deb >/dev/null 2>&1; then
  echo "$navigateur : bibliothèques système absentes et téléchargement local impossible ici (ni Debian/Ubuntu x64/arm64, ni dpkg-deb)." >&2
  exit 1
fi
. /etc/os-release
code=${VERSION_CODENAME:-}
distribution="${ID:-}${VERSION_ID:-}-$pw"
if [ "${ID:-}" = ubuntu ]; then
  miroir=${MIROIR_PAQUETS:-http://archive.ubuntu.com/ubuntu}; sections=(main universe)
  [ "$arch" = arm64 ] && miroir=${MIROIR_PAQUETS:-http://ports.ubuntu.com/ubuntu-ports}
else
  miroir=${MIROIR_PAQUETS:-https://deb.debian.org/debian}; sections=(main)
fi
telecharger() { curl -fsSL --retry 3 --retry-delay 2 "$@"; }
echo "$navigateur : téléchargement des bibliothèques ($distribution, $miroir) dans $cache…" >&2
mkdir -p "$cache/debs" "$racine"
index="$cache/Packages-$code"
: > "$index"
for poche in "$code" "$code-updates"; do
  for section in "${sections[@]}"; do
    telecharger "$miroir/dists/$poche/$section/binary-$arch/Packages.gz" 2>/dev/null | gunzip 2>/dev/null >> "$index" || true
    printf '\n' >> "$index"
  done
done
if ! grep -q '^Package:' "$index"; then
  echo "$navigateur : miroir $miroir injoignable (réglable par MIROIR_PAQUETS)." >&2
  exit 1
fi
paquets=$(node "$scripts/paquets-navigateur.mjs" "$navigateur" "$distribution" "$index") || {
  echo "$navigateur : liste des paquets indisponible pour $distribution." >&2
  exit 1
}
# Paquet téléchargé dans un fichier temporaire puis renommé (jamais de .deb tronqué en cache) ;
# extraction impossible → nouveau téléchargement, puis paquet ignoré (le lancement réel tranche).
obtenir() { telecharger -o "$1.part" "$miroir/$2" && mv "$1.part" "$1" || { rm -f "$1.part"; return 1; }; }
while IFS= read -r f; do
  [ -n "$f" ] || continue
  deb="$cache/debs/${f##*/}"
  [ -s "$deb" ] || obtenir "$deb" "$f" || continue
  dpkg-deb -x "$deb" "$racine" 2>/dev/null && continue
  rm -f "$deb"
  obtenir "$deb" "$f" && dpkg-deb -x "$deb" "$racine" 2>/dev/null || echo "$navigateur : paquet ${f##*/} ignoré (illisible)." >&2
done <<<"$paquets"
if lancable_cache; then exports_cache; exit 0; fi
echo "$navigateur : impossible à lancer malgré les bibliothèques téléchargées." >&2
exit 1
