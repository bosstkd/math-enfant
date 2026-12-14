#!/usr/bin/env bash
# Preuve RÉELLE de mise en service (story #223) sur le poste WSL2 de l'équipe : l'application complète tourne et
# revient seule après un redémarrage de Docker puis après « wsl --shutdown ». Dossier versionné DOSSIER_PREUVE
# (défaut docs/preuves/mise-en-service/), lié au hash du commit testé ; aucune sortie n'est jamais inventée.
# Le poste redémarre entre deux relevés : la preuve se fait donc en trois phases, chacune lancée à la main :
#   initial      prérequis (stories #215, #216, #217, #219 dans l'historique ; aucune exécution bloquante : aucun
#                processus Compose, aucun conteneur des projets de test/DevPilot) — sinon code 4, rien lancé ;
#                ./demarrer-app.sh ; /proc/cpuinfo filtré sur AVX, docker version, docker compose version,
#                db.version() (4.4.29), docker compose ps (mongo, api, web = nginx « healthy »), curl -i de l'API et
#                de l'accueil (200), capture de l'accueil, client/e2e/apiReelle.e2e.js avec E2E_URL sur l'accueil
#                réel, mongo non exposé (docker compose port mongo 27017 vide, ss -ltn sans 27017) ;
#   apres-docker après redémarrage de Docker (Docker Desktop « Restart ») : relevé horodaté SANS rien démarrer
#                (attente de la santé, docker compose ps, codes HTTP, dates de démarrage des conteneurs) ;
#   apres-wsl    après « wsl --shutdown » (PowerShell) puis réouverture de WSL : même relevé + date de démarrage
#                du noyau WSL (btime de /proc/stat) postérieure au relevé précédent ;
#   rediger      réécrit seulement README.md (aussi fait à la fin de chaque phase).
# Chaque relevé exige : même commit, arbre propre hors du dossier de preuves, et aucune relance de l'application
# (nombre de « Application prête » du journal de ./demarrer-app.sh inchangé depuis le relevé initial).
# Sorties brutes en .txt (dossier personnel remplacé par « ~ ») ; phase refusée (rien copié) si le mot de passe
# MongoDB y apparaît ; gitleaks (scripts/gitleaks.sh --fichiers) passé sur le dossier à chaque rédaction.
# Usage : ./scripts/preuve-mise-en-service.sh initial|apres-docker|apres-wsl|rediger
# Variables : DOSSIER_PREUVE, PROJET_APP, DELAI_SANTE (300), PAUSE_SANTE (5), E2E_NAVIGATEURS (chromium),
#   JOURNAL_DEMARRAGE (journal de demarrer-app.sh) ; pour les tests : DEMARRER_APP, GITLEAKS, FICHIER_CPUINFO,
#   FICHIER_STAT.
# Codes : 0 phase conforme (rediger : preuve CONFORME) ; 1 critère non conforme ou secret trouvé ; 2 usage ou phase
#   précédente absente ; 3 Docker inutilisable (rien écrit) ; 4 prérequis non remplis (rien lancé).
set -uo pipefail
racine=$(cd "$(dirname "$0")/.." && pwd)
cd "$racine" || exit 1

phase=${1:-}
case "$phase" in
  initial | apres-docker | apres-wsl | rediger) ;;
  *) echo "Usage : $0 initial|apres-docker|apres-wsl|rediger" >&2; exit 2 ;;
esac

