#!/usr/bin/env bash
# Construit et démarre l'environnement de test DevPilot (docker-compose.devpilot.yml), puis le vérifie
# de l'intérieur du réseau Compose (aucun port n'est publié) :
#   config valide → images construites → services sains (healthchecks, --wait) → accueil et script
#   sous le préfixe /test/les-maths-en-jouant/ → API relayée par nginx → écriture puis relecture dans MongoDB.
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

echo "1/5 docker compose config"
dc config --quiet || { echo "ÉCHEC : $fichier invalide" >&2; exit 1; }

echo "2/5 docker compose up --build --wait (mongo → api → web, healthchecks)"
dc up --build -d --wait --wait-timeout 300 || echec "services non sains"

# Requête HTTP depuis le conteneur web (busybox wget) : les requêtes arrivent sans le préfixe.
dans_web() { dc exec -T web wget -q -O - "http://127.0.0.1:8080$1"; }

echo "3/5 Accueil et script de l'application"
accueil=$(dans_web /) || echec "accueil injoignable"
grep -q 'id="root"' <<<"$accueil" || echec "accueil sans application"
script=$(grep -o "src=\"$prefixe/assets/[^\"]*\\.js\"" <<<"$accueil" | head -n 1 | sed 's/^src="//; s/"$//')
[ -n "$script" ] || echec "script absent ou hors du préfixe $prefixe"
dans_web "${script#"$prefixe"}" >/dev/null || echec "script introuvable (${script})"
dans_web /operation/addition | grep -q 'id="root"' || echec "route de l'application non servie"

echo "4/5 API relayée par nginx et base connectée"
sante=$(dans_web /api/sante) || echec "API injoignable via nginx"
grep -q '"base":"connectee"' <<<"$sante" || echec "base indisponible ($sante)"

echo "5/5 Progression enregistrée dans MongoDB puis relue (via nginx)"
dc exec -T api node --input-type=module -e '
const { randomBytes, randomUUID } = await import("node:crypto");
const url = `http://web:8080/api/profils/${randomUUID()}/progression`;
const cle = { "X-Cle-Parent": randomBytes(32).toString("hex") }; // clé du profil (exigée par l API)
const ecrit = await fetch(`${url}/addition`, {
  method: "PUT",
  headers: { "Content-Type": "application/json", ...cle },
  body: JSON.stringify({ niveau: 2, serie: { niveau: 1, bonnes: 5, numero: 1 } }),
});
if (!ecrit.ok) { console.error(`PUT ${ecrit.status}`); process.exit(1); }
const lu = await (await fetch(url, { headers: cle })).json();
if (lu.niveaux?.addition !== 2 || lu.series?.addition?.bonnes !== 5) { console.error(JSON.stringify(lu)); process.exit(1); }
' || echec "progression non enregistrée"

echo "OK : environnement DevPilot construit, services sains, interface sous $prefixe/, API et MongoDB opérationnels."
