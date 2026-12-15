#!/usr/bin/env bash
# Démarrage de toute l'application (mongo, api, web = nginx) en UNE commande, avec contrôles préalables (story #221) :
#   ./demarrer-app.sh
# Compose de l'APPLICATION seulement : docker-compose.yml (+ docker-compose.override.yml/.yaml s'il existe, comme le
# ferait « docker compose up ») ; jamais docker-compose.test.yml. Aucune donnée n'est jamais effacée : les commandes
# d'effacement (docker volume rm, docker image rm) sont seulement AFFICHÉES.
# Contrôles, dans l'ordre (chacun écrit aussi dans le journal de démarrage JOURNAL_DEMARRAGE) :
#   1. AVX : lecture de /proc/cpuinfo → « AVX présent » ou « AVX absent » (MongoDB 4.4.29 démarre sans AVX) ;
#   2. redémarrage de Docker avec WSL : Docker Desktop, ou systemd=true dans [boot] de /etc/wsl.conf + service docker
#      activé (systemctl is-enabled docker) ; sinon AVERTISSEMENT et marche à suivre, rien n'est modifié (fait avant
#      le contrôle de Docker : l'avertissement explique aussi un Docker arrêté après un redémarrage de WSL) ;
#   3. Docker utilisable (scripts/etat-docker.sh), sinon code 3 ;
#   4. images MongoDB : toute image mongo de version 5 ou plus (ou sans version : la plus récente) référencée dans
#      docker-compose.yml, compose.override.y(a)ml, docker-compose.override.y(a)ml, .env, mongo/Dockerfile ou présente
#      dans « docker image ls » → code 4, fichier:ligne ou image nommés ;
#   5. port de l'application (APP_PORT, sinon PORT_FRONT, de l'environnement puis de .env ; défaut 8080) déjà occupé
#      → code 5 AVANT toute commande « up » : aucun conteneur créé (docker compose ps -a relu et affiché) ;
#   6. build, « up -d » en arrière-plan, attente de mongo, api et web « healthy » (scripts/attente-services.sh, commun
#      avec scripts/demarrer-dev.sh) ; service non sain dans le délai → nommé, ses journaux, code 1 ; journaux de mongo
#      contenant un des MOTIFS_INCOMPATIBLE (featureCompatibilityVersion, version de fichiers WiredTiger refusée… :
#      volume créé par la version 8 de MongoDB ; même liste que mongo/sonder-volume.sh, story #233) → explication,
#      ligne du journal citée et commande exacte « docker volume rm <volume> » affichée, jamais exécutée, code 62 ;
#   7. « Application prête : http://localhost:<port>/ (port <port>) ».
# Variables : APP_PORT, PROJET_APP (défaut : « name: » de docker-compose.yml, maths-en-jouant-app), DELAI_SANTE (300), PAUSE_SANTE (2),
#   JOURNAL_DEMARRAGE (défaut journaux/demarrage-app.log, ignoré par Git) ; pour les tests : FICHIER_CPUINFO,
#   FICHIER_VERSION_NOYAU (/proc/version), FICHIER_WSL_CONF (/etc/wsl.conf).
# Codes : 0 prêt ; 1 service non sain ou construction en échec ; 2 paramètre invalide ; 3 Docker inutilisable ;
#         4 image MongoDB de version 5 ou plus ; 5 port occupé ; 62 volume créé par une version plus récente de MongoDB.
set -uo pipefail
racine=$(cd "$(dirname "$0")" && pwd)
cd "$racine" || exit 1