DOSSIER=${DOSSIER_PREUVE:-$racine/docs/preuves/mise-en-service}
DELAI_SANTE=${DELAI_SANTE:-300}
PAUSE_SANTE=${PAUSE_SANTE:-5}
NAVIGATEURS=${E2E_NAVIGATEURS:-chromium}
JOURNAL_DEMARRAGE=${JOURNAL_DEMARRAGE:-$racine/journaux/demarrage-app.log}
DEMARRER_APP=${DEMARRER_APP:-$racine/demarrer-app.sh}
GITLEAKS=${GITLEAKS:-$racine/scripts/gitleaks.sh}
FICHIER_CPUINFO=${FICHIER_CPUINFO:-/proc/cpuinfo}
FICHIER_STAT=${FICHIER_STAT:-/proc/stat}
readonly PREREQUIS=(215 216 217 219)
readonly PROJETS_BLOQUANTS=(lmej-test lmej-e2e les-maths-en-jouant maths-clone lmej-sonde)
readonly PHASES=(1-initial 2-apres-redemarrage-docker 3-apres-wsl-shutdown)
case "$phase" in initial) rep=${PHASES[0]} ;; apres-docker) rep=${PHASES[1]} ;; apres-wsl) rep=${PHASES[2]} ;; *) rep= ;; esac

projet_compose() { sed -nE 's/^name:[[:space:]]*"?([a-z0-9_-]+)"?[[:space:]]*$/\1/p' "$1" 2>/dev/null | head -n 1; }
projet=${PROJET_APP:-$(projet_compose docker-compose.yml)}
projet=${projet:-maths-en-jouant-app}
fichiers_compose=(-f docker-compose.yml)
for o in docker-compose.override.yml docker-compose.override.yaml; do [ -f "$o" ] && fichiers_compose+=(-f "$o"); done
dc() { docker compose -p "$projet" "${fichiers_compose[@]}" "$@"; }

maintenant() { date -u +%Y-%m-%dT%H:%M:%SZ; }
# Valeur d'une clé d'un fichier resultat.env (lu, jamais exécuté).
valeur() { [ -f "$1" ] && sed -n "s/^$2=//p" "$1" | tail -n 1; }
travail=$(mktemp -d)
trap 'rm -rf "$travail"' EXIT

# ------------------------------------------------------------------ rédaction du README.md
verdict() { if [ -z "$1" ]; then echo OK; else echo "NON CONFORME (${1%, })"; fi; }
criteres=()
critere() { criteres+=("$1|$2"); }

# Critères communs aux relevés après redémarrage : $1 = fichier resultat.env, $2 = celui du relevé précédent.
criteres_releve() {
  local r=$1 prec=$2 initial=$DOSSIER/${PHASES[0]}/resultat.env d
  d=""; [ "$(valeur "$r" SAINS)" = oui ] || d="services non healthy : $(valeur "$r" NON_SAINS)"
  critere "$3 : docker compose ps, mongo, api et web (nginx) « healthy » ($(valeur "$r" DATE))" "$(verdict "$d")"
  d=""
  [ "$(valeur "$r" CODE_API)" = 200 ] || d+="API $(valeur "$r" CODE_API), "
  [ "$(valeur "$r" CODE_ACCUEIL)" = 200 ] || d+="accueil $(valeur "$r" CODE_ACCUEIL), "
  critere "$3 : HTTP 200 de l'API et de l'accueil" "$(verdict "$d")"
  d=""
  [ "$(valeur "$r" DEMARRAGES)" = "$(valeur "$initial" DEMARRAGES)" ] || d+="./demarrer-app.sh relancé, "
  [ "$(valeur "$r" DEMARRES_MIN)" -gt "$(valeur "$prec" FIN)" ] 2>/dev/null || d+="conteneurs non redémarrés depuis le relevé précédent, "
  critere "$3 : conteneurs repartis seuls, sans relance manuelle" "$(verdict "$d")"
}

