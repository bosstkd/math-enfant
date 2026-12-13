#!/usr/bin/env bash
# Construit et démarre l'environnement de test DevPilot (docker-compose.devpilot.yml), puis le vérifie
# de l'intérieur du réseau Compose (aucun port n'est publié) :
#   config valide → images construites → services sains (healthchecks, --wait) → accueil et script
#   sous le préfixe /test/les-maths-en-jouant/ → configuration nginx générée (substitution API_*) et API relayée
#   → écriture puis relecture dans MongoDB → API démarrée sans base : prête d'elle-même quand la base revient
#   → authentification MongoDB active par défaut (mot de passe généré, jamais affiché) ; base existante sans
#   compte convertie automatiquement au redémarrage de mongo, progression relue après coup.
# Usage : ./scripts/verifier-compose-devpilot.sh   (nécessite Docker et Docker Compose v2.17+ ; job CI « compose-devpilot »)
# Conteneurs et volumes sont supprimés à la fin.
set -euo pipefail
cd "$(dirname "$0")/.."

fichier=docker-compose.devpilot.yml
prefixe=/test/les-maths-en-jouant
projet="maths-devpilot-$$"
dc() { docker compose -p "$projet" -f "$fichier" "$@"; }
journaux() { dc ps >&2 || true; dc logs --tail 80 >&2 || true; }
echec() { echo "ÉCHEC : $*" >&2; journaux; exit 1; }
nettoyer() { dc down -v --remove-orphans >/dev/null 2>&1 || true; }
trap nettoyer EXIT

# Configuration par défaut : compte « maths-en-jouant » et mot de passe généré par l'image mongo/
# (un éventuel .env local est ignoré : l'environnement prime).
export MONGO_INITDB_ROOT_USERNAME= MONGO_INITDB_ROOT_PASSWORD=
# Clé du profil aléatoire ; le profil (UUID dérivé de la clé, partage/profil.js) est calculé à l'étape 5.
CLE=$(od -An -tx1 -N32 /dev/urandom | tr -d ' \n')
PROFIL=
export CLE

# Attend que l'API annonce la base connectée (via nginx), jusqu'à $1 secondes.
attendre_base() {
  local fin=$((SECONDS + $1))
  until dans_web /api/sante 2>/dev/null | grep -q '"base":"connectee"'; do
    [ "$SECONDS" -lt "$fin" ] || return 1
    sleep 3
  done
}

echo "1/7 docker compose config"
dc config --quiet || { echo "ÉCHEC : $fichier invalide" >&2; exit 1; }

echo "2/7 docker compose up --build --wait (mongo → api → web, healthchecks)"
dc up --build -d --wait --wait-timeout 300 || echec "services non sains"

# Requête HTTP depuis le conteneur web (busybox wget) : les requêtes arrivent sans le préfixe.
dans_web() { dc exec -T web wget -q -O - "http://127.0.0.1:8080$1"; }

echo "3/7 Accueil et script de l'application"
accueil=$(dans_web /) || echec "accueil injoignable"
grep -q 'id="root"' <<<"$accueil" || echec "accueil sans application"
script=$(grep -o "src=\"$prefixe/assets/[^\"]*\\.js\"" <<<"$accueil" | head -n 1 | sed 's/^src="//; s/"$//')
[ -n "$script" ] || echec "script absent ou hors du préfixe $prefixe"
dans_web "${script#"$prefixe"}" >/dev/null || echec "script introuvable (${script})"
dans_web /operation/addition | grep -q 'id="root"' || echec "route de l'application non servie"

echo "4/7 Configuration nginx générée, API relayée par nginx et base connectée"
# Substitution réelle de l'image nginx : API_HOTE/API_PORT remplacés, variables nginx ($host…) intactes.
conf=$(dc exec -T web cat /etc/nginx/conf.d/default.conf) || echec "configuration nginx absente"
grep -q 'proxy_pass http://api:3000;' <<<"$conf" || echec "substitution nginx incorrecte (proxy_pass)"
grep -qF 'proxy_set_header Host $host;' <<<"$conf" || echec "variables nginx remplacées à tort (\$host)"
sante=$(dans_web /api/sante) || echec "API injoignable via nginx"
grep -q '"base":"connectee"' <<<"$sante" || echec "base indisponible ($sante)"

