#!/usr/bin/env bash
# Prépare le mongod temporaire des tests (mongodb-memory-server : server/test/mongo.integration.test.js et
# server/e2e/apiE2e.js), sans sudo. Affiche des lignes « export … » à évaluer : eval "$(./scripts/preparer-mongodb.sh)"
#   - MONGODB_URI_TEST déjà fourni (image des tests : service mongo) : rien à faire ;
#   - sinon MONGOMS_VERSION=4.4.29, seule version MongoDB du dépôt (= FROM de mongo/Dockerfile, testé ; aucun binaire
#     récent n'est téléchargé), build Debian 11 sur x86_64, et sa bibliothèque libssl1.1 (absente des distributions
#     récentes) extraite dans un cache utilisateur. Sans elle, mongod 4.4 ne démarre pas : les tests échouent en
#     demandant MONGODB_URI_E2E / MONGODB_URI_TEST vers le conteneur mongo 4.4.29.
# Code de sortie non nul si la bibliothèque nécessaire ne peut pas être obtenue.
set -euo pipefail

VERSION_MONGO=4.4.29
PAQUET_LIBSSL=pool/main/o/openssl/libssl1.1_1.1.1w-0+deb11u1_amd64.deb
architecture=${MATHS_ARCHITECTURE:-$(uname -m)}
cache=${MATHS_CACHE_LIBS_MONGO:-${XDG_CACHE_HOME:-$HOME/.cache}/maths-en-jouant/libs-mongodb}
libs="$cache/racine/usr/lib/x86_64-linux-gnu"

if [ -n "${MONGODB_URI_TEST:-}" ]; then exit 0; fi

echo "export MONGOMS_VERSION=$VERSION_MONGO"
if [ "$architecture" != x86_64 ]; then
  echo "MongoDB : architecture $architecture, build Debian 11 et libssl1.1 non préparés (fournir MONGODB_URI_TEST / MONGODB_URI_E2E vers le conteneur mongo 4.4.29)." >&2
  exit 0
fi
echo "export MONGOMS_DISTRO=debian-11"

if grep -q 'libcrypto\.so\.1\.1 ' < <(ldconfig -p 2>/dev/null); then exit 0; fi
if [ ! -f "$libs/libcrypto.so.1.1" ]; then
  if ! command -v dpkg-deb >/dev/null 2>&1; then
    echo "MongoDB : libssl1.1 absente et dpkg-deb indisponible." >&2
    exit 1
  fi
  echo "MongoDB : téléchargement de libssl1.1 dans $cache…" >&2
  mkdir -p "$cache/racine"
  curl -fsSL -o "$cache/libssl1.1.deb" "https://deb.debian.org/debian/$PAQUET_LIBSSL"
  dpkg-deb -x "$cache/libssl1.1.deb" "$cache/racine"
  rm -f "$cache/libssl1.1.deb"
  [ -f "$libs/libcrypto.so.1.1" ] || { echo "MongoDB : libssl1.1 introuvable après extraction." >&2; exit 1; }
fi
echo "export LD_LIBRARY_PATH=\"$libs\${LD_LIBRARY_PATH:+:\$LD_LIBRARY_PATH}\""
