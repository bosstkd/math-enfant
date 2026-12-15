#!/usr/bin/env bash
# Preuve RÉELLE (story #219, reprend #218) : l'application démarre sur le poste WSL2 du décideur avec MongoDB 4.4.29,
# un exercice est joué et sa progression relue en base. Écrit docs/preuves/demarrage-wsl2-mongo44.md (sorties brutes,
# sans secret, dossier personnel remplacé par « ~ ») et la capture docs/preuves/demarrage-wsl2-accueil.png.
# Exige le vrai Docker (code 3 sinon, rien d'écrit). Travaille dans CE dépôt, sur les volumes existants du poste.
# Déroulé :
#   1. environnement : système, WSL2, « grep -c avx /proc/cpuinfo », docker version, docker compose version ;
#   2. démarrage actuel : JOURNAL_ECHEC (journal brut d'un échec déjà constaté, avec CODE_ECHEC) s'il est fourni,
#      sinon ./scripts/demarrer-dev.sh lancé tel quel ; journal brut, code de sortie, cause (132 « Illegal
#      instruction » = AVX ; 62 « featureCompatibilityVersion » = volume de la version 8 de MongoDB ; autre décrite),
#      « docker volume ls » (le volume n'est jamais effacé par le démarrage) ;
#   3. volume incompatible (62) : remise à zéro UNIQUE seulement avec l'option --remise-a-zero (down puis
#      docker volume rm : efface les progressions locales) ; sans elle, preuve NON CONFORME et marche à suivre ;
#   4. ./scripts/demarrer-dev.sh (une seule commande) : code 0 ; docker compose ps (mongo, api, web « healthy ») ;
#      db.version() du serveur MongoDB ; GET /api/sante = 200 ; accueil capturé avec ses quatre opérations
#      (scripts/capture-accueil.mjs) ; client/e2e/apiReelle.e2e.js avec E2E_URL (exercice joué contre la pile) ;
#      progressions relues en base par « mongo --eval » ; 2e démarrage sur le volume 4.4 sans aucune alerte.
# Les services restent démarrés à la fin (arrêt : docker compose -p <projet> -f docker-compose.yml down).
# Usage : ./scripts/preuve-demarrage-wsl2.sh [--remise-a-zero]
# En CI (GITHUB_ACTIONS=true, job preuve-demarrage-wsl2) : lieu « runner GitHub Actions » écrit dans le fichier,
#   annotation « ::notice title=preuve-demarrage-wsl2:: » avec le statut.
# Variables : SORTIE_PREUVE, CAPTURE_ACCUEIL, JOURNAL_ECHEC + CODE_ECHEC, PROJET_DEV, PORT_FRONT (8080),
#   E2E_NAVIGATEURS (chromium).
# Codes : 0 tous critères conformes ; 1 au moins un non conforme ; 2 option inconnue ; 3 Docker inutilisable.
set -uo pipefail
racine=$(cd "$(dirname "$0")/.." && pwd)
cd "$racine" || exit 1

remise=0
for arg in "$@"; do
  case "$arg" in
    --remise-a-zero) remise=1 ;;
    *) echo "Option inconnue : $arg (seule --remise-a-zero est admise)" >&2; exit 2 ;;
  esac
done

FICHIER=docker-compose.yml
nom_projet() { printf '%s' "$1" | tr '[:upper:]' '[:lower:]' | tr -cd 'a-z0-9_-'; }
projet_compose() { sed -nE 's/^name:[[:space:]]*"?([a-z0-9_-]+)"?[[:space:]]*$/\1/p' "$1" 2>/dev/null | head -n 1; }
projet=${PROJET_DEV:-$(projet_compose "$FICHIER")}
projet=${projet:-$(nom_projet "$(basename "$racine")")}
export PROJET_DEV=$projet FICHIER_COMPOSE=$FICHIER
volume="${projet}_donnees-mongo"
url="http://localhost:${APP_PORT:-${PORT_FRONT:-8080}}/"
NAVIGATEURS=${E2E_NAVIGATEURS:-chromium}
sortie_preuve=${SORTIE_PREUVE:-$racine/docs/preuves/demarrage-wsl2-mongo44.md}
# Lieu de la preuve (story #227) : le job CI « preuve-demarrage-wsl2 » rejoue ce script sur un runner Linux ; son
# fichier le dit et ne remplace jamais la preuve versionnée du poste WSL2.
if [ "${GITHUB_ACTIONS:-}" = true ]; then
  lieu="un runner GitHub Actions (job CI preuve-demarrage-wsl2 ; ne remplace pas la preuve du poste WSL2 du décideur)"
  lieu_court="le runner GitHub Actions"