echo "5/7 Progression enregistrée dans MongoDB puis relue (via nginx)"
# Profil dérivé de la clé, calculé par le code embarqué dans l'image api (seule cette clé peut le réserver).
PROFIL=$(dc exec -T -e "CLE=$CLE" api node --input-type=module -e '
import { profilDepuisCle } from "/app/partage/profil.js";
console.log(profilDepuisCle(process.env.CLE));
' | tr -d '\r') || echec "profil dérivé de la clé non calculé"
[[ "$PROFIL" =~ ^[0-9a-f-]{36}$ ]] || echec "profil dérivé de la clé illisible ($PROFIL)"
dc exec -T -e "PROFIL=$PROFIL" -e "CLE=$CLE" api node --input-type=module -e '
const url = `http://web:8080/api/profils/${process.env.PROFIL}/progression`;
const cle = { "X-Cle-Parent": process.env.CLE }; // clé du profil (exigée par l API)
const ecrit = await fetch(`${url}/addition`, {
  method: "PUT",
  headers: { "Content-Type": "application/json", ...cle },
  body: JSON.stringify({ niveau: 2, serie: { niveau: 1, bonnes: 5, numero: 1 } }),
});
if (!ecrit.ok) { console.error(`PUT ${ecrit.status}`); process.exit(1); }
const lu = await (await fetch(url, { headers: cle })).json();
if (lu.niveaux?.addition !== 2 || lu.series?.addition?.bonnes !== 5) { console.error(JSON.stringify(lu)); process.exit(1); }
' || echec "progression non enregistrée"

# Relecture de la progression écrite à l'étape 5.
relire() {
  dc exec -T -e "PROFIL=$PROFIL" -e "CLE=$CLE" api node --input-type=module -e '
const lu = await (await fetch(`http://web:8080/api/profils/${process.env.PROFIL}/progression`, { headers: { "X-Cle-Parent": process.env.CLE } })).json();
if (lu.niveaux?.addition !== 2) { console.error(JSON.stringify(lu)); process.exit(1); }
'
}

echo "6/7 API démarrée sans base : prête d'elle-même quand la base revient (sans redémarrage manuel)"
dc stop mongo >/dev/null || echec "arrêt de mongo impossible"
dc restart api >/dev/null || echec "redémarrage de l'API impossible"
fin=$((SECONDS + 60))
until [ "$(dc logs api 2>/dev/null | grep -c 'MongoDB indisponible')" -ge 3 ]; do
  [ "$SECONDS" -lt "$fin" ] || echec "l'API ne réessaie pas la connexion"
  sleep 2
done
dc start mongo >/dev/null || echec "redémarrage de mongo impossible"
attendre_base 120 || echec "API restée non prête après le retour de la base"
relire || echec "progression perdue après le retour de la base"

echo "7/7 Authentification MongoDB active par défaut ; base existante sans compte convertie au redémarrage"
dc exec -T mongo mongosh --quiet --eval 'db.getSiblingDB("maths-en-jouant").progressions.countDocuments()' >/dev/null 2>&1 &&
  echec "MongoDB accepte des requêtes sans identifiants"
dc exec -T api test -s /secrets/mongo-motdepasse || echec "mot de passe généré absent du volume secrets-mongo"
# Base existante sans compte (comme une base créée avant l'authentification) : compte supprimé puis mongo
# redémarré → le compte est recréé automatiquement (mongo/demarrer-mongo.sh), l'API se reconnecte seule.
dc exec -T mongo mongosh admin --quiet --eval '
const utilisateur = process.env.MONGO_INITDB_ROOT_USERNAME;
db.auth(utilisateur, require("fs").readFileSync("/secrets/mongo-motdepasse", "utf8").trim());
db.dropUser(utilisateur);
' >/dev/null || echec "suppression du compte MongoDB impossible"
dc restart mongo >/dev/null || echec "redémarrage de mongo impossible"
attendre_base 120 || echec "API sans base après conversion de la base existante"
dc exec -T mongo mongosh --quiet --eval 'db.getSiblingDB("maths-en-jouant").progressions.countDocuments()' >/dev/null 2>&1 &&
  echec "MongoDB accepte des requêtes sans identifiants après conversion"
relire || echec "progression perdue après conversion de la base existante"

echo "OK : environnement DevPilot construit, services sains, interface sous $prefixe/, nginx, API, reconnexion et authentification MongoDB opérationnels."
