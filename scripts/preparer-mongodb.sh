#!/usr/bin/env bash
# Prépare le mongod temporaire des tests d'intégration (server/test/mongo.integration.test.js), sans sudo.
# Affiche des lignes « export … » à évaluer : eval "$(./scripts/preparer-mongodb.sh)"
#   - MONGODB_URI_TEST déjà fourni (CI : service mongo) ou processeur avec AVX : rien à faire
#     (mongodb-memory-server télécharge sa version par défaut, de la même majeure que la production : testé) ;
#   - processeur sans AVX (MongoDB ≥ 5 impossible) : MongoDB 4.4 pour Debian 11 (version de compatibilité,
#     signalée par le test d'intégration ; MONGO_VERSION_OBLIGATOIRE=1 la refuse), et sa bibliothèque
#     libssl1.1 (absente des distributions récentes) extraite dans un cache utilisateur.
# Code de sortie non nul si la bibliothèque nécessaire ne peut pas être obtenue.
set -euo pipefail

VERSION_SANS_AVX=4.4.29
PAQUET_LIBSSL=pool/main/o/openssl/libssl1.1_1.1.1w-0+deb11u1_amd64.deb
cpuinfo=${MATHS_CPUINFO:-/proc/cpuinfo}
cache=${MATHS_CACHE_LIBS_MONGO:-${XDG_CACHE_HOME:-$HOME/.cache}/maths-en-jouant/libs-mongodb}
libs="$cache/racine/usr/lib/x86_64-linux-gnu"

if [ -n "${MONGODB_URI_TEST:-}" ]; then exit 0; fi
if grep -qw avx "$cpuinfo" 2>/dev/null; then exit 0; fi

echo "export MONGOMS_VERSION=$VERSION_SANS_AVX"
echo "export MONGOMS_DISTRO=debian-11"

if ldconfig -p 2>/dev/null | grep -q 'libcrypto\.so\.1\.1 '; then exit 0; fi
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
