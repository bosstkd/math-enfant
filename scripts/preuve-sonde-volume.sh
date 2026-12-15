#!/usr/bin/env bash
# Observation RÉELLE de la sonde du volume (story #226) : réponse de mongod 4.4.29 en lecture seule sur un volume
# écrit par la version 8 de MongoDB, à travers ./scripts/demarrer-dev.sh. Exige le vrai Docker (code 3 sinon, rien
# d'écrit) et un processeur avec AVX (la version 8 de MongoDB en a besoin) : lancé par le job CI « sonde-volume ».
# Déroulé (projet PROJET_SONDE, défaut lmej-sonde ; fichier docker-compose.devpilot.yml, aucun port publié) :
#   1. nettoyage préalable (conteneur d'écriture, down -v du projet, volume) ;
#   2. volume « <projet>_donnees-mongo » créé (étiquettes Compose) puis écrit par la version 8 de MongoDB
#      (IMAGE_MONGO_RECENTE, figée par digest) : démarrage jusqu'à « Waiting for connections », arrêt propre ;
#   3. ./scripts/demarrer-dev.sh : code 62 exigé, « docker volume rm <volume> » affiché, volume toujours présent,
#      aucun service démarré ; le code RÉEL de mongod (ligne « SONDE : code de sortie de mongod : N ») est relevé ;
#   4. remise à zéro par la commande affichée (docker volume rm), puis ./scripts/demarrer-dev.sh : code 0
#      (premier démarrage, services sains, /api/sante 200) ;
#   5. fichier SORTIE_PREUVE (statut, critères, sorties brutes) ; nettoyage complet (down -v, volume) à la sortie.
# En CI (GITHUB_ACTIONS=true) : annotation « ::notice title=sonde-volume:: » avec le statut et le code réel de mongod.
# Variables : SORTIE_PREUVE (défaut ${TMPDIR:-/tmp}/preuve-sonde-volume.md), PROJET_SONDE, DELAI_ECRITURE (s, 120),
#   DEMARRER_DEV (défaut scripts/demarrer-dev.sh de ce dépôt).
# Codes : 0 tous critères conformes ; 1 au moins un critère non conforme ; 3 Docker inutilisable (rien d'écrit).
set -uo pipefail
racine=$(cd "$(dirname "$0")/.." && pwd)
cd "$racine" || exit 1

PROJET=${PROJET_SONDE:-lmej-sonde}
FICHIER=docker-compose.devpilot.yml
VOLUME="${PROJET}_donnees-mongo"
ECRITURE="${PROJET}-ecriture-recente"
IMAGE_MONGO_RECENTE=mongo:8.0.40@sha256:a41c17abd625b1417858c7c316906cf295f219a8d2fa19340b96be04b3233908
DELAI_ECRITURE=${DELAI_ECRITURE:-120}
DEMARRER_DEV=${DEMARRER_DEV:-$racine/scripts/demarrer-dev.sh}
sortie_preuve=${SORTIE_PREUVE:-${TMPDIR:-/tmp}/preuve-sonde-volume.md}

if ! [[ "$DELAI_ECRITURE" =~ ^[1-9][0-9]*$ ]]; then
  echo "ÉCHEC : DELAI_ECRITURE doit être un nombre entier de secondes." >&2
  exit 2
fi

travail=$(mktemp -d)
dc() { docker compose -p "$PROJET" -f "$FICHIER" "$@"; }
nettoyer() {
  docker rm -f "$ECRITURE" >/dev/null 2>&1 || true
  dc down -v --remove-orphans >/dev/null 2>&1 || true
  docker volume rm -f "$VOLUME" >/dev/null 2>&1 || true
}
a_la_sortie() {
  local code=$?
  nettoyer
  rm -rf "$travail"
  exit "$code"
}
trap a_la_sortie EXIT

etat=$(bash "$racine/scripts/etat-docker.sh" 2>"$travail/etat-docker.txt") || true
if [ "$etat" != pret ]; then
  echo "Docker inutilisable ($etat) : $(cat "$travail/etat-docker.txt") Observation impossible ici, rien n'est écrit." >&2
  exit 3
fi

criteres=()
critere() { criteres+=("$1|$2"); echo "[$2] $1"; }

echo "1/4 Nettoyage préalable (projet $PROJET)"
nettoyer

