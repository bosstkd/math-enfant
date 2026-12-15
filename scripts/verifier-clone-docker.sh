#!/usr/bin/env bash
# Vérifie le déroulé du README sur un clone frais :
#   git clone → cp .env.example .env → docker compose up --build → accueil sur http://localhost:8080
# Usage : ./scripts/verifier-clone-docker.sh [dépôt]   (défaut : dépôt GitHub de référence ;
#         la CI passe le dossier du dépôt extrait pour vérifier le commit en cours).
# Rejouable : projet Compose fixe « maths-clone », restes supprimés avant le lancement.
# Nécessite Docker, Docker Compose, git et curl. Nettoie conteneurs, volumes et dossier temporaire à la fin.
set -euo pipefail

depot=${1:-https://github.com/bosstkd/math-enfant.git}
# Port de l'interface sur l'hôte (PORT_FRONT, comme docker-compose.yml) ; la variable du shell prime sur le .env copié.
url=http://localhost:${PORT_FRONT:-8080}
# Projet fixe : un lancement précédent interrompu (kill -9) est nettoyé au début, il ne bloque pas le port.
projet=maths-clone
dossier=$(mktemp -d)

nettoyer() {
  if [ -f "$dossier/math-enfant/docker-compose.yml" ]; then
    (cd "$dossier/math-enfant" && docker compose -p "$projet" down -v --remove-orphans >/dev/null 2>&1) || true
  fi
  rm -rf "$dossier"
}
trap nettoyer EXIT

echo "1/4 git clone $depot"
git clone --quiet "$depot" "$dossier/math-enfant"
cd "$dossier/math-enfant"
echo "Nettoyage préalable : docker compose -p $projet down --remove-orphans"
docker compose -p "$projet" down -v --remove-orphans >/dev/null 2>&1 || true

echo "2/4 cp .env.example .env"
cp .env.example .env

echo "3/4 docker compose up --build"
docker compose -p "$projet" up --build -d

echo "4/4 Attente de l'accueil sur $url"
accueil=
for _ in $(seq 1 60); do
  if accueil=$(curl -fsS "$url/" 2>/dev/null) && grep -q 'id="root"' <<<"$accueil"; then break; fi
  accueil=
  sleep 2
done
if [ -z "$accueil" ]; then
  echo "ÉCHEC : l'accueil ne répond pas sur $url" >&2
  docker compose -p "$projet" logs --tail 50 >&2 || true
  exit 1
fi
grep -q '<title>' <<<"$accueil" || { echo "ÉCHEC : page d'accueil sans titre" >&2; exit 1; }

# Script de l'application référencé par index.html
script=$(grep -o 'src="[^"]*\.js"' <<<"$accueil" | head -n 1 | sed 's/^src="//; s/"$//')
if [ -z "$script" ] || ! curl -fsS -o /dev/null "$url$script"; then
  echo "ÉCHEC : script de l'application introuvable ($script)" >&2
  exit 1
fi

# API relayée par nginx et base MongoDB connectée (l'API se connecte avec quelques secondes de retard)
sante=
for _ in $(seq 1 30); do
  sante=$(curl -fsS "$url/api/sante" 2>/dev/null || true)
  grep -q '"base":"connectee"' <<<"$sante" && break
  sleep 2
done
if ! grep -q '"base":"connectee"' <<<"$sante"; then
  echo "ÉCHEC : API ou base indisponible ($sante)" >&2
  docker compose -p "$projet" logs --tail 50 >&2 || true
  exit 1
fi

echo "OK : clone frais lancé avec Docker Compose, accueil sur $url, API et base joignables."