readonly FICHIER_APP=docker-compose.yml
DELAI_SANTE=${DELAI_SANTE:-300}
PAUSE_SANTE=${PAUSE_SANTE:-2}
FICHIER_CPUINFO=${FICHIER_CPUINFO:-/proc/cpuinfo}
FICHIER_VERSION_NOYAU=${FICHIER_VERSION_NOYAU:-/proc/version}
FICHIER_WSL_CONF=${FICHIER_WSL_CONF:-/etc/wsl.conf}
JOURNAL_DEMARRAGE=${JOURNAL_DEMARRAGE:-$racine/journaux/demarrage-app.log}
SERVICES=(mongo api web)
# Libellés du journal de mongod 4.4.29 sur un volume d'une version plus récente (identiques à mongo/sonder-volume.sh,
# testé) : le libellé réel dépend de la version qui a écrit le volume, featureCompatibilityVersion n'est pas le seul.
MOTIFS_INCOMPATIBLE='featureCompatibilityVersion|UPGRADE PROBLEM|Version incompatibility detected|unsupported WiredTiger file version|WiredTiger version mismatch'
OVERRIDES=(compose.override.yml compose.override.yaml docker-compose.override.yml docker-compose.override.yaml)

nom_projet() { printf '%s' "$1" | tr '[:upper:]' '[:lower:]' | tr -cd 'a-z0-9_-'; }
# Nom du projet = « name: » de docker-compose.yml (maths-en-jouant-app, fixe : distinct des projets de test).
projet_compose() { sed -nE 's/^name:[[:space:]]*"?([a-z0-9_-]+)"?[[:space:]]*$/\1/p' "$1" 2>/dev/null | head -n 1; }
projet=${PROJET_APP:-$(projet_compose "$FICHIER_APP")}
projet=${projet:-$(nom_projet "$(basename "$racine")")}

# ------------------------------------------------------------------ journal
mkdir -p "$(dirname "$JOURNAL_DEMARRAGE")" 2>/dev/null || true
journal() { printf '%s %s\n' "$(date '+%Y-%m-%d %H:%M:%S')" "$*" >>"$JOURNAL_DEMARRAGE" 2>/dev/null || true; }
dire() { echo "$*"; journal "$*"; }
alerter() { echo "$*" >&2; journal "$*"; }

