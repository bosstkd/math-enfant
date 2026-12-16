#!/usr/bin/env bash
# Démarre MongoDB avec authentification, sans aucun secret dans le dépôt ni réglage manuel.
#  1. Mot de passe : MONGO_INITDB_ROOT_PASSWORD s'il est fourni ; sinon lu dans le fichier
#     MONGO_INITDB_ROOT_PASSWORD_FILE (défaut /secrets/mongo-motdepasse, volume nommé « secrets-mongo » partagé
#     en lecture seule avec « api »), généré aléatoirement au tout premier démarrage puis conservé.
#  2. Base neuve : l'entrypoint officiel crée le compte administrateur et lance mongod --auth.
#  2 bis. Secret de session du compte parent (SESSION_SECRET de l'API, story #255) : fichier SESSION_SECRET_FILE
#     (défaut : session-secret à côté du mot de passe, /secrets/session-secret), généré au premier démarrage puis
#     conservé ; l'API le lit si SESSION_SECRET est vide (sinon elle refuse de démarrer).
#  3. Base existante créée sans authentification : mongod démarre avec --auth, puis le compte est créé via
#     l'exception « localhost » (possible tant qu'aucun compte n'existe ; sinon refusée et sans effet).
# Le mot de passe n'apparaît jamais en ligne de commande (lu par le client « mongo » 4.4 dans son environnement, _getEnv).
set -euo pipefail

donnees=${DOSSIER_DONNEES_MONGO:-/data/db}
fichier=${MONGO_INITDB_ROOT_PASSWORD_FILE:-/secrets/mongo-motdepasse}
unset MONGO_INITDB_ROOT_PASSWORD_FILE # l'entrypoint officiel refuse la variable et son *_FILE ensemble
export MONGO_INITDB_ROOT_USERNAME=${MONGO_INITDB_ROOT_USERNAME:-maths-en-jouant}

if [ -z "${MONGO_INITDB_ROOT_PASSWORD:-}" ]; then
  if [ ! -s "$fichier" ]; then
    mkdir -p "$(dirname "$fichier")"
    umask 022 # lisible par « api » (volume réservé aux deux services)
    od -An -tx1 -N24 /dev/urandom | tr -d ' \n' >"$fichier.part"
    mv "$fichier.part" "$fichier"
    echo "Mot de passe MongoDB généré dans $fichier (volume secrets-mongo)."
  fi
  MONGO_INITDB_ROOT_PASSWORD=$(cat "$fichier")
fi
export MONGO_INITDB_ROOT_PASSWORD

fichier_session=${SESSION_SECRET_FILE:-$(dirname "$fichier")/session-secret}
unset SESSION_SECRET_FILE
if [ ! -s "$fichier_session" ]; then
  mkdir -p "$(dirname "$fichier_session")"
  umask 022 # lisible par « api » (volume réservé aux deux services)
  od -An -tx1 -N32 /dev/urandom | tr -d ' \n' >"$fichier_session.part"
  mv "$fichier_session.part" "$fichier_session"
  echo "Secret de session généré dans $fichier_session (volume secrets-mongo)."
fi

existante=0
[ -e "$donnees/WiredTiger" ] && existante=1

docker-entrypoint.sh "$@" --auth &
pid=$!
trap 'kill -TERM "$pid" 2>/dev/null || true' TERM INT

if [ "$existante" = 1 ]; then
  until mongo --quiet --eval 'db.adminCommand({ ping: 1 }).ok' >/dev/null 2>&1; do
    kill -0 "$pid" 2>/dev/null || break
    sleep 1
  done
  if kill -0 "$pid" 2>/dev/null; then
    mongo admin --quiet --eval '
try {
  db.createUser({ user: _getEnv("MONGO_INITDB_ROOT_USERNAME"), pwd: _getEnv("MONGO_INITDB_ROOT_PASSWORD"), roles: [{ role: "root", db: "admin" }] });
  print("Authentification activée sur la base existante : compte administrateur créé.");
} catch (e) {
  print("Compte administrateur déjà présent.");
}' || true
  fi
fi

code=0
wait "$pid" || code=$?
# Arrêt demandé (docker stop) : le signal a interrompu « wait », on attend la fin propre de mongod.
while kill -0 "$pid" 2>/dev/null; do
  code=0
  wait "$pid" || code=$?
done
exit "$code"
