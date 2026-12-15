#!/usr/bin/env bash
# Observation RÉELLE de ./demarrer-app.sh et des commandes de la section « Lancer l'application » du README.md
# (story #233), avec le vrai Docker : code 3 sinon, rien n'est écrit. Aucune sortie n'est jamais inventée.
#   ./scripts/preuve-demarrer-app.sh releve      poste WSL2 (ou runner Linux de la CI) : tout ce qui se fait sans redémarrer
#   ./scripts/preuve-demarrer-app.sh apres-wsl   poste WSL2, après « wsl --shutdown » dans PowerShell et réouverture de WSL
#   ./scripts/preuve-demarrer-app.sh rediger     réécrit seulement le README.md du dossier de preuve
# Les blocs bash de la section du README sont extraits du README et exécutés TELS QUELS (bash -c) à la racine d'un
# clone neuf (DOSSIER_CLONE, défaut ~/lmej-preuve-demarrer-app, autocrlf comme sous Windows, sans .env) :
#   releve : prérequis (Docker prêt, arbre propre, aucun conteneur ni volume de données du projet de l'application,
#            ports 8080 et 8081 libres, clone absent ; sinon code 4, rien n'est lancé ni effacé) → environnement
#            (sortie brute de « docker info --format {{.OperatingSystem}} », /proc/version, AVX) → port 8080 occupé par
#            un écouteur local : ./demarrer-app.sh = code 5, aucun conteneur → bloc 1 (./demarrer-app.sh, port 8080)
#            + port publié vu depuis WSL (curl localhost) → bloc 2 (APP_PORT=8081) → arrêt du README (données gardées)
#            → volume de données réécrit par la version 8 de MongoDB (le volume vient d'être créé par la preuve) →
#            ./demarrer-app.sh = code 62, libellé EXACT du journal de mongo relevé, volume gardé → bloc 3 (remise à zéro)
#            → bloc 4 (systemd dans /etc/wsl.conf, si Docker est installé dans WSL et sans section [boot]) → hors WSL
#            (runner de la CI) : bloc 5 aussitôt ;
#   apres-wsl : noyau WSL redémarré (btime > fin du relevé), Docker et les trois services revenus SEULS (aucune commande
#            lancée avant le constat), port publié 200, puis bloc 5 (Docker dans WSL) ou bloc 1 (Docker Desktop) : message
#            « … Docker redémarrera avec WSL » / « Docker Desktop détecté » attendu.
# Dossier de preuve : DOSSIER_PREUVE (défaut docs/preuves/demarrer-app) : README.md (« Statut : EN ATTENTE|EN COURS|
# CONFORME|NON CONFORME »), criteres.txt, 1-releve/ et 2-apres-wsl/ (sorties brutes, $HOME remplacé par ~).
# Variables : DOSSIER_CLONE, DOSSIER_PREUVE, DELAI_SANTE (300), DELAI_ECRITURE (120) ; pour les tests : FICHIER_VERSION_NOYAU,
#   FICHIER_STAT (/proc/stat), FICHIER_CPUINFO, FICHIER_WSL_CONF (seule adaptation des blocs : chemin de /etc/wsl.conf).
# CI : GITHUB_ACTIONS=true → annotations « ::notice|error title=demarrer-app:: » (statut, critères non conformes, refus).
# Codes : 0 conforme (ou en cours, sans écart) ; 1 critère non conforme ; 2 usage ou README sans les 5 blocs ;
#         3 Docker inutilisable ; 4 prérequis non remplis.
set -uo pipefail
racine=$(cd "$(dirname "$0")/.." && pwd)
cd "$racine" || exit 1

