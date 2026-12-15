#!/usr/bin/env bash
# Pré-vérification EN LECTURE SEULE d'un dossier de données MongoDB (story #219), avant tout démarrage réel.
# Lancé par scripts/demarrer-dev.sh dans un conteneur jetable de l'image mongo/ (volume monté en « :ro », aucun
# réseau) : mongod 4.4.29 est démarré en mode lecture seule (--queryableBackupMode) sur ce dossier, puis arrêté.
# Rien n'est jamais écrit ni effacé dans le volume.
# Usage : sonder-volume.sh [dossier]   (défaut : DOSSIER_DONNEES_MONGO, sinon /data/db)
# Codes :
#   0    dossier vide (premier démarrage) ou ouvert sans problème par MongoDB 4.4.29
#   62   volume incompatible : créé par une version plus récente de MongoDB. Décidé SANS dépendre du seul code de
#        sortie de mongod (story #226) : code 62 de mongod, OU journal de mongod citant une incompatibilité
#        (MOTIFS_INCOMPATIBLE : featureCompatibilityVersion, version de fichiers WiredTiger refusée…), OU fichier
#        « WiredTiger » du dossier écrit par un moteur de majeure > WT_MAJEURE_MAX (10 pour MongoDB 4.4 ; 11 et plus
#        pour les versions 7 et 8 de MongoDB)
#   132  « Illegal instruction » : le processeur ne sait pas exécuter ce mongod
#   autre  pré-vérification non concluante (code de mongod, journal affiché) : le démarrage normal dira la cause
# La ligne « SONDE : code de sortie de mongod : N » donne toujours le code réel de mongod (relevé par le job CI sonde-volume).
# Variables : DELAI_SONDE (s, défaut 60), PORT_SONDE (défaut 27099).
set -uo pipefail

donnees=${1:-${DOSSIER_DONNEES_MONGO:-/data/db}}
delai=${DELAI_SONDE:-60}
port=${PORT_SONDE:-27099}
WT_MAJEURE_MAX=10
MOTIFS_INCOMPATIBLE='featureCompatibilityVersion|UPGRADE PROBLEM|Version incompatibility detected|unsupported WiredTiger file version|WiredTiger version mismatch'

if [ ! -e "$donnees/WiredTiger" ]; then
  echo "SONDE : aucune base dans $donnees (premier démarrage)."
  exit 0
fi

# Version du moteur qui a écrit le dossier : ligne « WiredTiger 11.3.0: (…) » du fichier texte « WiredTiger ».
version_wiredtiger() {
  sed -n 's/^WiredTiger \([0-9][0-9]*\.[0-9][0-9.]*\):.*/\1/p' "$donnees/WiredTiger" 2>/dev/null | head -n 1
}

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
echo "SONDE : code de sortie de mongod : $code"
wt=$(version_wiredtiger)
[ -z "$wt" ] || echo "SONDE : dossier écrit par WiredTiger $wt"
if [ "$code" = 132 ] || grep -q 'Illegal instruction' "$journal"; then
  echo "SONDE : Illegal instruction (code $code)."
  tail -n 20 "$journal"
  exit 132
fi
majeure=${wt%%.*}
if [ "$code" = 62 ] || grep -Eq "$MOTIFS_INCOMPATIBLE" "$journal" || [ "${majeure:-0}" -gt "$WT_MAJEURE_MAX" ]; then
  echo "SONDE : volume incompatible (code $code, featureCompatibilityVersion ou WiredTiger ${wt:-inconnu} : version plus récente de MongoDB)."
  grep -E -m 3 "$MOTIFS_INCOMPATIBLE" "$journal" || tail -n 20 "$journal"
  exit 62
fi
echo "SONDE : non concluante (code $code)."
tail -n 20 "$journal"
exit "$code"
