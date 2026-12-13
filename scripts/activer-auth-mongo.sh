#!/usr/bin/env bash
# Active l'authentification MongoDB sur une base Docker Compose DÉJÀ initialisée, sans perte de données.
# Pré-requis : MONGO_INITDB_ROOT_USERNAME et MONGO_INITDB_ROOT_PASSWORD renseignés (environnement ou .env).
# Usage (depuis la racine du projet) : ./scripts/activer-auth-mongo.sh [-f docker-compose.devpilot.yml]
#  1. recrée « mongo » : l'image démarre alors mongod avec --auth (identifiants présents) ;
#  2. crée le compte administrateur via l'exception « localhost » (autorisée tant qu'aucun compte n'existe) ;
#  3. recrée « api », qui se connecte désormais avec ces identifiants.
set -euo pipefail

compose=(docker compose "$@")

# Valeur d'une variable : environnement, sinon fichier .env du dossier courant (lu par docker compose).
valeur() {
  local nom=$1 val="${!1:-}"
  if [ -z "$val" ] && [ -f .env ]; then
    val=$(sed -n "s/^${nom}=//p" .env | tail -n 1)
    val=${val%\"}; val=${val#\"}; val=${val%\'}; val=${val#\'}
  fi
  printf '%s' "$val"
}

if [ -z "$(valeur MONGO_INITDB_ROOT_USERNAME)" ] || [ -z "$(valeur MONGO_INITDB_ROOT_PASSWORD)" ]; then
  echo "Renseignez MONGO_INITDB_ROOT_USERNAME et MONGO_INITDB_ROOT_PASSWORD (fichier .env) avant de lancer ce script." >&2
  exit 1
fi

echo "1/3 Redémarrage de MongoDB avec authentification…"
"${compose[@]}" up -d --force-recreate --no-deps mongo

pret=
for _ in $(seq 1 30); do
  if "${compose[@]}" exec -T mongo mongosh --quiet --eval 'db.adminCommand({ ping: 1 }).ok' >/dev/null 2>&1; then
    pret=1
    break
  fi
  sleep 2
done
if [ -z "$pret" ]; then
  echo "MongoDB ne répond pas : consultez « docker compose logs mongo »." >&2
  exit 1
fi

echo "2/3 Création du compte administrateur…"
# Les identifiants sont lus dans l'environnement du conteneur (jamais passés en ligne de commande).
"${compose[@]}" exec -T mongo mongosh admin --quiet --eval '
const utilisateur = process.env.MONGO_INITDB_ROOT_USERNAME;
const motDePasse = process.env.MONGO_INITDB_ROOT_PASSWORD;
try {
  db.createUser({ user: utilisateur, pwd: motDePasse, roles: [{ role: "root", db: "admin" }] });
  print("Compte créé.");
} catch (e) {
  let connecte = false;
  try { connecte = db.auth(utilisateur, motDePasse).ok === 1; } catch (_) { connecte = false; }
  if (!connecte) {
    print("Un autre compte existe déjà et ces identifiants sont refusés : " + e.message);
    quit(2);
  }
  print("Compte déjà présent : identifiants valides.");
}
'

echo "3/3 Redémarrage de l'API avec les identifiants…"
"${compose[@]}" up -d --force-recreate --no-deps api

echo "Authentification MongoDB active."
