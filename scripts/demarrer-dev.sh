#!/usr/bin/env bash
# Démarrage de l'application en développement, en UNE commande (story #219) : ./scripts/demarrer-dev.sh
#   1. Docker utilisable (scripts/etat-docker.sh), sinon code 3 et la marche à suivre ;
#   2. construction des images (docker compose build) ;
#   3. pré-vérification du volume de données MongoDB « <projet>_donnees-mongo », s'il existe : mongod 4.4.29 lancé EN
#      LECTURE SEULE sur ce volume (conteneur jetable de l'image mongo/, volume monté « :ro », sans réseau :
#      mongo/sonder-volume.sh) ; volume créé par une version plus récente de MongoDB (code 62,
#      « featureCompatibilityVersion ») ou « Illegal instruction » (code 132) → message en français, la commande
#      exacte « docker volume rm <volume> », AUCUN effacement, arrêt avec ce code ; volume absent → rien à vérifier,
#      le premier démarrage le crée ;
#   4. docker compose up -d en arrière-plan, puis santé de mongo, api et web (docker inspect toutes les PAUSE_SANTE s,
#      DELAI_SANTE s au plus ; unhealthy/arrêté → échec immédiat, service nommé + ses journaux) ;
#   5. GET /api/sante à travers web (nginx → api → mongo) : 200 exigé ; adresse de l'application affichée.
# Les services restent démarrés (arrêt : docker compose -p <projet> -f <fichier> down, SANS -v pour garder les données).
# Variables : FICHIER_COMPOSE (défaut docker-compose.yml ; docker-compose.devpilot.yml possible), PROJET_DEV (défaut :
#   nom du dossier du dépôt normalisé comme Compose, donc le même projet qu'un « docker compose up » lancé ici),
#   DELAI_SANTE (défaut 300), PAUSE_SANTE (défaut 2), PORT_FRONT (défaut 8080, adresse affichée).
# Codes : 0 prêt ; 1 échec (construction, santé, /api/sante) ; 2 paramètre invalide ; 3 Docker inutilisable ;
#         62 volume incompatible ; 132 « Illegal instruction ».
set -uo pipefail
racine=$(cd "$(dirname "$0")/.." && pwd)
cd "$racine" || exit 1

fichier=${FICHIER_COMPOSE:-docker-compose.yml}
DELAI_SANTE=${DELAI_SANTE:-300}
PAUSE_SANTE=${PAUSE_SANTE:-2}
SERVICES=(mongo api web)

# Nom de projet par défaut de Compose : nom du dossier en minuscules, seuls [a-z0-9_-] gardés.
nom_projet() { printf '%s' "$1" | tr '[:upper:]' '[:lower:]' | tr -cd 'a-z0-9_-'; }
projet=${PROJET_DEV:-$(nom_projet "$(basename "$racine")")}
volume="${projet}_donnees-mongo"
image_mongo="${projet}-mongo"

if ! [[ "$DELAI_SANTE" =~ ^[1-9][0-9]*$ ]] || ! [[ "$PAUSE_SANTE" =~ ^[1-9][0-9]*$ ]]; then
  echo "ÉCHEC : DELAI_SANTE et PAUSE_SANTE doivent être des nombres entiers de secondes." >&2
  exit 2
fi
if [ -z "$projet" ] || [ ! -f "$fichier" ]; then
  echo "ÉCHEC : projet « $projet » ou fichier Compose « $fichier » invalide." >&2
  exit 2
fi

dc() { docker compose -p "$projet" -f "$fichier" "$@"; }
sortie=$(mktemp)
pid_up=
a_la_sortie() {
  local code=$?
  if [ -n "$pid_up" ] && kill -0 "$pid_up" 2>/dev/null; then kill "$pid_up" 2>/dev/null; wait "$pid_up" 2>/dev/null; fi
  rm -f "$sortie"
  exit "$code"
}
trap a_la_sortie EXIT

etat=$(bash "$racine/scripts/etat-docker.sh" 2>"$sortie") || true
if [ "$etat" != pret ]; then
  echo "ÉCHEC : Docker inutilisable ($etat) : $(cat "$sortie")" >&2
  exit 3
fi

echo "1/4 Construction des images (projet $projet, $fichier)"
if ! dc build >"$sortie" 2>&1; then
  cat "$sortie" >&2
  echo "ÉCHEC : la construction des images a échoué (sortie ci-dessus)." >&2
  exit 1
fi

echo "2/4 Pré-vérification du volume $volume (lecture seule)"
if docker volume inspect "$volume" >/dev/null 2>&1; then
  code_sonde=0
  docker run --rm --network none -v "$volume:/data/db:ro" --entrypoint sonder-volume.sh "$image_mongo" >"$sortie" 2>&1 || code_sonde=$?
  case "$code_sonde" in
    0)
      echo "Volume $volume : lisible par MongoDB 4.4.29." ;;
    62)
      cat "$sortie" >&2
      cat >&2 <<EOF