else
  lieu="le poste du décideur"
  lieu_court="le poste du décideur"
fi
capture=${CAPTURE_ACCUEIL:-$racine/docs/preuves/demarrage-wsl2-accueil.png}
travail=$(mktemp -d)
trap 'rm -rf "$travail"' EXIT
dc() { docker compose -p "$projet" -f "$FICHIER" "$@"; }

etat=$(bash "$racine/scripts/etat-docker.sh" 2>"$travail/etat.txt") || true
if [ "$etat" != pret ]; then
  echo "Docker inutilisable ($etat) : $(cat "$travail/etat.txt") Preuve impossible ici, rien n'est écrit." >&2
  exit 3
fi

criteres=()
critere() { criteres+=("$1|$2"); echo "[$2] $1"; }
verdict() { if [ -z "$1" ]; then echo OK; else echo "NON CONFORME (${1%, })"; fi; }

# ---------- 1. Environnement ----------
avx=$(grep -c avx /proc/cpuinfo 2>/dev/null)
{
  echo "Date (UTC) : $(date -u +%Y-%m-%dT%H:%M:%SZ)"
  echo "Système : $(uname -srm)"
  if grep -qi microsoft /proc/version 2>/dev/null; then echo "WSL2 : oui"; else echo "WSL2 : non"; fi
  echo "\$ grep -c avx /proc/cpuinfo"
  echo "${avx:-0}"
  echo "\$ docker version"
  docker version 2>&1
  echo "\$ docker compose version"
  docker compose version 2>&1
} >"$travail/environnement.txt"

# ---------- 2. Démarrage actuel (échec reproduit) ----------
if [ -n "${JOURNAL_ECHEC:-}" ]; then
  cp "$JOURNAL_ECHEC" "$travail/echec.txt"
  code_echec=${CODE_ECHEC:-inconnu}
  origine="journal fourni (JOURNAL_ECHEC), code fourni (CODE_ECHEC)"
else
  code_echec=0
  bash scripts/demarrer-dev.sh >"$travail/echec.txt" 2>&1 || code_echec=$?
  origine="./scripts/demarrer-dev.sh lancé tel quel sur l'état actuel du poste"
fi
docker volume ls >"$travail/volumes-apres-echec.txt" 2>&1
if [ "$code_echec" = 132 ] || grep -q 'Illegal instruction' "$travail/echec.txt"; then
  cause="132 « Illegal instruction » : instructions AVX absentes du processeur (avx relevé : ${avx:-0})."
elif [ "$code_echec" = 62 ] || grep -q 'featureCompatibilityVersion' "$travail/echec.txt"; then
  cause="62 « featureCompatibilityVersion » : volume $volume créé par la version 8 de MongoDB, refusé par 4.4.29."
elif [ "$code_echec" = 0 ]; then
  cause="aucun échec : le démarrage passe déjà sur ce poste."
else
  cause="autre cause (code $code_echec) : $(grep -m 1 -E 'ÉCHEC|Error|error' "$travail/echec.txt" || tail -n 1 "$travail/echec.txt")"
fi
critere "Échec actuel consigné (journal brut, code $code_echec, grep -c avx = ${avx:-0})" OK
echo "Cause : $cause"
volume_garde=
if [ "$code_echec" = 62 ]; then
  if grep -qw -- "$volume" "$travail/volumes-apres-echec.txt" && grep -qF "docker volume rm $volume" "$travail/echec.txt"; then volume_garde=OK
  else volume_garde="NON CONFORME (volume absent de docker volume ls ou commande docker volume rm non affichée)"; fi
  critere "Volume de la version 8 : arrêt code 62, « docker volume rm $volume » affiché, volume toujours présent" "$volume_garde"
fi

# ---------- 3. Remise à zéro unique (seulement sur demande) ----------
pret=1
: >"$travail/remise.txt"
if [ "$code_echec" = 62 ] || [ "$code_echec" = 132 ]; then
  if [ "$remise" = 1 ] && [ "$code_echec" = 62 ]; then
    { echo "\$ docker compose -p $projet -f $FICHIER down"; dc down 2>&1; echo "\$ docker volume rm $volume"; docker volume rm "$volume" 2>&1; } >"$travail/remise.txt"
  else
    pret=0
  fi