phase=${1:-}
DOSSIER_PREUVE=${DOSSIER_PREUVE:-$racine/docs/preuves/demarrer-app}
DOSSIER_CLONE=${DOSSIER_CLONE:-$HOME/lmej-preuve-demarrer-app}
DELAI_SANTE=${DELAI_SANTE:-300}
DELAI_ECRITURE=${DELAI_ECRITURE:-120}
FICHIER_VERSION_NOYAU=${FICHIER_VERSION_NOYAU:-/proc/version}
FICHIER_STAT=${FICHIER_STAT:-/proc/stat}
FICHIER_CPUINFO=${FICHIER_CPUINFO:-/proc/cpuinfo}
FICHIER_WSL_CONF=${FICHIER_WSL_CONF:-/etc/wsl.conf}
PROJET=$(sed -nE 's/^name:[[:space:]]*"?([a-z0-9_-]+)"?[[:space:]]*$/\1/p' docker-compose.yml 2>/dev/null | head -n 1)
VOLUME="${PROJET}_donnees-mongo"
ECRITURE="${PROJET}-preuve-version8"
# Image de la version 8 de MongoDB figée par digest : lue dans le seul fichier qui a le droit de la citer.
IMAGE_MONGO_RECENTE=$(sed -n 's/^IMAGE_MONGO_RECENTE=//p' scripts/preuve-sonde-volume.sh 2>/dev/null | head -n 1)
MOTIFS_INCOMPATIBLE=$(sed -n "s/^MOTIFS_INCOMPATIBLE='\(.*\)'$/\1/p" demarrer-app.sh 2>/dev/null | head -n 1)
CRITERES="$DOSSIER_PREUVE/criteres.txt"
RESULTAT="$DOSSIER_PREUVE/1-releve/resultat.env"

case "$phase" in
  releve | apres-wsl | rediger) ;;
  *)
    echo "Usage : $0 releve|apres-wsl|rediger" >&2
    exit 2 ;;
esac
if ! [[ "$DELAI_SANTE" =~ ^[1-9][0-9]*$ ]] || ! [[ "$DELAI_ECRITURE" =~ ^[1-9][0-9]*$ ]]; then
  echo "ÉCHEC : DELAI_SANTE et DELAI_ECRITURE doivent être des nombres entiers de secondes." >&2
  exit 2
fi

# ------------------------------------------------------------------ README : blocs de « Lancer l'application »
blocs=()
lire_blocs() {
  local fichier bloc=
  fichier=$(mktemp)
  awk '/^## Lancer l.application/ { dans = 1; next } dans && /^## / { exit } dans' README.md >"$fichier"
  local en=0 ligne
  while IFS= read -r ligne || [ -n "$ligne" ]; do
    if [ "$en" = 0 ] && [ "$ligne" = '```bash' ]; then en=1; bloc=; continue; fi
    if [ "$en" = 1 ] && [ "$ligne" = '```' ]; then en=0; blocs+=("${bloc%$'\n'}"); continue; fi
    [ "$en" = 1 ] && bloc+="$ligne"$'\n'
  done <"$fichier"
  # shellcheck disable=SC2016 # accents graves littéraux du README.
  ARRET=$(sed -n 's/^Arrêt, données gardées : `\(.*\)`\.$/\1/p' "$fichier" | head -n 1)
  rm -f "$fichier"
}
lire_blocs
if [ "${#blocs[@]}" -ne 5 ] || [ -z "$ARRET" ] || [ -z "$PROJET" ]; then
  echo "ÉCHEC : la section « Lancer l'application » du README.md doit avoir 5 blocs bash et la ligne « Arrêt, données gardées » (trouvé : ${#blocs[@]} blocs)." >&2
  exit 2
fi
PORT_BLOC2=$(sed -n 's/.*APP_PORT=\([0-9][0-9]*\).*/\1/p' <<<"${blocs[1]}" | head -n 1)
PORT_DEFAUT=8080
# Seule adaptation permise (tests) : le chemin de /etc/wsl.conf.
adapter() { printf '%s' "${1//\/etc\/wsl.conf/$FICHIER_WSL_CONF}"; }

