#!/usr/bin/env bash
# Construit et démarre l'environnement de test DevPilot (docker-compose.devpilot.yml), puis le vérifie
# de l'intérieur du réseau Compose (aucun port n'est publié) :
#   config valide → images construites → « up -d --build » puis santé de chaque service lue par docker inspect
#   toutes les 2 s (DELAI_SANTE s au plus, 120 par défaut ; aucune option d'attente de Compose, absente des
#   anciennes versions) → accueil et script sous le préfixe /test/les-maths-en-jouant/ → configuration nginx
#   générée (substitution API_*) et API relayée → écriture puis relecture dans MongoDB → API démarrée sans
#   base : prête d'elle-même quand la base revient → authentification MongoDB active par défaut (mot de passe
#   généré, jamais affiché) ; base existante sans compte convertie au redémarrage de mongo.
# Échec (service unhealthy, arrêté ou délai dépassé) : le premier service non sain est nommé, ses 50 dernières
# lignes de journaux affichées, puis tout est arrêté (down) ; Ctrl+C ou TERM pendant l'attente : même nettoyage.
# Usage : ./scripts/verifier-compose-devpilot.sh   (Docker + Docker Compose v2 ; job CI « compose-devpilot »)
# Variables : DELAI_SANTE (secondes, défaut 120) ; FICHIER_SURCHARGE (fichier Compose ajouté par « -f », ex. panne
# forcée par scripts/forcer-panne-mongo-devpilot.sh). Projet Compose fixe : les-maths-en-jouant.
set -euo pipefail
cd "$(dirname "$0")/.."