fi

# ---------- 4. Démarrage en une commande et vérifications ----------
code_dem=non-lance code_sante=non-mesure version='' code_e2e=non-lance code_lecture=non-lance
: >"$travail/demarrage.txt"; : >"$travail/ps.txt"; : >"$travail/accueil.txt"; : >"$travail/e2e.txt"; : >"$travail/lecture.txt"; : >"$travail/second.txt"
if [ "$pret" = 1 ]; then
  if [ "$code_echec" = 0 ] && [ -z "${JOURNAL_ECHEC:-}" ]; then
    cp "$travail/echec.txt" "$travail/demarrage.txt"; code_dem=0
  else
    code_dem=0
    bash scripts/demarrer-dev.sh >"$travail/demarrage.txt" 2>&1 || code_dem=$?
  fi
  dc ps >"$travail/ps.txt" 2>&1
  version=$(dc exec -T mongo mongo --quiet --eval 'db.version()' 2>&1 | tr -d '\r' | tail -n 1)
  code_sante=$(curl -s -o "$travail/sante.json" -w '%{http_code}' "${url}api/sante" 2>/dev/null) || true
  # Navigateurs préparés AVANT la capture (story #227) : capture-accueil.mjs ouvre Chromium, absent d'un poste neuf.
  for navigateur in chromium ${NAVIGATEURS//,/ }; do
    case " ${prepares:-} " in *" $navigateur "*) continue ;; esac
    prepares="${prepares:-} $navigateur"
    exports=$(bash scripts/preparer-navigateur.sh "$navigateur" 2>>"$travail/e2e.txt") && eval "$exports"
  done
  code_capture=0
  mkdir -p "$(dirname "$capture")"
  (cd client && node ../scripts/capture-accueil.mjs "$url" "$capture") >"$travail/accueil.txt" 2>&1 || code_capture=$?
  code_e2e=0
  (cd client && E2E_URL=$url E2E_NAVIGATEURS=$NAVIGATEURS npx playwright test e2e/apiReelle.e2e.js) >>"$travail/e2e.txt" 2>&1 || code_e2e=$?
  code_lecture=0
  # shellcheck disable=SC2016 # script JavaScript du client mongo, aucune expansion voulue
  # Identifiants lus DANS le conteneur (variable d'environnement ou secret généré) : jamais en ligne de commande.
  dc exec -T mongo mongo --quiet --eval '
var mdp = _getEnv("MONGO_INITDB_ROOT_PASSWORD") || cat("/secrets/mongo-motdepasse").trim();
db.getSiblingDB("admin").auth(_getEnv("MONGO_INITDB_ROOT_USERNAME") || "maths-en-jouant", mdp);
var p = db.getSiblingDB("maths-en-jouant").progressions;
print("progressions en base : " + p.count());
p.find({}, { _id: 0, profilId: 1, operation: 1, niveau: 1, derniereSerie: 1, totaux: 1 }).sort({ _id: -1 }).limit(5).forEach(printjson);' \
    >"$travail/lecture.txt" 2>&1 || code_lecture=$?
  code_second=0
  bash scripts/demarrer-dev.sh >"$travail/second.txt" 2>&1 || code_second=$?
fi

detail=""
[ "$pret" = 1 ] || detail+="démarrage non tenté : volume incompatible gardé, relancer avec --remise-a-zero, "
[ "$code_dem" = 0 ] || detail+="code $code_dem, "
for s in mongo api web; do grep -E "(^|[-_ ])$s([-_ ]|$)" "$travail/ps.txt" | grep -q '(healthy)' || detail+="$s non healthy, "; done
critere "Une seule commande (./scripts/demarrer-dev.sh) : code 0, mongo, api, web « healthy »" "$(verdict "$detail")"
detail=""; [ "$version" = 4.4.29 ] || detail="db.version() = « $version »"
critere "Serveur MongoDB 4.4.29 en bonne santé" "$(verdict "$detail")"
detail=""; [ "$code_sante" = 200 ] || detail="code HTTP $code_sante"
critere "GET /api/sante : 200" "$(verdict "$detail")"
detail=""
[ "${code_capture:-1}" = 0 ] || detail+="capture en échec, "
grep -q 'Opérations affichées : Addition, Soustraction, Multiplication, Division' "$travail/accueil.txt" || detail+="quatre opérations absentes, "
critere "Accueil React : quatre opérations, capture jointe" "$(verdict "$detail")"
detail=""; [ "$code_e2e" = 0 ] && grep -qE '[0-9]+ passed' "$travail/e2e.txt" || detail="code $code_e2e"
critere "apiReelle.e2e.js avec E2E_URL : exercice joué" "$(verdict "$detail")"
detail=""; [ "$code_lecture" = 0 ] && grep -qE 'progressions en base : [1-9]' "$travail/lecture.txt" || detail="aucune progression relue (code $code_lecture)"
critere "Progression relue en base par mongo --eval" "$(verdict "$detail")"
detail=""
[ "${code_second:-1}" = 0 ] || detail+="code ${code_second:-non lancé}, "
! grep -qE 'ÉCHEC|AVERTISSEMENT|non concluante' "$travail/second.txt" || detail+="alerte affichée, "
critere "Volume 4.4 : 2e démarrage sans aucune alerte" "$(verdict "$detail")"