echo "2/4 Volume $VOLUME écrit par la version 8 de MongoDB"
ecrit="NON CONFORME"
if docker volume create --label "com.docker.compose.project=$PROJET" --label com.docker.compose.volume=donnees-mongo "$VOLUME" >"$travail/ecriture.txt" 2>&1 &&
  docker run -d --name "$ECRITURE" --network none -v "$VOLUME:/data/db" "$IMAGE_MONGO_RECENTE" >>"$travail/ecriture.txt" 2>&1; then
  fin=$((SECONDS + DELAI_ECRITURE))
  until docker logs "$ECRITURE" 2>&1 | grep -q 'Waiting for connections'; do
    if [ "$SECONDS" -ge "$fin" ] || [ "$(docker inspect --format '{{.State.Running}}' "$ECRITURE" 2>/dev/null)" = false ]; then break; fi
    sleep 2
  done
  if docker logs "$ECRITURE" 2>&1 | grep -q 'Waiting for connections' && docker stop -t 60 "$ECRITURE" >>"$travail/ecriture.txt" 2>&1; then
    ecrit=OK
  else
    docker logs --tail 20 "$ECRITURE" >>"$travail/ecriture.txt" 2>&1
    ecrit="NON CONFORME (la version 8 de MongoDB n'a pas démarré sur le volume)"
  fi
  docker rm -f "$ECRITURE" >/dev/null 2>&1 || true
fi
critere "Volume $VOLUME écrit puis arrêté proprement par la version 8 de MongoDB" "$ecrit"

echo "3/4 ./scripts/demarrer-dev.sh sur ce volume (arrêt attendu, code 62)"
code_sonde=0
PROJET_DEV=$PROJET FICHIER_COMPOSE=$FICHIER bash "$DEMARRER_DEV" >"$travail/demarrage-recent.txt" 2>&1 || code_sonde=$?
cat "$travail/demarrage-recent.txt"
code_mongod=$(sed -n 's/^SONDE : code de sortie de mongod : \([0-9]*\).*/\1/p' "$travail/demarrage-recent.txt" | head -n 1)
if [ "$code_sonde" = 62 ]; then critere "demarrer-dev.sh : code 62 (volume incompatible)" OK
else critere "demarrer-dev.sh : code 62 (volume incompatible)" "NON CONFORME (code $code_sonde)"; fi
if grep -qF "docker volume rm $VOLUME" "$travail/demarrage-recent.txt"; then critere "Commande « docker volume rm $VOLUME » affichée" OK
else critere "Commande « docker volume rm $VOLUME » affichée" "NON CONFORME (absente)"; fi
if docker volume inspect "$VOLUME" >/dev/null 2>&1; then critere "Volume toujours présent (aucun effacement)" OK
else critere "Volume toujours présent (aucun effacement)" "NON CONFORME (volume supprimé)"; fi
if [ -z "$(dc ps -a -q 2>/dev/null)" ]; then critere "Aucun service démarré avant la remise à zéro" OK
else critere "Aucun service démarré avant la remise à zéro" "NON CONFORME (conteneurs du projet présents)"; fi

echo "4/4 Remise à zéro (docker volume rm $VOLUME) puis premier démarrage"
docker volume rm "$VOLUME" >"$travail/remise.txt" 2>&1 || true
code_neuf=0
PROJET_DEV=$PROJET FICHIER_COMPOSE=$FICHIER bash "$DEMARRER_DEV" >"$travail/demarrage-neuf.txt" 2>&1 || code_neuf=$?
tail -n 15 "$travail/demarrage-neuf.txt"
if [ "$code_neuf" = 0 ]; then critere "Après remise à zéro : demarrer-dev.sh code 0 (services sains, /api/sante 200)" OK
else critere "Après remise à zéro : demarrer-dev.sh code 0 (services sains, /api/sante 200)" "NON CONFORME (code $code_neuf)"; fi

statut=CONFORME
for c in "${criteres[@]}"; do [ "${c#*|}" = OK ] || statut="NON CONFORME"; done
{
  echo "# Observation de la sonde du volume (version 8 de MongoDB)"
  echo
  echo "Statut : $statut"
  echo
  echo "Date (UTC) : $(date -u +%Y-%m-%dT%H:%M:%SZ) ; système : $(uname -srm) ; image d'écriture : $IMAGE_MONGO_RECENTE"
  echo
  echo "Code réel de mongod 4.4.29 en lecture seule sur ce volume : ${code_mongod:-non relevé}"
  echo
  echo "| Critère | Résultat |"
  echo "| --- | --- |"
  for c in "${criteres[@]}"; do echo "| ${c%%|*} | ${c#*|} |"; done
  echo
  echo "## Sorties brutes"
  for f in ecriture demarrage-recent remise demarrage-neuf; do
    echo
    echo "### $f"
    echo
    echo '```text'
    sed "s#$HOME#~#g" "$travail/$f.txt" 2>/dev/null
    echo '```'
  done
} >"$sortie_preuve"
echo "Statut : $statut (code réel de mongod : ${code_mongod:-non relevé}) — $sortie_preuve"
# Story #227 : l'artefact exige un jeton GitHub, pas les annotations. En CI, statut et code réel de mongod sont donc
# publiés en annotation « notice », lisible sans jeton (API check-runs/<id>/annotations).
if [ "${GITHUB_ACTIONS:-}" = true ]; then
  echo "::notice title=sonde-volume::Statut : $statut ; code réel de mongod 4.4.29 en lecture seule sur le volume de la version 8 : ${code_mongod:-non relevé}"
fi
[ "$statut" = CONFORME ]
