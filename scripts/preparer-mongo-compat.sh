#!/usr/bin/env bash
# Prépare, sans Docker ni sudo, les binaires MongoDB 4.4 (shell « mongo » + « mongod ») du service « mongo-compat »
# de docker-compose.test.yml (image mongo:4.4, Ubuntu 20.04) : server/test/santeMongoCompat.integration.test.js y
# exécute RÉELLEMENT son contrôle de santé (commande « mongo --quiet --eval … » lue dans le fichier Compose)
# contre un vrai mongod 4.4, au lieu d'une simple analyse.
# Affiche des lignes « export … » à évaluer : eval "$(./scripts/preparer-mongo-compat.sh)"
#   MONGO_COMPAT_BIN = dossier contenant mongo et mongod (archive officielle ubuntu2004, mise en cache) ;
#   LD_LIBRARY_PATH  = libssl1.1 extraite par scripts/preparer-mongodb.sh si le système ne l'a pas.
# Variables : MATHS_CACHE_MONGO_COMPAT (dossier de cache), URL_MONGO_COMPAT (adresse des archives).
# Code non nul (rien affiché sur la sortie) si les binaires ne peuvent pas être obtenus ou lancés.
set -euo pipefail

VERSION_MONGO_COMPAT=4.4.29
ARCHIVE="mongodb-linux-x86_64-ubuntu2004-$VERSION_MONGO_COMPAT"
dossier_scripts=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)
cache=${MATHS_CACHE_MONGO_COMPAT:-${XDG_CACHE_HOME:-$HOME/.cache}/maths-en-jouant/mongo-$VERSION_MONGO_COMPAT}
url=${URL_MONGO_COMPAT:-https://fastdl.mongodb.org/linux}/$ARCHIVE.tgz

if [ "$(uname -m)" != x86_64 ]; then
  echo "MongoDB $VERSION_MONGO_COMPAT : archive x86_64 seulement (machine $(uname -m))." >&2
  exit 1
fi

if [ ! -x "$cache/bin/mongo" ] || [ ! -x "$cache/bin/mongod" ]; then
  echo "MongoDB $VERSION_MONGO_COMPAT : téléchargement du shell mongo et de mongod dans $cache…" >&2
  partiel="$cache.part"
  rm -rf "$partiel"
  mkdir -p "$partiel/bin"
  if ! curl -fsSL --retry 3 -o "$partiel/archive.tgz" "$url"; then
    rm -rf "$partiel"
    echo "MongoDB $VERSION_MONGO_COMPAT : archive indisponible ($url)." >&2
    exit 1
  fi
  tar -xzf "$partiel/archive.tgz" -C "$partiel/bin" --strip-components=2 "$ARCHIVE/bin/mongo" "$ARCHIVE/bin/mongod"
  rm -f "$partiel/archive.tgz"
  rm -rf "$cache"
  mv "$partiel" "$cache"
fi

# libssl1.1 (absente des distributions récentes) : celle de preparer-mongodb.sh, forcé en mode « sans AVX ».
bibliotheques=""
if ! grep -q 'libcrypto\.so\.1\.1 ' < <(ldconfig -p 2>/dev/null); then
  bibliotheques=$(MATHS_CPUINFO=/dev/null MONGODB_URI_TEST='' bash "$dossier_scripts/preparer-mongodb.sh" | grep '^export LD_LIBRARY_PATH=' || true)
  [ -n "$bibliotheques" ] || { echo "MongoDB $VERSION_MONGO_COMPAT : libssl1.1 introuvable." >&2; exit 1; }
fi

# Les binaires doivent se lancer ici (bibliothèques présentes).
if ! (eval "$bibliotheques"; "$cache/bin/mongo" --version >/dev/null 2>&1 && "$cache/bin/mongod" --version >/dev/null 2>&1); then
  echo "MongoDB $VERSION_MONGO_COMPAT : binaires impossibles à lancer sur cette machine." >&2
  exit 1
fi

echo "export MONGO_COMPAT_BIN=\"$cache/bin\""
[ -z "$bibliotheques" ] || echo "$bibliotheques"