fichier=docker-compose.devpilot.yml
prefixe=/test/les-maths-en-jouant
projet=les-maths-en-jouant
# Services dans l'ordre de démarrage (depends_on) : le premier non sain est celui qui est nommé.
SERVICES=(mongo api web)
DELAI_SANTE=${DELAI_SANTE:-120}
PAUSE_SANTE=2
fichiers=(-f "$fichier")
if [ -n "${FICHIER_SURCHARGE:-}" ]; then fichiers+=(-f "$FICHIER_SURCHARGE"); fi
# Message d'échec sur stderr ; en CI (GITHUB_ACTIONS=true), aussi en annotation ::error:: (plus, s'il est donné, un
# extrait de journal encodé sur la même annotation) : lisible sans jeton par l'API GitHub, donc relu par
# scripts/constater-ci-main.sh, alors que les journaux complets des jobs exigent une authentification.
en_ci() { [ "${GITHUB_ACTIONS:-}" = true ]; }
# Extrait des journaux (15 lignes) pour l'annotation, en CI seulement ; jamais en échec.
extrait_ci() { if en_ci; then dc logs --no-color --tail 15 "$@" 2>&1 || true; fi; }
signaler() { # message [extrait]
  echo "ÉCHEC : $1" >&2
  if en_ci; then
    local texte=$1
    if [ -n "${2:-}" ]; then texte="$texte"$'\n'"$2"; fi
    texte=${texte//'%'/'%25'}
    texte=${texte//$'\r'/'%0D'}
    texte=${texte//$'\n'/'%0A'}
    echo "::error title=compose-devpilot::$texte"
  fi
}
if ! [[ "$DELAI_SANTE" =~ ^[0-9]+$ ]] || [ "$DELAI_SANTE" -lt 1 ]; then
  signaler "DELAI_SANTE invalide ($DELAI_SANTE) : nombre de secondes attendu (défaut 120)."
  exit 2
fi

dc() { docker compose -p "$projet" "${fichiers[@]}" "$@"; }
journaux() { dc ps >&2 || true; dc logs --tail 80 >&2 || true; }
echec() { signaler "$*" "$(extrait_ci)"; journaux; exit 1; }

pid_up=
service_attendu=
sortie=$(mktemp)

journaux_service() {
  echo "--- 50 dernières lignes des journaux du service $1 ---" >&2
  dc logs --tail 50 "$1" >&2 || true
}
# Arrête le « docker compose up » lancé en arrière-plan avec tous ses processus (greffon docker-compose compris) :
# son groupe de processus (setsid), sinon ses enfants (pkill -P) puis lui-même.
arreter_up() {
  if [ -n "$pid_up" ]; then
    if ! kill -TERM -- "-$pid_up" 2>/dev/null; then
      if command -v pkill >/dev/null 2>&1; then pkill -TERM -P "$pid_up" 2>/dev/null || true; fi
      kill -TERM "$pid_up" 2>/dev/null || true
    fi
    wait "$pid_up" 2>/dev/null || true
    # Course : groupe pas encore créé lors du premier signal (setsid en cours) → ses enfants nés entre-temps
    # y restent après la mort du chef ; le groupe est visé de nouveau.
    kill -TERM -- "-$pid_up" 2>/dev/null || true
    pid_up=
  fi
}
# Sortie (succès, échec, interruption) : up arrêté, conteneurs et volumes du projet supprimés, puis contrôle.
a_la_sortie() {
  local code=$?
  trap - EXIT INT TERM
  arreter_up
  echo "Arrêt et suppression des conteneurs (docker compose -p $projet down --remove-orphans)" >&2
  dc down -v --remove-orphans >/dev/null 2>&1 || true
  if [ -n "$(docker ps -a -q --filter "label=com.docker.compose.project=$projet" 2>/dev/null)" ]; then
    signaler "nettoyage incomplet, conteneurs restants du projet $projet"
    [ "$code" != 0 ] || code=1
  fi
  rm -f "$sortie"
  exit "$code"
}
# Ctrl+C (INT) ou TERM : journaux du service attendu, puis même nettoyage (a_la_sortie).
interrompre() {
  trap - INT TERM
  if [ -n "$service_attendu" ]; then
    signaler "interruption ($1) pendant l'attente du service $service_attendu."
    journaux_service "$service_attendu"
  else
    signaler "interruption ($1)."
  fi
  exit "$2"
}
trap a_la_sortie EXIT
trap 'interrompre INT 130' INT
trap 'interrompre TERM 143' TERM

# Premier service non sain nommé, ses journaux affichés ; le nettoyage suit (a_la_sortie).
echec_service() {
  service_attendu=
  signaler "Le service $1 n'est pas en bonne santé ($2)." "$(extrait_ci "$1")"
  journaux_service "$1"
  exit 1
}

# « <santé> <état> » du conteneur d'un service (ex. « healthy running »), ou « absent ».
etat_service() {
  local id
  id=$(dc ps -a -q "$1" 2>/dev/null | head -n 1) || true
  if [ -z "$id" ]; then echo absent; return; fi
  docker inspect --format '{{.State.Health.Status}} {{.State.Status}}' "$id" 2>/dev/null || echo "inconnu inconnu"
}

# Attend que chaque service soit « healthy » : unhealthy, arrêté (exited/dead) ou en redémarrage → échec
# immédiat ; up en échec → premier service non sain nommé ; délai DELAI_SANTE dépassé → idem.
attendre_sante() {
  local fin=$((SECONDS + DELAI_SANTE)) service etat etat_attendu tous code_up premier
  while :; do
    tous=1
    premier=
    etat_attendu=
    for service in "${SERVICES[@]}"; do
      # Service attendu toujours renseigné, même pendant son interrogation (Ctrl+C à tout instant nomme le
      # premier service non encore sain : jamais de fenêtre où il serait vide).
      [ -n "$premier" ] || service_attendu=$service
      etat=$(etat_service "$service")
      case "$etat" in
        "healthy running") ;;
        unhealthy\ * | *\ exited | *\ dead | *\ restarting)
          echec_service "$service" "santé et état : $etat" ;;
        *)
          tous=0
          if [ -z "$premier" ]; then premier=$service etat_attendu=$etat; fi ;;
      esac
    done
    service_attendu=$premier
    if [ "$tous" = 1 ]; then
      service_attendu=
      return 0
    fi
    if [ -n "$pid_up" ] && ! kill -0 "$pid_up" 2>/dev/null; then
      code_up=0
      wait "$pid_up" || code_up=$?
      pid_up=
      if [ "$code_up" != 0 ]; then
        signaler "docker compose up a échoué (code $code_up). Sortie :"
        cat "$sortie" >&2
        echec_service "$service_attendu" "santé et état : $etat_attendu"
      fi
    fi
    if [ "$SECONDS" -gt "$fin" ]; then
      echec_service "$service_attendu" "toujours « $etat_attendu » après $DELAI_SANTE s"
    fi
    sleep "$PAUSE_SANTE"
  done
}