rediger() {
  local i="$DOSSIER/${PHASES[0]}/resultat.env" a="$DOSSIER/${PHASES[1]}/resultat.env" w="$DOSSIER/${PHASES[2]}/resultat.env"
  local d statut commit code_gl
  [ -f "$i" ] || { echo "Relevé initial absent : README.md laissé tel quel (EN ATTENTE)."; return 1; }
  criteres=()
  commit=$(valeur "$i" COMMIT)
  critere "Prérequis : stories #215, #216, #217, #219 terminées, aucune exécution bloquante" "$(valeur "$i" PREREQUIS)"
  d=""
  for f in "$i" "$a" "$w"; do
    [ -f "$f" ] || continue
    [ "$(valeur "$f" COMMIT)" = "$commit" ] || d+="commit $(valeur "$f" COMMIT) dans $(basename "$(dirname "$f")"), "
    [ "$(valeur "$f" ARBRE_PROPRE)" = oui ] || d+="modifications locales dans $(basename "$(dirname "$f")"), "
  done
  critere "Commit testé $commit, arbre propre hors du dossier de preuves, à chaque relevé" "$(verdict "$d")"
  d=""; [ "$(valeur "$i" CODE_DEMARRAGE)" = 0 ] || d="code $(valeur "$i" CODE_DEMARRAGE)"
  critere "./demarrer-app.sh : application prête" "$(verdict "$d")"
  d=""; [ "$(valeur "$i" VERSIONS_DOCKER)" = oui ] || d="docker version ou docker compose version en échec"
  critere "/proc/cpuinfo filtré sur AVX, docker version, docker compose version consignés" "$(verdict "$d")"
  d=""; [ "$(valeur "$i" VERSION_MONGO)" = 4.4.29 ] || d="db.version() = « $(valeur "$i" VERSION_MONGO) »"
  critere "db.version() du serveur MongoDB = 4.4.29 (relevé unique, valide aussi #218)" "$(verdict "$d")"
  d=""; [ "$(valeur "$i" SAINS)" = oui ] || d="services non healthy : $(valeur "$i" NON_SAINS)"
  critere "Relevé initial : docker compose ps, mongo, api et web (nginx) « healthy » ($(valeur "$i" DATE))" "$(verdict "$d")"
  d=""
  [ "$(valeur "$i" CODE_API)" = 200 ] || d+="API $(valeur "$i" CODE_API), "
  [ "$(valeur "$i" CODE_ACCUEIL)" = 200 ] || d+="accueil $(valeur "$i" CODE_ACCUEIL), "
  critere "curl -i : HTTP 200 de l'API (/api/sante) et de l'accueil" "$(verdict "$d")"
  d=""
  [ "$(valeur "$i" CODE_CAPTURE)" = 0 ] || d+="capture en échec, "
  [ "$(valeur "$i" OPERATIONS)" = oui ] || d+="quatre opérations absentes, "
  critere "Capture de l'accueil (quatre opérations)" "$(verdict "$d")"
  d=""; [ "$(valeur "$i" CODE_E2E)" = 0 ] && [ "$(valeur "$i" E2E_PASSES)" = oui ] || d="code $(valeur "$i" CODE_E2E)"
  critere "Playwright apiReelle.e2e.js avec E2E_URL sur l'accueil réel" "$(verdict "$d")"
  d=""
  [ "$(valeur "$i" PORT_MONGO)" = vide ] || d+="docker compose port mongo 27017 : $(valeur "$i" PORT_MONGO), "
  [ "$(valeur "$i" SS_27017)" = non ] || d+="27017 en écoute (ss -ltn), "
  critere "mongo non exposé : docker compose port vide, ss -ltn sans 27017" "$(verdict "$d")"
  if [ -f "$a" ]; then criteres_releve "$a" "$i" "Après redémarrage de Docker"
  else critere "Après redémarrage de Docker : relevé" "À RELEVER"; fi
  if [ -f "$w" ]; then
    criteres_releve "$w" "$a" "Après wsl --shutdown"
    d=""; [ "$(valeur "$w" BTIME)" -gt "$(valeur "$a" FIN)" ] 2>/dev/null || d="noyau WSL démarré avant le relevé précédent"
    critere "Après wsl --shutdown : WSL réellement redémarré" "$(verdict "$d")"
  else critere "Après wsl --shutdown : relevé" "À RELEVER"; fi
  code_gl=0
  bash "$GITLEAKS" --fichiers "$DOSSIER" >"$travail/gitleaks.txt" 2>&1 || code_gl=$?
  sed -i "s#$HOME#~#g" "$travail/gitleaks.txt"
  d=""; [ "$code_gl" = 0 ] || d="gitleaks code $code_gl"
  critere "gitleaks sur le dossier de preuves : aucun secret (mot de passe MongoDB absent, contrôlé à chaque relevé)" "$(verdict "$d")"

  statut=CONFORME
  for c in "${criteres[@]}"; do
    case "${c#*|}" in OK) ;; "À RELEVER") [ "$statut" = CONFORME ] && statut="EN COURS" ;; *) statut="NON CONFORME" ;; esac
  done
  # shellcheck disable=SC2016 # balises Markdown littérales
  bloc() { echo; echo '```text'; sed 's/```/` ` `/g' "$1"; echo '```'; }
  {
    echo "# Preuve : mise en service réelle sur le poste WSL2"
    echo
    echo "Statut : $statut"
    echo
    echo "Commit testé : $commit"
    echo
    echo "Produite par \`./scripts/preuve-mise-en-service.sh initial\`, \`apres-docker\` puis \`apres-wsl\` sur le poste de l'équipe (projet \`$projet\`, $(valeur "$i" URL)). Sorties brutes dans les sous-dossiers ; dernière rédaction : $(maintenant)."
    echo
    echo "## Critères"
    echo
    echo "| Critère | Résultat |"
    echo "| --- | --- |"
    for c in "${criteres[@]}"; do echo "| ${c%%|*} | ${c#*|} |"; done
    echo
    echo "## Story #218"
    echo
    echo "La story #218 (MongoDB 4.4 du poste WSL2) est validée par cette preuve : la version du serveur est relevée une seule fois, ici (\`db.version()\` = $(valeur "$i" VERSION_MONGO), [1-initial/version-mongo.txt](1-initial/version-mongo.txt)), sans second relevé."
    echo
    echo "## Relevé initial"
    echo
    echo "Fichiers : [prérequis](1-initial/prerequis.txt), [démarrage](1-initial/demarrage.txt), [AVX](1-initial/cpuinfo-avx.txt), [docker version](1-initial/docker-version.txt), [docker compose version](1-initial/docker-compose-version.txt), [curl -i API](1-initial/curl-api.txt), [curl -i accueil](1-initial/curl-accueil.txt), [Playwright](1-initial/playwright.txt), [mongo non exposé](1-initial/mongo-non-expose.txt)."
    echo
    echo "![Accueil sur le poste de l'équipe](1-initial/accueil.png)"
    bloc "$DOSSIER/${PHASES[0]}/ps.txt"
    bloc "$DOSSIER/${PHASES[0]}/codes-http.txt"
    for p in "${PHASES[@]:1}"; do
      [ -f "$DOSSIER/$p/resultat.env" ] || continue
      echo
      case "$p" in 2-*) echo "## Après redémarrage de Docker" ;; *) echo "## Après wsl --shutdown et réouverture de WSL" ;; esac
      bloc "$DOSSIER/$p/ps.txt"
      bloc "$DOSSIER/$p/codes-http.txt"
      bloc "$DOSSIER/$p/conteneurs.txt"
    done
    echo
    echo "## gitleaks sur le dossier"
    bloc "$travail/gitleaks.txt"
  } >"$DOSSIER/README.md"
  echo "Preuve rédigée : $DOSSIER/README.md (Statut : $statut)"
  [ "$statut" = CONFORME ]
}