ÉCHEC : le volume « $volume » a été créé par une version plus récente de MongoDB (la version 8 par exemple).
MongoDB 4.4.29 refuse de l'ouvrir (featureCompatibilityVersion) : il faut le supprimer UNE FOIS.
Rien n'a été effacé. Supprimer ce volume efface les progressions enregistrées localement sur ce poste.
Pour repartir d'une base vide :
  docker compose -p $projet -f $fichier down
  docker volume rm $volume
puis relancer : ./scripts/demarrer-dev.sh
EOF
      exit 62 ;;
    132)
      cat "$sortie" >&2
      cat >&2 <<EOF
ÉCHEC : « Illegal instruction » : ce processeur ne sait pas exécuter le mongod de l'image (code 132).
Rien n'a été effacé. Vérifier l'image (mongo:4.4.29 attendue : docker compose -p $projet -f $fichier build --no-cache mongo).
Si le volume « $volume » vient d'une version plus récente de MongoDB, il faudra aussi le supprimer
(les progressions locales seront effacées) :
  docker compose -p $projet -f $fichier down
  docker volume rm $volume
EOF
      exit 132 ;;
    *)
      echo "Pré-vérification non concluante (code $code_sonde) : démarrage normal, les journaux de mongo diront la cause s'il échoue."
      tail -n 5 "$sortie" ;;
  esac
else
  echo "Volume $volume absent : premier démarrage, il sera créé."
fi

# Premier service non sain : nommé, ses journaux affichés, code 1.
echec_service() {
  echo "ÉCHEC : Le service $1 n'est pas en bonne santé ($2)." >&2
  dc logs --no-color --tail 50 "$1" >&2 || true
  exit 1
}
etat_service() {
  local id
  id=$(dc ps -a -q "$1" 2>/dev/null | head -n 1) || true
  if [ -z "$id" ]; then echo absent; return; fi
  docker inspect --format '{{.State.Health.Status}} {{.State.Status}}' "$id" 2>/dev/null || echo "inconnu inconnu"
}

echo "3/4 docker compose -p $projet -f $fichier up -d, puis santé de ${SERVICES[*]} (${DELAI_SANTE} s au plus)"
# En arrière-plan : avec depends_on « service_healthy », up ne rend la main qu'une fois les dépendances saines.
dc up -d >"$sortie" 2>&1 &
pid_up=$!
fin=$((SECONDS + DELAI_SANTE))
while :; do
  tous=1 attendu='' etat_attendu=''
  for service in "${SERVICES[@]}"; do
    etat=$(etat_service "$service")
    case "$etat" in
      "healthy running") ;;
      unhealthy\ * | *\ exited | *\ dead | *\ restarting) echec_service "$service" "santé et état : $etat" ;;
      *) tous=0; [ -n "$attendu" ] || { attendu=$service; etat_attendu=$etat; } ;;
    esac
  done
  [ "$tous" = 1 ] && break
  if [ -n "$pid_up" ] && ! kill -0 "$pid_up" 2>/dev/null; then
    code_up=0
    wait "$pid_up" || code_up=$?
    pid_up=
    if [ "$code_up" != 0 ]; then
      cat "$sortie" >&2
      echec_service "$attendu" "docker compose up a échoué (code $code_up), santé et état : $etat_attendu"
    fi
  fi
  [ "$SECONDS" -lt "$fin" ] || echec_service "$attendu" "toujours « $etat_attendu » après $DELAI_SANTE s"
  sleep "$PAUSE_SANTE"
done
if [ -n "$pid_up" ]; then wait "$pid_up" 2>/dev/null; pid_up=; fi
docker volume inspect "$volume" >/dev/null 2>&1 && echo "Volume de données : $volume"
dc ps

echo "4/4 GET /api/sante (web → api → mongo)"
# wget de busybox (image web) : 2xx seulement, corps affiché.
if ! sante=$(dc exec -T web wget -q -O - http://127.0.0.1:8080/api/sante 2>&1); then
  echo "ÉCHEC : /api/sante ne répond pas 200 : $sante" >&2
  dc logs --no-color --tail 50 api >&2 || true
  exit 1
fi
echo "/api/sante : 200 $sante"
if [ "$fichier" = docker-compose.yml ]; then
  echo "Application prête : http://localhost:${PORT_FRONT:-8080}/"
else
  echo "Services prêts (projet $projet) : http://web:8080/ sur le réseau Compose."
fi
echo "Arrêt (données gardées) : docker compose -p $projet -f $fichier down"