# Configuration par défaut : compte « maths-en-jouant » et mot de passe généré par l'image mongo/
# (un éventuel .env local est ignoré : l'environnement prime).
export MONGO_INITDB_ROOT_USERNAME='' MONGO_INITDB_ROOT_PASSWORD=''
# Profil d'enfant du compte de vérification (story #258) et cookie de session : créés à l'étape 6.
PROFIL=
COOKIE=

# Attend que l'API annonce la base connectée (via nginx), jusqu'à $1 secondes.
attendre_base() {
  local fin=$((SECONDS + $1))
  until grep -q '"base":"connectee"' < <(dans_web /api/sante 2>/dev/null); do
    [ "$SECONDS" -le "$fin" ] || return 1
    sleep 3
  done
}

# Nettoyage préalable, avant toute autre commande Compose : projet fixe, donc les restes d'un lancement précédent
# (second lancement sans « down », ou script tué par kill -9 sans passer par son trap) sont supprimés ici.
echo "Nettoyage préalable : docker compose -p $projet down --remove-orphans"
dc down -v --remove-orphans >/dev/null 2>&1 || true

echo "1/8 docker compose config"
dc config --quiet || { signaler "$fichier invalide"; exit 1; }

echo "2/8 Construction des images (${SERVICES[*]})"
if ! dc build >"$sortie" 2>&1; then
  signaler "la construction des images a échoué. Sortie de la construction :" "$(tail -n 15 "$sortie")"
  cat "$sortie" >&2
  exit 1
fi

echo "3/8 docker compose -p $projet up -d --build, puis santé de chaque service (docker inspect toutes les ${PAUSE_SANTE} s, ${DELAI_SANTE} s au plus)"
# En arrière-plan, dans son propre groupe de processus (setsid) pour pouvoir l'arrêter entièrement : avec
# depends_on « service_healthy », up ne rend la main qu'une fois les dépendances saines (ou en échec).
if command -v setsid >/dev/null 2>&1; then
  setsid docker compose -p "$projet" "${fichiers[@]}" up -d --build >"$sortie" 2>&1 &
else
  dc up -d --build >"$sortie" 2>&1 &
fi
pid_up=$!
attendre_sante
arreter_up
echo "Services sains : ${SERVICES[*]}. Application disponible sur le service web : http://web:8080/ (réseau Compose), sous le préfixe $prefixe/ derrière le proxy DevPilot."

# Requête HTTP depuis le conteneur web (busybox wget) : les requêtes arrivent sans le préfixe.
dans_web() { dc exec -T web wget -q -O - "http://127.0.0.1:8080$1"; }

echo "4/8 Accueil, script, manifeste et service worker de l'application"
accueil=$(dans_web /) || echec "accueil injoignable"
grep -q 'id="root"' <<<"$accueil" || echec "accueil sans application"
script=$(grep -o "src=\"$prefixe/assets/[^\"]*\\.js\"" <<<"$accueil" | head -n 1 | sed 's/^src="//; s/"$//')
[ -n "$script" ] || echec "script absent ou hors du préfixe $prefixe"
dans_web "${script#"$prefixe"}" >/dev/null || echec "script introuvable (${script})"
grep -q 'id="root"' < <(dans_web /operation/addition) || echec "route de l'application non servie"
# Application installable (stories #244, #247) : en-têtes réellement servis par nginx (busybox wget -S, sur stderr).
entetes_web() { dc exec -T web wget -q -S -O /dev/null "http://127.0.0.1:8080$1" 2>&1; }
entetes=$(entetes_web /manifest.webmanifest) || echec "manifeste introuvable"
grep -qi 'Content-Type: application/manifest+json' <<<"$entetes" || echec "manifeste servi sans le type application/manifest+json"
entetes=$(entetes_web /sw.js) || echec "service worker introuvable"
grep -qi 'Cache-Control: no-cache' <<<"$entetes" || echec "sw.js servi sans Cache-Control: no-cache"