# ------------------------------------------------------------------ .env (lu comme Compose : l'environnement prime)
valeur_env() {
  [ -f .env ] || return 0
  local v
  v=$(tr -d '\r' <.env | sed -nE "s/^[[:space:]]*(export[[:space:]]+)?$1[[:space:]]*=[[:space:]]*//p" | tail -n 1)
  v=${v%\"}; v=${v#\"}; v=${v%\'}; v=${v#\'}
  printf '%s' "$v"
}
port=${APP_PORT:-$(valeur_env APP_PORT)}
[ -n "$port" ] || port=${PORT_FRONT:-$(valeur_env PORT_FRONT)}
port=${port:-8080}

if ! [[ "$DELAI_SANTE" =~ ^[1-9][0-9]*$ ]] || ! [[ "$PAUSE_SANTE" =~ ^[1-9][0-9]*$ ]]; then
  alerter "ÉCHEC : DELAI_SANTE et PAUSE_SANTE doivent être des nombres entiers de secondes."
  exit 2
fi
if ! [[ "$port" =~ ^[1-9][0-9]{0,4}$ ]] || [ "$port" -gt 65535 ]; then
  alerter "ÉCHEC : port de l'application invalide (« $port ») : écrire dans .env par exemple APP_PORT=8080."
  exit 2
fi
if [ -z "$projet" ] || [ ! -f "$FICHIER_APP" ]; then
  alerter "ÉCHEC : projet « $projet » ou fichier Compose « $FICHIER_APP » introuvable (lancer ./demarrer-app.sh depuis le clone)."
  exit 2
fi
# Le Compose de l'application publie web sur APP_PORT (sinon PORT_FRONT) : on lui transmet le port retenu.
export APP_PORT=$port PORT_FRONT=$port

fichiers_compose=(-f "$FICHIER_APP")
for o in docker-compose.override.yml docker-compose.override.yaml; do
  if [ -f "$o" ]; then fichiers_compose+=(-f "$o"); break; fi
done
dc() { docker compose -p "$projet" "${fichiers_compose[@]}" "$@"; }
commande_dc="docker compose -p $projet ${fichiers_compose[*]}"

sortie=$(mktemp)
pid_up=
a_la_sortie() {
  local code=$?
  if [ -n "$pid_up" ] && kill -0 "$pid_up" 2>/dev/null; then kill "$pid_up" 2>/dev/null; wait "$pid_up" 2>/dev/null; fi
  rm -f "$sortie"
  journal "Fin du démarrage (code $code)."
  exit "$code"
}
trap a_la_sortie EXIT

journal "=== ./demarrer-app.sh : projet $projet, port $port, ${fichiers_compose[*]} ==="

# ------------------------------------------------------------------ 1. AVX
echo "1/6 Processeur ($FICHIER_CPUINFO)"
if [ -r "$FICHIER_CPUINFO" ] && grep -qE '^flags[[:space:]]*:(.*[[:space:]])?avx([[:space:]]|$)' "$FICHIER_CPUINFO"; then
  dire "AVX présent"
else
  dire "AVX absent"
  dire "  MongoDB 4.4.29, seule version utilisée, démarre sans AVX ; les versions 5 et plus de MongoDB l'exigent."
fi

# ------------------------------------------------------------------ 2. redémarrage de Docker avec WSL
systemd_dans_wsl_conf() {
  [ -r "$FICHIER_WSL_CONF" ] || return 1
  awk '{ l = tolower($0); sub(/[#;].*/, "", l); gsub(/[[:space:]]/, "", l) }
       l ~ /^\[.*\]$/ { boot = (l == "[boot]"); next }
       boot && l == "systemd=true" { ok = 1 }
       END { exit !ok }' "$FICHIER_WSL_CONF"
}
echo "2/6 Redémarrage de Docker avec WSL"
if ! grep -qi microsoft "$FICHIER_VERSION_NOYAU" 2>/dev/null; then
  dire "Hors WSL : contrôle du redémarrage de Docker avec WSL sans objet."
else
  systeme=$(docker info --format '{{.OperatingSystem}}' 2>/dev/null) || systeme=
  if [[ "$systeme" == *"Docker Desktop"* ]]; then
    dire "Docker Desktop détecté : Docker redémarrera avec Windows et WSL."
  else
    service=
    if command -v systemctl >/dev/null 2>&1; then service=$(systemctl is-enabled docker 2>/dev/null) || true; fi
    if systemd_dans_wsl_conf && [ "$service" = enabled ]; then
      dire "systemd=true dans $FICHIER_WSL_CONF et service docker activé : Docker redémarrera avec WSL."
    else
      cause=()
      systemd_dans_wsl_conf || cause+=("systemd=true absent de la section [boot] de $FICHIER_WSL_CONF")
      [ "$service" = enabled ] || cause+=("service docker non activé (systemctl is-enabled docker : ${service:-indisponible})")
      causes=$(printf '%s ; ' "${cause[@]}")
      alerter "AVERTISSEMENT : Docker risque de ne pas redémarrer avec WSL (${causes% ; })."
      alerter "Rien n'a été modifié. Marche à suivre, au choix :
  - Docker Desktop : Paramètres > Resources > WSL integration, activer cette distribution ;
  - ou Docker installé dans WSL : ajouter à $FICHIER_WSL_CONF les deux lignes
      [boot]
      systemd=true
    puis, dans PowerShell : wsl --shutdown ; rouvrir WSL et lancer : sudo systemctl enable --now docker"
    fi
  fi
fi

# ------------------------------------------------------------------ 3. Docker
etat=$(bash "$racine/scripts/etat-docker.sh" 2>"$sortie") || true
if [ "$etat" != pret ]; then
  alerter "ÉCHEC : Docker inutilisable ($etat) : $(cat "$sortie")"
  exit 3
fi

# ------------------------------------------------------------------ 4. images MongoDB
# « ligne<TAB>référence » de chaque image mongo citée dans un fichier (lignes commentées ignorées, guillemets retirés) :
# forme « [registre/]mongo:<tag> » partout, et « [registre/]mongo » sans tag après « image: » ou « VARIABLE= ».
references_mongo() {
  tr -d "\"'\r" <"$1" | awk '
    /^[[:space:]]*#/ { next }
    {
      reste = $0
      while (match(reste, /(^|[^A-Za-z0-9_.-])([a-z0-9.-]+\/)*mongo:[A-Za-z0-9_.-]+/)) {
        m = substr(reste, RSTART, RLENGTH); reste = substr(reste, RSTART + RLENGTH)
        sub(/^[^a-z0-9]/, "", m)
        print NR "\t" m
      }
      if ($0 ~ /^[[:space:]]*(-[[:space:]]*)?(image:[[:space:]]*|[A-Za-z_][A-Za-z0-9_]*=)([a-z0-9.-]+\/)*mongo[[:space:]]*(#.*)?$/) {
        m = $0; sub(/^[^:=]*[:=][[:space:]]*/, "", m); sub(/[[:space:]]*(#.*)?$/, "", m)
        print NR "\t" m
      }
    }'
}
# Vrai si la référence désigne une version 5 ou plus de MongoDB : tag numérique de majeure ≥ 5, ou tag non numérique / absent
# (latest, jammy… = version la plus récente). Les ports (« mongo:27017 » d'une URI) sont ignorés.
version_interdite() {
  local ref=${1%%@*} nom tag
  nom=${ref##*/}
  if [[ "$nom" == *:* ]]; then tag=${nom#*:}; else tag=latest; fi
  [[ "$tag" =~ ^[0-9]{4,5}$ ]] && return 1
  if [[ "$tag" =~ ^([0-9]+) ]]; then [ "${BASH_REMATCH[1]}" -ge 5 ]; return; fi
  return 0
}

echo "3/6 Images MongoDB (Compose, override, .env, cache d'images)"
interdites=0
inspectes=("$FICHIER_APP")
for f in "${OVERRIDES[@]}" .env mongo/Dockerfile; do [ -f "$f" ] && inspectes+=("$f"); done
for f in "${inspectes[@]}"; do
  while IFS=$'\t' read -r ligne ref; do
    [ -n "$ref" ] || continue
    if version_interdite "$ref"; then
      alerter "ÉCHEC : image MongoDB de version 5 ou plus référencée dans $f (ligne $ligne) : $ref"
      interdites=$((interdites + 1))
    fi
  done < <(references_mongo "$f")
done
if images=$(docker image ls --format '{{.Repository}} {{.Tag}}' 2>/dev/null); then
  while read -r depot tag; do
    if [ "${depot##*/}" != mongo ] || [ "$tag" = "<none>" ]; then continue; fi
    if version_interdite "$depot:$tag"; then
      alerter "ÉCHEC : image MongoDB de version 5 ou plus présente dans le cache Docker (docker image ls) : $depot:$tag"
      alerter "  Rien n'a été supprimé. Pour la retirer : docker image rm $depot:$tag"
      interdites=$((interdites + 1))
    fi
  done <<<"$images"
else
  alerter "AVERTISSEMENT : « docker image ls » a échoué : cache d'images non vérifié."
fi
if [ "$interdites" -gt 0 ]; then
  alerter "Cette application utilise uniquement MongoDB 4.4.29 (image construite par mongo/Dockerfile) : retirer ces références ($interdites) puis relancer ./demarrer-app.sh."
  exit 4
fi
dire "Fichiers inspectés : ${inspectes[*]} ; aucune image MongoDB de version 5 ou plus."

# ------------------------------------------------------------------ 5. port
port_occupe() {
  if command -v timeout >/dev/null 2>&1; then
    # shellcheck disable=SC2016 # $0 est développé par le bash enfant (port passé en argument).
    timeout 3 bash -c 'exec 3<>"/dev/tcp/127.0.0.1/$0"' "$1" 2>/dev/null
  else
    (exec 3<>"/dev/tcp/127.0.0.1/$1") 2>/dev/null
  fi
}
echo "4/6 Port de l'application : $port"
if port_occupe "$port"; then
  libre=
  for ((p = port + 1; p <= port + 20 && p <= 65535; p++)); do
    if ! port_occupe "$p"; then libre=$p; break; fi
  done
  alerter "ÉCHEC : le port $port est déjà occupé sur ce poste : l'application ne peut pas y être publiée."
  alerter "Pour changer de port : dans le fichier .env à la racine du clone (cp .env.example .env s'il n'existe pas),
écrire APP_PORT=${libre:-<autre port libre>} puis relancer ./demarrer-app.sh."
  restes=$(dc ps -a -q 2>/dev/null) || restes=
  if [ -z "$restes" ]; then
    dire "Aucun conteneur créé ($commande_dc ps -a : vide)."
  else
    alerter "Des conteneurs du projet $projet existent déjà : l'application est peut-être déjà démarrée ($commande_dc ps -a)."
  fi
  exit 5
fi
dire "Port $port libre."

# ------------------------------------------------------------------ 6. construction, démarrage, santé
volume_donnees() {
  local v
  v=$(docker volume ls -q --filter "label=com.docker.compose.project=$projet" --filter "label=com.docker.compose.volume=donnees-mongo" 2>/dev/null) || v=
  v=${v%%$'\n'*}
  printf '%s' "${v:-${projet}_donnees-mongo}"
}
# Appelé par echec_service (scripts/attente-services.sh) avant la sortie : volume de la version 8 → code 62.
avant_echec_service() {
  journal "ÉCHEC : Le service $1 n'est pas en bonne santé ($2)."
  local journaux_mongo
  journaux_mongo=$(dc logs --no-color "mongo" 2>/dev/null) || true
  local motif
  motif=$(grep -Eo -m 1 "$MOTIFS_INCOMPATIBLE" <<<"$journaux_mongo" | head -n 1) || motif=
  if [ -n "$motif" ]; then
    local volume
    volume=$(volume_donnees)
    alerter "Journal de mongo : $(grep -E -m 1 "$MOTIFS_INCOMPATIBLE" <<<"$journaux_mongo" | cut -c 1-400)"
    alerter "ÉCHEC : MongoDB 4.4.29 refuse d'ouvrir le volume de données « $volume » (journal de mongo : $motif).
Ce volume a été créé par une version plus récente de MongoDB (la version 8 par exemple) : ses fichiers sont dans
un format que MongoDB 4.4.29 ne sait pas lire.
Rien n'a été effacé. Supprimer ce volume efface les progressions enregistrées sur ce poste (le navigateur de
l'enfant garde sa propre copie). Pour repartir d'une base vide, une seule fois :
  $commande_dc down
  docker volume rm $volume
puis relancer : ./demarrer-app.sh"
    exit 62
  fi
}
# shellcheck source=scripts/attente-services.sh
. "$racine/scripts/attente-services.sh"

echo "5/6 Construction des images ($commande_dc build)"
if ! dc build >"$sortie" 2>&1; then
  cat "$sortie" >&2
  alerter "ÉCHEC : la construction des images a échoué (sortie ci-dessus)."
  exit 1
fi

echo "6/6 $commande_dc up -d, puis santé de ${SERVICES[*]} (web = nginx ; ${DELAI_SANTE} s au plus)"
dc up -d >"$sortie" 2>&1 &
pid_up=$!
attendre_services
dc ps
dire "Services sains : ${SERVICES[*]}."
dire "Application prête : http://localhost:$port/ (port $port)"
dire "Arrêt (données gardées) : $commande_dc down"
