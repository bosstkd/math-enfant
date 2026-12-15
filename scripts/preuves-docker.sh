#!/usr/bin/env bash
# Preuves RÉELLES de la commande de test unique (scripts/tests-conteneurs.sh) avec le vrai Docker, réunies dans un
# dossier (artefact CI « preuves-docker », ou à joindre depuis un poste WSL2/Linux/macOS dont Docker est utilisable) :
#   environnement.txt   système (WSL2 détecté par /proc/version), versions Docker/Compose, AVX, dossier du clone
#   lancement-1.log     1er lancement depuis un clone neuf sous ~ (git clone, aucun .env)   → code 0 attendu
#   lancement-2.log     2e lancement consécutif, sans nettoyage manuel                       → code 0 attendu
#   lancement-3.log     3e lancement avec un MongoDB local qui occupe le port 27017 de l'hôte → code 0 attendu
#   restes-<n>.txt      après chaque lancement : « docker ps -a -q » et « docker volume ls -q » filtrés sur le
#                       projet lmej-test → sorties vides attendues
#   resume.md           tableau étape / code / restes / verdict
# MongoDB local : un port 27017 déjà ouvert est gardé tel quel ; sinon un conteneur « lmej-preuve-mongo » (mongo:4.4.29,
# démarre sans AVX, hors projet lmej-test) le publie sur 127.0.0.1:27017 le temps du 3e lancement, puis est supprimé.
# Usage : ./scripts/preuves-docker.sh [dépôt]   (défaut : ce dépôt ; le clone prend son dernier commit)
# Variables : DOSSIER_PREUVES (défaut : dossier temporaire affiché), DOSSIER_CLONE (défaut : $HOME),
#             PORT_MONGO_LOCAL (27017), ATTENTE_MONGO_LOCAL (secondes, 120).
# Code : 0 si les trois lancements donnent 0 et ne laissent rien ; 1 sinon ; 3 si Docker est inutilisable.
set -uo pipefail
outils=$(cd "$(dirname "$0")" && pwd)
source_depot=$(cd "${1:-$outils/..}" && pwd)
PROJET=lmej-test
FILTRE="label=com.docker.compose.project=$PROJET"
CONTENEUR_MONGO=lmej-preuve-mongo
PORT_MONGO_LOCAL=${PORT_MONGO_LOCAL:-27017}
ATTENTE_MONGO_LOCAL=${ATTENTE_MONGO_LOCAL:-120}
preuves=${DOSSIER_PREUVES:-$(mktemp -d)}
mkdir -p "$preuves"
clone="${DOSSIER_CLONE:-$HOME}/lmej-preuve-$$"
mongo_lance=0

nettoyer() {
  if [ "$mongo_lance" = 1 ]; then docker rm -f "$CONTENEUR_MONGO" >/dev/null 2>&1 || true; fi
  rm -rf "$clone"
}
trap nettoyer EXIT

etat=$(bash "$outils/etat-docker.sh" 2>"$preuves/etat-docker.txt")
if [ "$etat" != pret ]; then
  echo "Docker inutilisable ($etat) : $(cat "$preuves/etat-docker.txt") Preuves impossibles ici." >&2
  exit 3
fi

port_ouvert() { (exec 3<>"/dev/tcp/127.0.0.1/$PORT_MONGO_LOCAL") 2>/dev/null; }

