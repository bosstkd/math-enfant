#!/usr/bin/env bash
# Pré-vérification EN LECTURE SEULE d'un dossier de données MongoDB (story #219), avant tout démarrage réel.
# Lancé par scripts/demarrer-dev.sh dans un conteneur jetable de l'image mongo/ (volume monté en « :ro », aucun
# réseau) : mongod 4.4.29 est démarré en mode lecture seule (--queryableBackupMode) sur ce dossier, puis arrêté.
# Rien n'est jamais écrit ni effacé dans le volume.
# Usage : sonder-volume.sh [dossier]   (défaut : DOSSIER_DONNEES_MONGO, sinon /data/db)
# Codes :
#   0    dossier vide (premier démarrage) ou ouvert sans problème par MongoDB 4.4.29
#   62   volume incompatible : créé par une version plus récente de MongoDB (journal « featureCompatibilityVersion »)
#   132  « Illegal instruction » : le processeur ne sait pas exécuter ce mongod
#   autre  pré-vérification non concluante (code de mongod, journal affiché) : le démarrage normal dira la cause
# Variables : DELAI_SONDE (s, défaut 60), PORT_SONDE (défaut 27099).
set -uo pipefail

donnees=${1:-${DOSSIER_DONNEES_MONGO:-/data/db}}
delai=${DELAI_SONDE:-60}
port=${PORT_SONDE:-27099}

if [ ! -e "$donnees/WiredTiger" ]; then
  echo "SONDE : aucune base dans $donnees (premier démarrage)."
  exit 0
fi

journal=$(mktemp)
trap 'rm -f "$journal"' EXIT
mongod --dbpath "$donnees" --queryableBackupMode --bind_ip 127.0.0.1 --port "$port" --nounixsocket \
  --setParameter diagnosticDataCollectionEnabled=false >"$journal" 2>&1 &
pid=$!

code=
debut=$SECONDS
while :; do
  if ! kill -0 "$pid" 2>/dev/null; then
    wait "$pid"
    code=$?
    break
  fi
  if mongo --port "$port" --quiet --eval 'db.adminCommand({ ping: 1 }).ok' >/dev/null 2>&1; then
    code=0
    kill -TERM "$pid" 2>/dev/null
    wait "$pid" 2>/dev/null
    break
  fi
  if [ $((SECONDS - debut)) -ge "$delai" ]; then
    code=124
    kill -KILL "$pid" 2>/dev/null
    wait "$pid" 2>/dev/null
    break
  fi
  sleep 1
done

if [ "$code" = 0 ]; then
  echo "SONDE : base lisible par MongoDB 4.4.29."
  exit 0
fi
if [ "$code" = 132 ] || grep -q 'Illegal instruction' "$journal"; then
  echo "SONDE : Illegal instruction (code $code)."
  tail -n 20 "$journal"
  exit 132
fi
if [ "$code" = 62 ] || grep -q 'featureCompatibilityVersion' "$journal"; then
  echo "SONDE : volume incompatible (code $code, featureCompatibilityVersion)."
  grep -m 3 'featureCompatibilityVersion' "$journal" || tail -n 20 "$journal"
  exit 62
fi
echo "SONDE : non concluante (code $code)."
tail -n 20 "$journal"
exit "$code"