if [ "$phase" = rediger ]; then rediger; exit $?; fi

# ------------------------------------------------------------------ phases avec relevé
etat=$(bash "$racine/scripts/etat-docker.sh" 2>"$travail/etat.txt") || true
if [ "$etat" != pret ]; then
  echo "Docker inutilisable ($etat) : $(cat "$travail/etat.txt") Relevé impossible, rien n'est écrit." >&2
  exit 3
fi
case "$phase" in
  apres-docker) precedent=${PHASES[0]} ;;
  apres-wsl) precedent=${PHASES[1]} ;;
  *) precedent= ;;
esac
if [ -n "$precedent" ] && [ ! -f "$DOSSIER/$precedent/resultat.env" ]; then
  echo "Relevé précédent absent ($DOSSIER/$precedent) : lancer d'abord la phase qui le produit." >&2
  exit 2
fi
sortie=$travail/$rep
mkdir -p "$sortie"
res=$sortie/resultat.env
noter() { echo "$1=$2" >>"$res"; }

if [ "$phase" = initial ]; then
  manque=""
  {
    echo "Relevé du $(maintenant)"
    for s in "${PREREQUIS[@]}"; do
      ligne=$(git log --format='%h %s' 2>/dev/null | grep -m 1 -E "^[0-9a-f]+ Story #$s( |:)")
      if [ -n "$ligne" ]; then echo "Story #$s : terminée ($ligne)"; else echo "Story #$s : ABSENTE de l'historique"; manque+="story #$s absente, "; fi
    done
    processus=$(pgrep -fa 'docker compose|docker-compose' 2>/dev/null || true)
    if [ -n "$processus" ]; then echo "Exécution bloquante : processus Compose en cours :"; echo "$processus"; manque+="processus Compose en cours, "
    else echo "Aucun processus Compose en cours."; fi
    for p in "${PROJETS_BLOQUANTS[@]}"; do
      if [ -n "$(docker ps -q --filter "label=com.docker.compose.project=$p" 2>/dev/null)" ]; then
        echo "Exécution bloquante : conteneurs du projet $p en cours"; manque+="projet $p en cours, "
      fi
    done
  } >"$sortie/prerequis.txt" 2>&1
  if [ -n "$manque" ]; then
    cat "$sortie/prerequis.txt" >&2
    echo "ÉCHEC : prérequis non remplis (${manque%, }) : la mise en service n'est pas lancée, rien n'est écrit." >&2
    exit 4
  fi
  noter PREREQUIS OK