{
  echo "Date : $(date -u +%Y-%m-%dT%H:%M:%SZ)"
  echo "Système : $(uname -srm)"
  if grep -qi microsoft /proc/version 2>/dev/null; then echo "WSL2 : oui"; else echo "WSL2 : non"; fi
  if grep -qw avx /proc/cpuinfo 2>/dev/null; then echo "AVX : oui"; else echo "AVX : non (ou inconnu)"; fi
  echo "Docker (serveur) : $(docker version --format '{{.Server.Version}}' 2>/dev/null || echo inconnu)"
  echo "Docker Compose : $(docker compose version --short 2>/dev/null || echo inconnu)"
  echo "DOCKER_HOST : ${DOCKER_HOST:-(vide)}"
  echo "Clone : $clone (sous \$HOME : $([ "${clone#"$HOME"/}" != "$clone" ] && echo oui || echo non))"
  echo "Commit : $(git -C "$source_depot" rev-parse HEAD 2>/dev/null || echo inconnu)"
} >"$preuves/environnement.txt"
cat "$preuves/environnement.txt"

echo "=== Clone neuf : $clone ==="
git clone --quiet "$source_depot" "$clone" || { echo "ÉCHEC : clone de $source_depot impossible" >&2; exit 1; }
[ ! -e "$clone/.env" ] || { echo "ÉCHEC : le clone contient un .env" >&2; exit 1; }

resultat=0
printf '| Lancement | Situation | Code | Restes | Verdict |\n|---|---|---|---|---|\n' >"$preuves/resume.md"

lancer() {
  local n=$1 situation=$2 code restes verdict
  echo "=== Lancement $n : $situation ==="
  (cd "$clone" && ./scripts/tests-conteneurs.sh) >"$preuves/lancement-$n.log" 2>&1
  code=$?
  echo "code de sortie : $code" >>"$preuves/lancement-$n.log"
  {
    echo "\$ docker ps -a -q --filter $FILTRE"
    docker ps -a -q --filter "$FILTRE"
    echo "\$ docker volume ls -q --filter $FILTRE"
    docker volume ls -q --filter "$FILTRE"
  } >"$preuves/restes-$n.txt" 2>&1
  restes=$(grep -vc '^\$ ' "$preuves/restes-$n.txt")
  if [ "$code" = 0 ] && [ "$restes" = 0 ]; then verdict=OK; else verdict=KO; resultat=1; fi
  printf '| %s | %s | %s | %s | %s |\n' "$n" "$situation" "$code" "$restes" "$verdict" >>"$preuves/resume.md"
  echo "$verdict lancement $n : code $code, $restes conteneur(s)/volume(s) restant(s)"
  if [ "$verdict" = KO ] && [ "${GITHUB_ACTIONS:-}" = true ]; then echo "::error title=Preuves Docker::lancement $n ($situation) : code $code, restes $restes"; fi
}

lancer 1 "clone neuf, sans .env"
lancer 2 "2e lancement consécutif"

if port_ouvert; then
  echo "MongoDB local : port $PORT_MONGO_LOCAL déjà ouvert sur l'hôte, gardé tel quel." | tee -a "$preuves/environnement.txt"
else
  echo "MongoDB local : conteneur $CONTENEUR_MONGO publié sur 127.0.0.1:$PORT_MONGO_LOCAL" | tee -a "$preuves/environnement.txt"
  docker rm -f "$CONTENEUR_MONGO" >/dev/null 2>&1 || true
  mongo_lance=1
  docker run -d --name "$CONTENEUR_MONGO" -p "127.0.0.1:$PORT_MONGO_LOCAL:27017" mongo:4.4.29@sha256:52c42cbab240b3c5b1748582cc13ef46d521ddacae002bbbda645cebed270ec0 >/dev/null
  ecoule=0
  until port_ouvert || [ "$ecoule" -ge "$ATTENTE_MONGO_LOCAL" ]; do
    sleep 1
    ecoule=$((ecoule + 1))
  done
fi
if port_ouvert; then
  lancer 3 "MongoDB local sur $PORT_MONGO_LOCAL"
else
  echo "KO : port $PORT_MONGO_LOCAL jamais ouvert, 3e lancement impossible" >&2
  printf '| 3 | MongoDB local sur %s | - | - | KO (port jamais ouvert) |\n' "$PORT_MONGO_LOCAL" >>"$preuves/resume.md"
  resultat=1
fi

echo
cat "$preuves/resume.md"
echo "Preuves : $preuves"
exit "$resultat"