statut=CONFORME
for c in "${criteres[@]}"; do [ "${c#*|}" = OK ] || statut="NON CONFORME"; done

# shellcheck disable=SC2016 # balises Markdown littérales
bloc() { echo; echo "\`\`\`text"; sed 's/```/` ` `/g' "$1"; echo "\`\`\`"; }
mkdir -p "$(dirname "$sortie_preuve")"
{
  echo "# Preuve : démarrage sur le poste WSL2 avec MongoDB 4.4.29"
  echo
  echo "Statut : $statut"
  echo
  echo "Produite par \`./scripts/preuve-demarrage-wsl2.sh$([ "$remise" = 1 ] && echo ' --remise-a-zero')\` sur $lieu (projet \`$projet\`, \`$FICHIER\`, $url). Rejouable par la même commande."
  echo
  echo "## Critères"
  echo
  echo "| Critère | Résultat |"
  echo "| --- | --- |"
  for c in "${criteres[@]}"; do echo "| ${c%%|*} | ${c#*|} |"; done
  echo
  echo "## Environnement"
  bloc "$travail/environnement.txt"
  echo
  echo "## Échec actuel du démarrage"
  echo
  echo "Origine : $origine. Code de sortie : $code_echec."
  echo
  echo "Cause : $cause"
  bloc "$travail/echec.txt"
  echo
  echo "docker volume ls après cet échec :"
  bloc "$travail/volumes-apres-echec.txt"
  echo
  echo "## Remise à zéro du volume"
  if [ -s "$travail/remise.txt" ]; then bloc "$travail/remise.txt"; else echo; echo "Aucune (non nécessaire ou non demandée)."; fi
  echo
  echo "## Démarrage en une commande"
  echo
  echo "\`./scripts/demarrer-dev.sh\` : code $code_dem."
  bloc "$travail/demarrage.txt"
  echo
  echo "docker compose ps :"
  bloc "$travail/ps.txt"
  echo
  echo "Version du serveur MongoDB (db.version()) : $version"
  echo
  echo "GET ${url}api/sante : $code_sante $(cat "$travail/sante.json" 2>/dev/null)"
  echo
  echo "## Accueil"
  echo
  echo "![Accueil sur $lieu_court]($(basename "$capture"))"
  bloc "$travail/accueil.txt"
  echo
  echo "## Exercice joué (apiReelle.e2e.js, E2E_URL=$url)"
  bloc "$travail/e2e.txt"
  echo
  echo "## Progression relue en base (mongo --eval)"
  bloc "$travail/lecture.txt"
  echo
  echo "## Second démarrage (volume 4.4)"
  bloc "$travail/second.txt"
} | sed "s#$HOME#~#g" >"$travail/preuve.md"

secret=$(dc exec -T mongo cat /secrets/mongo-motdepasse 2>/dev/null | tr -d '\r\n') || secret=
if [ -n "$secret" ] && grep -qF "$secret" "$travail/preuve.md"; then
  echo "ÉCHEC : le mot de passe MongoDB apparaît dans les sorties : preuve non écrite." >&2
  exit 1
fi
cp "$travail/preuve.md" "$sortie_preuve"
echo "Preuve écrite : $sortie_preuve (Statut : $statut)"
# En CI, statut lisible sans jeton (annotation) ; le fichier et la capture sont en artefact.
[ "${GITHUB_ACTIONS:-}" != true ] || echo "::notice title=preuve-demarrage-wsl2::Statut : $statut (runner GitHub Actions, ne remplace pas la preuve du poste WSL2)"
[ "$statut" = CONFORME ]