fi

debut=$(date +%s)
noter DEBUT "$debut"
noter DATE "$(maintenant)"
noter COMMIT "$(git rev-parse HEAD 2>/dev/null)"
chemin_preuve=${DOSSIER#"$racine"/}
if etat_git=$(git status --porcelain -- . ":(exclude)$chemin_preuve" 2>/dev/null) && [ -z "$etat_git" ]; then noter ARBRE_PROPRE oui
else noter ARBRE_PROPRE non; fi

if [ "$phase" = initial ]; then
  code=0
  bash "$DEMARRER_APP" >"$sortie/demarrage.txt" 2>&1 || code=$?
  noter CODE_DEMARRAGE "$code"
  port=$(sed -nE 's#.*Application prête : http://localhost:([0-9]+)/.*#\1#p' "$sortie/demarrage.txt" | tail -n 1)
  url="http://localhost:${port:-${APP_PORT:-${PORT_FRONT:-8080}}}/"
  {
    echo "\$ grep -E -o -w 'avx[0-9a-z_]*' /proc/cpuinfo | sort | uniq -c"
    grep -E -o -w 'avx[0-9a-z_]*' "$FICHIER_CPUINFO" 2>/dev/null | sort | uniq -c
    grep -q -w avx "$FICHIER_CPUINFO" 2>/dev/null && echo "AVX présent" || echo "AVX absent (sans effet sur MongoDB 4.4.29)"
  } >"$sortie/cpuinfo-avx.txt"
  versions=oui
  { echo "\$ docker version"; docker version; } >"$sortie/docker-version.txt" 2>&1 || versions=non
  { echo "\$ docker compose version"; docker compose version; } >"$sortie/docker-compose-version.txt" 2>&1 || versions=non
  noter VERSIONS_DOCKER "$versions"
else
  url=$(valeur "$DOSSIER/${PHASES[0]}/resultat.env" URL)
fi
noter URL "$url"

# Santé : attente (DELAI_SANTE) sans jamais démarrer ni relancer quoi que ce soit.
fin_attente=$((SECONDS + DELAI_SANTE))
while :; do
  dc ps >"$travail/ps.txt" 2>&1
  non_sains=""
  for s in mongo api web; do grep -E "(^|[-_ ])$s([-_ ]|$)" "$travail/ps.txt" | grep -q '(healthy)' || non_sains+="$s "; done
  [ -z "$non_sains" ] || [ "$SECONDS" -ge "$fin_attente" ] && break
  sleep "$PAUSE_SANTE"
done
{ echo "Relevé du $(maintenant)"; echo "\$ docker compose -p $projet ps"; cat "$travail/ps.txt"; } >"$sortie/ps.txt"
if [ -z "$non_sains" ]; then noter SAINS oui; else noter SAINS non; noter NON_SAINS "${non_sains% }"; fi

code_api=$(curl -s -i --max-time 15 -o "$travail/curl-api.txt" -w '%{http_code}' "${url}api/sante" 2>/dev/null) || true
code_accueil=$(curl -s -i --max-time 15 -o "$travail/curl-accueil.txt" -w '%{http_code}' "$url" 2>/dev/null) || true
noter CODE_API "${code_api:-000}"
noter CODE_ACCUEIL "${code_accueil:-000}"
{
  echo "$(maintenant) GET ${url}api/sante → ${code_api:-000}"
  echo "$(maintenant) GET $url → ${code_accueil:-000}"
} >"$sortie/codes-http.txt"
if [ "$phase" = initial ]; then
  { echo "\$ curl -i ${url}api/sante"; cat "$travail/curl-api.txt" 2>/dev/null; } >"$sortie/curl-api.txt"
  { echo "\$ curl -i $url"; cat "$travail/curl-accueil.txt" 2>/dev/null; } >"$sortie/curl-accueil.txt"
fi

# Dates de démarrage des conteneurs (prouvent qu'ils sont repartis d'eux-mêmes) et compteur de démarrages manuels.
{ echo "Relevé du $(maintenant)"; echo "Nom StartedAt RestartCount"; } >"$sortie/conteneurs.txt"
demarres_min=
for id in $(dc ps -q 2>/dev/null); do
  ligne=$(docker inspect --format '{{.Name}} {{.State.StartedAt}} {{.RestartCount}}' "$id" 2>/dev/null) || continue
  echo "$ligne" >>"$sortie/conteneurs.txt"
  t=$(date -d "$(echo "$ligne" | awk '{print $2}')" +%s 2>/dev/null) || continue
  if [ -z "$demarres_min" ] || [ "$t" -lt "$demarres_min" ]; then demarres_min=$t; fi
done
noter DEMARRES_MIN "${demarres_min:-0}"
noter DEMARRAGES "$(grep -c 'Application prête' "$JOURNAL_DEMARRAGE" 2>/dev/null || echo 0)"
noter BTIME "$(awk '/^btime /{print $2}' "$FICHIER_STAT" 2>/dev/null)"

if [ "$phase" = initial ]; then
  version=$(dc exec -T mongo mongo --quiet --eval 'db.version()' 2>&1 | tr -d '\r' | tail -n 1)
  { echo "Relevé du $(maintenant)"; echo "\$ docker compose -p $projet exec -T mongo mongo --quiet --eval 'db.version()'"; echo "$version"; } >"$sortie/version-mongo.txt"
  noter VERSION_MONGO "$version"
  code=0
  (cd client && node ../scripts/capture-accueil.mjs "$url" "$sortie/accueil.png") >"$sortie/capture.txt" 2>&1 || code=$?
  noter CODE_CAPTURE "$code"
  if grep -q 'Opérations affichées : Addition, Soustraction, Multiplication, Division' "$sortie/capture.txt"; then noter OPERATIONS oui; else noter OPERATIONS non; fi
  echo "Relevé du $(maintenant) ; E2E_URL=$url" >"$sortie/playwright.txt"
  for navigateur in ${NAVIGATEURS//,/ }; do
    exports=$(bash scripts/preparer-navigateur.sh "$navigateur" 2>>"$sortie/playwright.txt") && eval "$exports"
  done
  code=0
  (cd client && E2E_URL=$url E2E_NAVIGATEURS=$NAVIGATEURS npx playwright test e2e/apiReelle.e2e.js) >>"$sortie/playwright.txt" 2>&1 || code=$?
  noter CODE_E2E "$code"
  if grep -qE '[1-9][0-9]* passed' "$sortie/playwright.txt"; then noter E2E_PASSES oui; else noter E2E_PASSES non; fi
  port_mongo=$(dc port mongo 27017 2>"$travail/port-err.txt" | tr -d '\r')
  ss -ltn >"$travail/ss.txt" 2>&1
  {
    echo "Relevé du $(maintenant)"
    echo "\$ docker compose -p $projet port mongo 27017"
    echo "${port_mongo:-(aucune sortie)}"
    cat "$travail/port-err.txt"
    echo "\$ ss -ltn"
    cat "$travail/ss.txt"
  } >"$sortie/mongo-non-expose.txt"
  if [ -z "$port_mongo" ] || [ "$port_mongo" = ":0" ]; then noter PORT_MONGO vide; else noter PORT_MONGO "$(echo "$port_mongo" | head -n 1)"; fi
  if grep -qE ':27017([^0-9]|$)' "$travail/ss.txt"; then noter SS_27017 oui; else noter SS_27017 non; fi
fi
noter FIN "$(date +%s)"

# Dossier personnel masqué, puis refus si un mot de passe MongoDB apparaît (rien n'est copié).
for f in "$sortie"/*.txt; do sed -i "s#$HOME#~#g" "$f"; done
secrets=()
s=$(dc exec -T mongo cat /secrets/mongo-motdepasse 2>/dev/null | tr -d '\r\n') && [ -n "$s" ] && secrets+=("$s")
[ -n "${MONGO_INITDB_ROOT_PASSWORD:-}" ] && secrets+=("$MONGO_INITDB_ROOT_PASSWORD")
if [ -f .env ]; then
  s=$(tr -d '\r' <.env | sed -nE 's/^[[:space:]]*(export[[:space:]]+)?MONGO_INITDB_ROOT_PASSWORD[[:space:]]*=[[:space:]]*//p' | tail -n 1)
  s=${s%\"}; s=${s#\"}; s=${s%\'}; s=${s#\'}
  [ -n "$s" ] && secrets+=("$s")
fi
for s in "${secrets[@]}"; do
  if grep -rqF -- "$s" "$sortie"; then
    echo "ÉCHEC : le mot de passe MongoDB apparaît dans les sorties : relevé non écrit." >&2
    exit 1
  fi
done

mkdir -p "$DOSSIER"
# Un nouveau relevé initial recommence toute la preuve (les relevés suivants dépendent de lui).
if [ "$phase" = initial ]; then for p in "${PHASES[@]}"; do rm -rf "${DOSSIER:?}/$p"; done; fi
rm -rf "${DOSSIER:?}/$rep"
cp -r "$sortie" "$DOSSIER/$rep"
echo "Relevé écrit : $DOSSIER/$rep"
rediger || true

# Code de la phase : ses propres critères.
code_phase=0
for c in "${criteres[@]}"; do
  libelle=${c%%|*}
  case "$phase" in
    initial) case "$libelle" in Après*) continue ;; esac ;;
    apres-docker) case "$libelle" in "Après redémarrage de Docker"* | Commit*) ;; *) continue ;; esac ;;
    apres-wsl) case "$libelle" in "Après wsl"* | Commit*) ;; *) continue ;; esac ;;
  esac
  [ "${c#*|}" = OK ] || { echo "[${c#*|}] $libelle"; code_phase=1; }
done
[ "$code_phase" = 0 ] && echo "Phase $phase conforme."
exit "$code_phase"