echo "5/8 Configuration nginx générée, API relayée par nginx et base connectée"
# Substitution réelle de l'image nginx : API_HOTE/API_PORT/API_RESOLVEUR remplacés, variables nginx ($host…) intactes.
conf=$(dc exec -T web cat /etc/nginx/conf.d/default.conf) || echec "configuration nginx absente"
# shellcheck disable=SC2016 # « $relais_api » littéral : variable nginx (adresse de l'API relue par le DNS).
grep -q 'set $relais_api http://api:3000;' <<<"$conf" || echec "substitution nginx incorrecte (proxy_pass)"
grep -q 'resolver 127.0.0.11 valid=' <<<"$conf" || echec "substitution nginx incorrecte (resolver)"
# shellcheck disable=SC2016 # « $host » littéral : variable nginx qui doit rester intacte.
grep -qF 'proxy_set_header Host $host;' <<<"$conf" || echec "variables nginx remplacées à tort (\$host)"
sante=$(dans_web /api/sante) || echec "API injoignable via nginx"
grep -q '"base":"connectee"' <<<"$sante" || echec "base indisponible ($sante)"

echo "6/8 Progression enregistrée dans MongoDB puis relue (via nginx)"
# Compte parent (story #255) : toutes les routes de profil exigent une session ; compte de vérification créé puis
# connecté (e-mail et mot de passe aléatoires, jamais affichés) ; seul le cookie de session est gardé.
# shellcheck disable=SC2016 # code JavaScript : ${…} évalué par node, pas par bash.
COOKIE=$(dc exec -T api node --input-type=module -e '
import { randomBytes, randomUUID } from "node:crypto";
const json = (corps) => ({ method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(corps) });
const compte = { email: `verification-${randomUUID()}@exemple.invalid`, motDePasse: randomBytes(16).toString("hex") };
const creation = await fetch("http://web:8080/api/compte", json(compte));
if (!creation.ok) { console.error(`POST /api/compte ${creation.status}`); process.exit(1); }
const connexion = await fetch("http://web:8080/api/session", json(compte));
if (!connexion.ok) { console.error(`POST /api/session ${connexion.status}`); process.exit(1); }
console.log(connexion.headers.get("set-cookie").split(";")[0]);
' | tr -d '\r') || echec "compte parent ou session impossible"
[[ "$COOKIE" == lmej_session=* ]] || echec "cookie de session absent ($COOKIE)"
export COOKIE
# Profil d'enfant de ce compte (story #258) : les données de jeu n'existent que pour un profil du compte connecté.
# shellcheck disable=SC2016 # code JavaScript : ${…} évalué par node, pas par bash.
PROFIL=$(dc exec -T -e COOKIE api node --input-type=module -e '
const creerProfilVerification = await fetch("http://web:8080/api/profils", {
  method: "POST",
  headers: { "Content-Type": "application/json", cookie: process.env.COOKIE },
  body: JSON.stringify({ surnom: "Vérification", avatarId: "chat" }),
});
if (creerProfilVerification.status !== 201) { console.error(`POST /api/profils ${creerProfilVerification.status}`); process.exit(1); }
console.log((await creerProfilVerification.json()).id);
' | tr -d '\r') || echec "profil d'enfant non créé"
[[ "$PROFIL" =~ ^[0-9a-f-]{36}$ ]] || echec "profil d'enfant illisible ($PROFIL)"
# shellcheck disable=SC2016 # code JavaScript : ${…} évalué par node, pas par bash.
dc exec -T -e "PROFIL=$PROFIL" -e COOKIE api node --input-type=module -e '
const url = `http://web:8080/api/profils/${process.env.PROFIL}/progression`;
const session = { cookie: process.env.COOKIE }; // session du compte parent propriétaire du profil
const sansSession = await fetch(url);
if (sansSession.status !== 401) { console.error(`sans session : ${sansSession.status}`); process.exit(1); }
const ecrit = await fetch(`${url}/addition`, {
  method: "PUT",
  headers: { "Content-Type": "application/json", ...session },
  body: JSON.stringify({ niveau: 2, serie: { niveau: 1, bonnes: 5, numero: 1 } }),
});
if (!ecrit.ok) { console.error(`PUT ${ecrit.status}`); process.exit(1); }
const lu = await (await fetch(url, { headers: session })).json();
if (lu.niveaux?.addition !== 2 || lu.series?.addition?.bonnes !== 5) { console.error(JSON.stringify(lu)); process.exit(1); }
' || echec "progression non enregistrée"

# Relecture de la progression écrite à l'étape 6.
relire() {
  # shellcheck disable=SC2016 # code JavaScript : ${…} évalué par node, pas par bash.
  dc exec -T -e "PROFIL=$PROFIL" -e COOKIE api node --input-type=module -e '
const entetes = { cookie: process.env.COOKIE }; // session gardée par MongoDB
const lu = await (await fetch(`http://web:8080/api/profils/${process.env.PROFIL}/progression`, { headers: entetes })).json();
if (lu.niveaux?.addition !== 2) { console.error(JSON.stringify(lu)); process.exit(1); }
'
}

echo "7/8 API démarrée sans base : prête d'elle-même quand la base revient (sans redémarrage manuel)"
dc stop mongo >/dev/null || echec "arrêt de mongo impossible"
dc restart api >/dev/null || echec "redémarrage de l'API impossible"
fin=$((SECONDS + 60))
until [ "$(dc logs api 2>/dev/null | grep -c 'MongoDB indisponible')" -ge 3 ]; do
  [ "$SECONDS" -le "$fin" ] || echec "l'API ne réessaie pas la connexion"
  sleep 2
done
dc start mongo >/dev/null || echec "redémarrage de mongo impossible"
attendre_base 120 || echec "API restée non prête après le retour de la base"
relire || echec "progression perdue après le retour de la base"

echo "8/8 Authentification MongoDB active par défaut ; base existante sans compte convertie au redémarrage"
dc exec -T mongo mongo --quiet --eval 'db.getSiblingDB("maths-en-jouant").progressions.countDocuments()' >/dev/null 2>&1 &&
  echec "MongoDB accepte des requêtes sans identifiants"
dc exec -T api test -s /secrets/mongo-motdepasse || echec "mot de passe généré absent du volume secrets-mongo"
# Base existante sans compte (comme une base créée avant l'authentification) : compte supprimé puis mongo
# redémarré → le compte est recréé automatiquement (mongo/demarrer-mongo.sh), l'API se reconnecte seule.
dc exec -T mongo mongo admin --quiet --eval '
const utilisateur = _getEnv("MONGO_INITDB_ROOT_USERNAME");
db.auth(utilisateur, cat("/secrets/mongo-motdepasse").trim());
db.dropUser(utilisateur);
' >/dev/null || echec "suppression du compte MongoDB impossible"
dc restart mongo >/dev/null || echec "redémarrage de mongo impossible"
attendre_base 120 || echec "API sans base après conversion de la base existante"
dc exec -T mongo mongo --quiet --eval 'db.getSiblingDB("maths-en-jouant").progressions.countDocuments()' >/dev/null 2>&1 &&
  echec "MongoDB accepte des requêtes sans identifiants après conversion"
relire || echec "progression perdue après conversion de la base existante"

echo "OK : environnement DevPilot construit, services sains, interface sous $prefixe/ (service web, port 8080), nginx, API, reconnexion et authentification MongoDB opérationnels."