# ------------------------------------------------------------------ outils
masquer() { sed "s#$HOME#~#g"; }
# En CI (GITHUB_ACTIONS=true) : annotation lisible sans jeton (story #235), comme preuve-sonde-volume.sh. Le statut,
# chaque critère non conforme et les refus (Docker, prérequis) sont publiés ; « % » et fins de ligne encodés.
annoter() { # niveau (notice|error), texte
  [ "${GITHUB_ACTIONS:-}" = true ] || return 0
  local t=${2//%/%25}
  t=${t//$'\r'/%0D}
  echo "::$1 title=demarrer-app::${t//$'\n'/%0A}"
}
critere() { # phase|critère|résultat (« | » du texte remplacé : séparateur et tableau Markdown)
  printf '%s|%s|%s\n' "$1" "${2//|//}" "${3//|//}" >>"$CRITERES"
  echo "[$3] $2"
  [ "$3" = OK ] || [[ "$3" == SANS\ OBJET* ]] || annoter error "$1 — $2 : $3"
}
valeur() { sed -n "s/^$1=//p" "$2" 2>/dev/null | tail -n 1; }
port_occupe() {
  # shellcheck disable=SC2016 # $0 est développé par le bash enfant (port passé en argument).
  timeout 3 bash -c 'exec 3<>"/dev/tcp/127.0.0.1/$0"' "$1" 2>/dev/null
}
http() { curl -s -o /dev/null -w '%{http_code}' --max-time 10 "$1" 2>/dev/null || true; }
dc() { docker compose -p "$PROJET" -f docker-compose.yml "$@"; }
# Exécute un bloc du README à la lettre dans le clone ; sortie (stdout+stderr) dans $1, code renvoyé.
executer() {
  local sortie=$1 bloc=$2 code=0
  { echo "\$ $bloc"; echo; } >"$sortie.brut"
  (cd "$DOSSIER_CLONE" && env -u APP_PORT -u PORT_FRONT bash -c "$bloc") >>"$sortie.brut" 2>&1 || code=$?
  echo "(code de sortie : $code)" >>"$sortie.brut"
  masquer <"$sortie.brut" >"$sortie"
  rm -f "$sortie.brut"
  return "$code"
}
sortie_ok() { # fichier, code obtenu, code attendu, texte attendu (fixe)
  [ "$2" = "$3" ] && grep -qF -- "$4" "$1"
}
etat_docker() { bash "$racine/scripts/etat-docker.sh" 2>/dev/null; }
noyau_wsl() { grep -qi microsoft "$FICHIER_VERSION_NOYAU" 2>/dev/null; }
mode_docker() {
  local systeme=$1
  if [[ "$systeme" == *"Docker Desktop"* ]]; then echo docker-desktop
  elif noyau_wsl; then echo docker-wsl
  else echo linux; fi
}
section_boot() { grep -qiE '^[[:space:]]*\[boot\][[:space:]]*$' "$FICHIER_WSL_CONF" 2>/dev/null; }
systemd_vrai() {
  awk '{ l = tolower($0); sub(/[#;].*/, "", l); gsub(/[[:space:]]/, "", l) }
       l ~ /^\[.*\]$/ { boot = (l == "[boot]"); next }
       boot && l == "systemd=true" { ok = 1 }
       END { exit !ok }' "$FICHIER_WSL_CONF" 2>/dev/null
}
btime() { sed -n 's/^btime \([0-9][0-9]*\)$/\1/p' "$FICHIER_STAT" 2>/dev/null | head -n 1; }
pid_ecouteur=
ecriture_lancee=
a_la_sortie() {
  local code=$?
  if [ -n "$pid_ecouteur" ]; then kill "$pid_ecouteur" 2>/dev/null; wait "$pid_ecouteur" 2>/dev/null; fi
  [ -z "$ecriture_lancee" ] || docker rm -f "$ECRITURE" >/dev/null 2>&1 || true
  exit "$code"
}

# ------------------------------------------------------------------ README.md du dossier de preuve
rediger() {
  local statut commit mode systeme libelle c ecarts=0 apres=0
  mkdir -p "$DOSSIER_PREUVE"
  commit=$(valeur COMMIT "$RESULTAT")
  mode=$(valeur MODE "$RESULTAT")
  systeme=$(valeur SYSTEME_DOCKER "$RESULTAT")
  libelle=$(valeur LIBELLE_MONGO "$RESULTAT")
  if [ ! -s "$CRITERES" ]; then statut="EN ATTENTE"
  else
    while IFS='|' read -r p _ r; do
      [ "$r" = OK ] || [[ "$r" == SANS\ OBJET* ]] || ecarts=$((ecarts + 1))
      [ "$p" = apres-wsl ] && apres=1
    done <"$CRITERES"
    if [ "$ecarts" -gt 0 ]; then statut="NON CONFORME"
    elif [ "$mode" != linux ] && [ "$apres" = 0 ]; then statut="EN COURS"
    else statut=CONFORME; fi
  fi
  {
    echo "# Preuve : démarrage avec contrôles préalables et commandes du README"
    echo
    echo "Statut : $statut"
    echo
    echo "Commit testé : ${commit:-aucun (aucun relevé)}"
    echo
    if [ "$statut" = "EN ATTENTE" ]; then
      echo "Cette preuve n'a pas encore été produite : elle exige le vrai Docker du poste WSL2 et un redémarrage de WSL,"
      echo "impossibles dans l'environnement de développement automatisé. Aucune sortie n'est inventée ici : tout le contenu"
      echo "de ce dossier vient du script. Le job CI « demarrer-app » rejoue le relevé avec le vrai Docker d'un runner Linux"
      echo "(artefact « preuve-demarrer-app ») ; seuls Docker Desktop et « wsl --shutdown » restent propres au poste."
    else
      echo "Mode Docker : ${mode:-inconnu} ; sortie brute de « docker info --format {{.OperatingSystem}} » : « ${systeme:-non relevée} »"
      echo
      echo "Libellé exact du journal de mongo sur un volume de la version 8 : « ${libelle:-non relevé} »"
    fi
    echo
    echo "## Produire la preuve"
    echo
    echo "Sur le poste WSL2, à la racine du clone (sans modification locale), aucune donnée de l'application sur ce poste"
    echo "(volume $VOLUME absent : la preuve n'efface jamais des données qu'elle n'a pas créées), ports $PORT_DEFAUT et ${PORT_BLOC2:-8081} libres :"
    echo
    echo '```bash'
    echo "./scripts/preuve-demarrer-app.sh releve"
    echo '```'
    echo
    echo "Puis, dans PowerShell : \`wsl --shutdown\`, rouvrir le terminal WSL **sans rien relancer** et :"
    echo
    echo '```bash'
    echo "./scripts/preuve-demarrer-app.sh apres-wsl"
    echo '```'
    echo
    echo "Versionner ensuite le dossier \`docs/preuves/demarrer-app/\`."
    if [ -s "$CRITERES" ]; then
      echo
      echo "## Critères"
      echo
      echo "| Phase | Critère | Résultat |"
      echo "| --- | --- | --- |"
      while IFS='|' read -r p n r; do echo "| $p | $n | $r |"; done <"$CRITERES"
      echo
      echo "## Sorties brutes"
      echo
      for c in "$DOSSIER_PREUVE"/1-releve/*.txt "$DOSSIER_PREUVE"/2-apres-wsl/*.txt; do
        [ -f "$c" ] && echo "- \`${c#"$DOSSIER_PREUVE"/}\`"
      done
    fi
  } >"$DOSSIER_PREUVE/README.md"
  echo "Statut : $statut — $DOSSIER_PREUVE/README.md"
  annoter notice "Statut : $statut (commit ${commit:-aucun}, Docker : ${systeme:-non relevé})"
  [ "$statut" != "NON CONFORME" ]
}

if [ "$phase" = rediger ]; then rediger; exit; fi

etat=$(etat_docker) || true
if [ "$phase" = releve ] && [ "$etat" != pret ]; then
  echo "Docker inutilisable (${etat:-inconnu}) : relevé impossible ici, rien n'est écrit." >&2
  annoter error "Docker inutilisable (${etat:-inconnu}) : relevé impossible, rien n'est écrit."
  exit 3
fi
trap a_la_sortie EXIT

# ================================================================== releve
if [ "$phase" = releve ]; then
  prerequis=()
  exclu=()
  [ "${DOSSIER_PREUVE#"$racine"/}" != "$DOSSIER_PREUVE" ] && exclu=(":(exclude)${DOSSIER_PREUVE#"$racine"/}")
  [ -z "$(git status --porcelain -- . "${exclu[@]}" 2>/dev/null)" ] || prerequis+=("modifications locales dans le dépôt (git status)")
  [ -e "$DOSSIER_CLONE" ] && prerequis+=("dossier $DOSSIER_CLONE déjà présent (le retirer ou fixer DOSSIER_CLONE)")
  [ -n "$(docker ps -a -q --filter "label=com.docker.compose.project=$PROJET" 2>/dev/null)" ] && prerequis+=("conteneurs du projet $PROJET présents (application déjà démarrée : $ARRET)")
  docker volume inspect "$VOLUME" >/dev/null 2>&1 && prerequis+=("volume $VOLUME présent (données de l'application : la preuve ne les efface jamais ; les sauvegarder puis supprimer ce volume, ou lancer sur un autre poste)")
  for p in "$PORT_DEFAUT" "$PORT_BLOC2"; do port_occupe "$p" && prerequis+=("port $p déjà occupé"); done
  [ -n "$IMAGE_MONGO_RECENTE" ] || prerequis+=("image de la version 8 de MongoDB introuvable dans scripts/preuve-sonde-volume.sh")
  if [ "${#prerequis[@]}" -gt 0 ]; then
    for p in "${prerequis[@]}"; do echo "PRÉREQUIS : $p" >&2; annoter error "PRÉREQUIS : $p"; done
    echo "Rien n'a été lancé ni effacé." >&2
    exit 4
  fi

  dest="$DOSSIER_PREUVE/1-releve"
  rm -rf "$dest" "$DOSSIER_PREUVE/2-apres-wsl"
  mkdir -p "$dest"
  : >"$CRITERES"
  commit=$(git rev-parse HEAD)
  systeme=$(docker info --format '{{.OperatingSystem}}' 2>&1) || true
  mode=$(mode_docker "$systeme")
  {
    echo "COMMIT=$commit"
    echo "MODE=$mode"
    echo "SYSTEME_DOCKER=$systeme"
    echo "DEBUT=$(date +%s)"
  } >"$RESULTAT"

  echo "1/8 Environnement (mode $mode)"
  {
    echo "Date : $(date -u +%Y-%m-%dT%H:%M:%SZ)"
    echo "Système : $(uname -srm)"
    echo "Noyau ($FICHIER_VERSION_NOYAU) : $(cat "$FICHIER_VERSION_NOYAU" 2>/dev/null)"
    echo "Processeurs avec AVX : $(grep -cw avx "$FICHIER_CPUINFO" 2>/dev/null)"
    echo "\$ docker info --format '{{.OperatingSystem}}'"
    echo "$systeme"
    echo "\$ docker version"
    docker version 2>&1
    echo "\$ docker compose version"
    docker compose version 2>&1
  } | masquer >"$dest/environnement.txt"
  critere releve "Sortie réelle de docker info --format {{.OperatingSystem}} relevée : « $systeme »" "$([ -n "$systeme" ] && echo OK || echo 'NON CONFORME (vide)')"

  echo "2/8 Clone neuf ($DOSSIER_CLONE, core.autocrlf=true, sans .env)"
  if ! git clone -q --config core.autocrlf=true "$racine" "$DOSSIER_CLONE" >"$dest/clone.txt" 2>&1; then
    critere releve "Clone neuf du dépôt" "NON CONFORME (git clone a échoué)"
    rediger
    exit 1
  fi

  echo "3/8 Port $PORT_DEFAUT occupé : ./demarrer-app.sh doit s'arrêter (code 5) sans créer de conteneur"
  if command -v node >/dev/null 2>&1; then
    node -e "require('net').createServer((c) => c.destroy()).listen($PORT_DEFAUT, '127.0.0.1')" &
  else
    python3 -c "import socket,time;s=socket.socket();s.bind(('127.0.0.1',$PORT_DEFAUT));s.listen();time.sleep(600)" &
  fi
  pid_ecouteur=$!
  for _ in 1 2 3 4 5 6 7 8 9 10; do port_occupe "$PORT_DEFAUT" && break; sleep 1; done
  code=0
  executer "$dest/port-occupe.txt" "${blocs[0]}" || code=$?
  kill "$pid_ecouteur" 2>/dev/null; wait "$pid_ecouteur" 2>/dev/null; pid_ecouteur=
  conteneurs=$(docker ps -a -q --filter "label=com.docker.compose.project=$PROJET" 2>/dev/null)
  if sortie_ok "$dest/port-occupe.txt" "$code" 5 "ÉCHEC : le port $PORT_DEFAUT est déjà occupé" && grep -qF "Aucun conteneur créé" "$dest/port-occupe.txt" && [ -z "$conteneurs" ]; then
    critere releve "Port $PORT_DEFAUT occupé : code 5, « Aucun conteneur créé », docker ps vide" OK
  else critere releve "Port $PORT_DEFAUT occupé : code 5, « Aucun conteneur créé », docker ps vide" "NON CONFORME (code $code)"; fi

  echo "4/8 README, bloc 1 : ${blocs[0]}"
  code=0
  executer "$dest/bloc1.txt" "${blocs[0]}" || code=$?
  ligne_wsl=$(grep -m 1 -E "Docker Desktop détecté|Docker redémarrera avec WSL|AVERTISSEMENT : Docker risque|Hors WSL" "$dest/bloc1.txt")
  echo "LIGNE_WSL=$ligne_wsl" >>"$RESULTAT"
  if sortie_ok "$dest/bloc1.txt" "$code" 0 "Application prête : http://localhost:$PORT_DEFAUT/ (port $PORT_DEFAUT)"; then
    critere releve "Bloc 1 : code 0, « Application prête : http://localhost:$PORT_DEFAUT/ »" OK
  else critere releve "Bloc 1 : code 0, « Application prête : http://localhost:$PORT_DEFAUT/ »" "NON CONFORME (code $code)"; fi
  critere releve "Contrôle du redémarrage avec WSL (ligne réelle) : « ${ligne_wsl:-aucune} »" "$([ -n "$ligne_wsl" ] && echo OK || echo 'NON CONFORME (aucune ligne)')"
  accueil=$(http "http://localhost:$PORT_DEFAUT/")
  sante=$(http "http://localhost:$PORT_DEFAUT/api/sante")
  publie=$(cd "$DOSSIER_CLONE" && dc port web 8080 2>&1)
  printf '$ docker compose -p %s -f docker-compose.yml port web 8080\n%s\nGET http://localhost:%s/ : %s\nGET http://localhost:%s/api/sante : %s\n' \
    "$PROJET" "$publie" "$PORT_DEFAUT" "$accueil" "$PORT_DEFAUT" "$sante" >"$dest/port-publie.txt"
  if [ "$accueil" = 200 ] && [ "$sante" = 200 ]; then
    critere releve "Port publié vu depuis WSL (« $publie ») : accueil et /api/sante 200" OK
  else critere releve "Port publié vu depuis WSL (« $publie ») : accueil et /api/sante 200" "NON CONFORME (accueil $accueil, santé $sante)"; fi

  echo "5/8 README, bloc 2 (APP_PORT=$PORT_BLOC2), puis arrêt du README"
  code=0
  executer "$dest/bloc2.txt" "${blocs[1]}" || code=$?
  accueil=$(http "http://localhost:$PORT_BLOC2/")
  if sortie_ok "$dest/bloc2.txt" "$code" 0 "Application prête : http://localhost:$PORT_BLOC2/ (port $PORT_BLOC2)" && [ "$accueil" = 200 ]; then
    critere releve "Bloc 2 : code 0, « Application prête : http://localhost:$PORT_BLOC2/ », accueil 200" OK
  else critere releve "Bloc 2 : code 0, « Application prête : http://localhost:$PORT_BLOC2/ », accueil 200" "NON CONFORME (code $code, accueil $accueil)"; fi
  code=0
  executer "$dest/arret.txt" "$ARRET" || code=$?
  if [ "$code" = 0 ] && [ -z "$(docker ps -a -q --filter "label=com.docker.compose.project=$PROJET" 2>/dev/null)" ] && docker volume inspect "$VOLUME" >/dev/null 2>&1; then
    critere releve "Arrêt du README : conteneurs retirés, volume $VOLUME gardé" OK
  else critere releve "Arrêt du README : conteneurs retirés, volume $VOLUME gardé" "NON CONFORME (code $code)"; fi

  echo "6/8 Volume $VOLUME (créé par cette preuve) réécrit par la version 8 de MongoDB, puis ./demarrer-app.sh (code 62)"
  {
    docker volume rm "$VOLUME" &&
      docker volume create --label "com.docker.compose.project=$PROJET" --label com.docker.compose.volume=donnees-mongo "$VOLUME" &&
      docker run -d --name "$ECRITURE" --network none -v "$VOLUME:/data/db" "$IMAGE_MONGO_RECENTE"
  } >"$dest/volume-version8.txt" 2>&1
  ecriture_lancee=1
  fin=$((SECONDS + DELAI_ECRITURE))
  until docker logs "$ECRITURE" 2>&1 | grep -q 'Waiting for connections'; do
    if [ "$SECONDS" -ge "$fin" ] || [ "$(docker inspect --format '{{.State.Running}}' "$ECRITURE" 2>/dev/null)" != true ]; then break; fi
    sleep 2
  done
  if docker logs "$ECRITURE" 2>&1 | grep -q 'Waiting for connections' && docker stop -t 60 "$ECRITURE" >>"$dest/volume-version8.txt" 2>&1; then
    critere releve "Volume $VOLUME écrit par la version 8 de MongoDB (image figée de preuve-sonde-volume.sh)" OK
  else
    docker logs --tail 20 "$ECRITURE" >>"$dest/volume-version8.txt" 2>&1
    critere releve "Volume $VOLUME écrit par la version 8 de MongoDB (image figée de preuve-sonde-volume.sh)" "NON CONFORME (la version 8 n'a pas démarré)"
  fi
  docker rm -f "$ECRITURE" >/dev/null 2>&1 || true
  code=0
  executer "$dest/bloc1-version8.txt" "${blocs[0]}" || code=$?
  (cd "$DOSSIER_CLONE" && dc logs --no-color mongo) 2>&1 | masquer >"$dest/journal-mongo-version8.txt"
  libelle=$(grep -E -m 1 "$MOTIFS_INCOMPATIBLE" "$dest/journal-mongo-version8.txt" | sed 's/^[^|]*| //' | tr -d '|' | cut -c 1-300)
  echo "LIBELLE_MONGO=$libelle" >>"$RESULTAT"
  if [ -n "$libelle" ]; then critere releve "Libellé réel du journal de mongo reconnu par demarrer-app.sh : « $libelle »" OK
  else critere releve "Libellé réel du journal de mongo reconnu par demarrer-app.sh" "NON CONFORME (aucun motif de MOTIFS_INCOMPATIBLE dans journal-mongo-version8.txt)"; fi
  if sortie_ok "$dest/bloc1-version8.txt" "$code" 62 "docker volume rm $VOLUME" && docker volume inspect "$VOLUME" >/dev/null 2>&1; then
    critere releve "Volume de la version 8 : code 62, « docker volume rm $VOLUME » affiché, volume gardé" OK
  else critere releve "Volume de la version 8 : code 62, « docker volume rm $VOLUME » affiché, volume gardé" "NON CONFORME (code $code)"; fi

  echo "7/8 README, bloc 3 (remise à zéro du volume)"
  code=0
  executer "$dest/bloc3.txt" "${blocs[2]}" || code=$?
  accueil=$(http "http://localhost:$PORT_BLOC2/")
  if sortie_ok "$dest/bloc3.txt" "$code" 0 "Application prête : http://localhost:$PORT_BLOC2/ (port $PORT_BLOC2)" && [ "$accueil" = 200 ]; then
    critere releve "Bloc 3 : code 0 après remise à zéro, accueil 200 sur le port $PORT_BLOC2" OK
  else critere releve "Bloc 3 : code 0 après remise à zéro, accueil 200 sur le port $PORT_BLOC2" "NON CONFORME (code $code, accueil $accueil)"; fi

  echo "8/8 README, blocs 4 et 5 (redémarrage automatique)"
  if [ "$mode" = docker-desktop ]; then
    critere releve "Bloc 4 (systemd dans /etc/wsl.conf)" "SANS OBJET (Docker Desktop)"
  elif section_boot; then
    if systemd_vrai; then critere releve "Bloc 4 (systemd dans /etc/wsl.conf)" "SANS OBJET (section [boot] avec systemd=true déjà présente)"
    else critere releve "Bloc 4 (systemd dans /etc/wsl.conf)" "NON CONFORME (section [boot] sans systemd=true : ajouter la ligne à la main comme le dit le README, puis relancer)"; fi
  else
    code=0
    executer "$dest/bloc4.txt" "$(adapter "${blocs[3]}")" || code=$?
    if [ "$code" = 0 ] && systemd_vrai; then critere releve "Bloc 4 : systemd=true ajouté sous [boot]" OK
    else critere releve "Bloc 4 : systemd=true ajouté sous [boot]" "NON CONFORME (code $code)"; fi
  fi
  if [ "$mode" = linux ]; then
    code=0
    executer "$dest/bloc5.txt" "${blocs[4]}" || code=$?
    if sortie_ok "$dest/bloc5.txt" "$code" 0 "Application prête : http://localhost:$PORT_BLOC2/ (port $PORT_BLOC2)"; then
      critere releve "Bloc 5 (sudo systemctl enable --now docker ; ./demarrer-app.sh) : code 0" OK
    else critere releve "Bloc 5 (sudo systemctl enable --now docker ; ./demarrer-app.sh) : code 0" "NON CONFORME (code $code)"; fi
    critere releve "wsl --shutdown et retour automatique" "SANS OBJET (hors WSL : à constater sur le poste)"
  fi
  {
    echo "PORT_FINAL=$PORT_BLOC2"
    echo "FIN=$(date +%s)"
  } >>"$RESULTAT"
  rediger
  code=$?
  [ "$mode" = linux ] || echo "Suite : dans PowerShell « wsl --shutdown », rouvrir WSL sans rien relancer, puis : $0 apres-wsl"
  exit "$code"
fi

# ================================================================== apres-wsl
if [ ! -f "$RESULTAT" ] || [ -z "$(valeur FIN "$RESULTAT")" ]; then
  echo "ÉCHEC : aucun relevé terminé ($RESULTAT) : lancer d'abord « $0 releve »." >&2
  exit 2
fi
mode=$(valeur MODE "$RESULTAT")
if [ "$mode" = linux ]; then
  echo "ÉCHEC : relevé fait hors WSL : la phase apres-wsl est sans objet." >&2
  exit 2
fi
fin_releve=$(valeur FIN "$RESULTAT")
port=$(valeur PORT_FINAL "$RESULTAT")
dest="$DOSSIER_PREUVE/2-apres-wsl"
rm -rf "$dest"
mkdir -p "$dest"
sed -i '/^apres-wsl|/d' "$CRITERES"

echo "1/4 Noyau WSL redémarré (wsl --shutdown)"
demarrage=$(btime)
if [ -n "$demarrage" ] && [ "$demarrage" -gt "$fin_releve" ]; then critere apres-wsl "WSL redémarré après le relevé (btime $demarrage > $fin_releve)" OK
else critere apres-wsl "WSL redémarré après le relevé (btime ${demarrage:-?} > $fin_releve)" "NON CONFORME (lancer wsl --shutdown dans PowerShell)"; fi

echo "2/4 Docker et services revenus seuls (aucune commande lancée ; ${DELAI_SANTE} s au plus)"
limite=$((SECONDS + DELAI_SANTE))
until [ "$(etat_docker)" = pret ] || [ "$SECONDS" -ge "$limite" ]; do sleep 2; done
etat=$(etat_docker)
if [ "$etat" = pret ]; then critere apres-wsl "Docker redémarré seul avec WSL" OK
else critere apres-wsl "Docker redémarré seul avec WSL" "NON CONFORME (état ${etat:-inconnu})"; fi
etats=
while :; do
  etats=$(for id in $(docker ps -a -q --filter "label=com.docker.compose.project=$PROJET" 2>/dev/null); do
    docker inspect --format '{{.Name}} {{.State.Health.Status}} {{.State.Status}} {{.State.StartedAt}}' "$id" 2>/dev/null
  done)
  sains=$(grep -c ' healthy running ' <<<"$etats")
  [ "$sains" -ge 3 ] && break
  [ "$SECONDS" -lt "$limite" ] || break
  sleep 2
done
printf '%s\n' "$etats" | masquer >"$dest/conteneurs.txt"
recents=0
while read -r _ _ _ debut; do
  [ -n "${debut:-}" ] || continue
  s=$(date -d "$debut" +%s 2>/dev/null) || s=0
  [ "$s" -gt "$fin_releve" ] && recents=$((recents + 1))
done <<<"$etats"
if [ "$sains" -ge 3 ] && [ "$recents" -ge 3 ]; then critere apres-wsl "mongo, api et web repartis seuls (restart: unless-stopped), healthy" OK
else critere apres-wsl "mongo, api et web repartis seuls (restart: unless-stopped), healthy" "NON CONFORME ($sains sains, $recents redémarrés)"; fi
accueil=$(http "http://localhost:$port/")
echo "GET http://localhost:$port/ : $accueil" >"$dest/port-publie.txt"
if [ "$accueil" = 200 ]; then critere apres-wsl "Accueil 200 sur http://localhost:$port/ sans relance" OK
else critere apres-wsl "Accueil 200 sur http://localhost:$port/ sans relance" "NON CONFORME (code $accueil)"; fi

if [ "$mode" = docker-wsl ]; then
  echo "3/4 README, bloc 5 : ${blocs[4]//$'\n'/ ; }"
  attendu="systemd=true dans /etc/wsl.conf et service docker activé : Docker redémarrera avec WSL."
  [ "$FICHIER_WSL_CONF" = /etc/wsl.conf ] || attendu="systemd=true dans $FICHIER_WSL_CONF et service docker activé : Docker redémarrera avec WSL."
  code=0
  executer "$dest/bloc5.txt" "${blocs[4]}" || code=$?
  nom="Bloc 5"
else
  echo "3/4 README, bloc 1 (Docker Desktop) : ${blocs[0]}"
  attendu="Docker Desktop détecté"
  code=0
  executer "$dest/bloc1.txt" "${blocs[0]}" || code=$?
  nom="Bloc 1 (Docker Desktop)"
fi
if sortie_ok "$dest/$([ "$mode" = docker-wsl ] && echo bloc5 || echo bloc1).txt" "$code" 0 "$attendu"; then
  critere apres-wsl "$nom : code 0 et « $attendu »" OK
else critere apres-wsl "$nom : code 0 et « $attendu »" "NON CONFORME (code $code)"; fi

echo "4/4 Rédaction"
echo "FIN_APRES_WSL=$(date +%s)" >>"$RESULTAT"
rediger
