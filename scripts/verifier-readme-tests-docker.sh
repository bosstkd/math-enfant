#!/usr/bin/env bash
# Exécute À LA LETTRE la procédure « Lancer les tests en conteneurs » du README (premier bloc bash de la section :
# « ./scripts/tests-conteneurs.sh », sans .env) sur une copie neuve du dépôt, avec le vrai Docker.
# Copie neuve = fichiers suivis et nouveaux non ignorés (git ls-files), sans .env, dépendances ni build :
# le travail en cours est donc vérifié aussi (devpilot-verify.sh), pas seulement le dernier commit.
# Usage : ./scripts/verifier-readme-tests-docker.sh [dépôt local]   (défaut : ce dépôt)
# Lancé par devpilot-verify.sh si le démon Docker répond, et par le job CI « readme-tests-docker ».
# Nettoie toujours : conteneurs et volumes du projet de test (down -v), puis la copie.
set -uo pipefail

source_depot=$(cd "${1:-$(dirname "$0")/..}" && pwd)
SECTION='## Lancer les tests en conteneurs'
racine_temp=$(mktemp -d)
copie="$racine_temp/maths-readme-$$"

nettoyer() {
  if [ -f "$copie/docker-compose.test.yml" ]; then
    (cd "$copie" && docker compose -p lmej-test -f docker-compose.test.yml down -v --remove-orphans >/dev/null 2>&1) || true
  fi
  rm -rf "$racine_temp"
}
trap nettoyer EXIT

echec() {
  echo "ÉCHEC : $1" >&2
  if [ "${GITHUB_ACTIONS:-}" = true ]; then echo "::error title=Procédure README::$1"; fi
  exit 1
}

git -C "$source_depot" rev-parse --is-inside-work-tree >/dev/null 2>&1 || echec "$source_depot n'est pas un dépôt Git"

echo "1/3 Copie neuve de $source_depot"
mkdir -p "$copie"
while IFS= read -r -d '' f; do
  if [ -e "$source_depot/$f" ]; then printf '%s\0' "$f"; fi # fichier supprimé mais encore suivi : ignoré
done < <(git -C "$source_depot" ls-files --cached --others --exclude-standard -z) |
  tar -C "$source_depot" --null -T - -cf - | tar -C "$copie" -xf - || echec "copie du dépôt impossible"
[ ! -e "$copie/.env" ] || echec "la copie contient déjà un .env"

echo "2/3 Procédure du README (« $SECTION »)"
mapfile -t lignes < <(awk -v titre="$SECTION" '
  $0 == titre { dans = 1; next }
  dans && /^## / { exit }
  dans && /^```bash$/ { bloc = 1; next }
  bloc && /^```$/ { exit }
  bloc && NF { print }
' "$copie/README.md")
[ ${#lignes[@]} -gt 0 ] || echec "aucune commande trouvée dans la section « $SECTION » du README"

for ligne in "${lignes[@]}"; do
  echo "\$ $ligne"
  (cd "$copie" && bash -c "$ligne")
  code=$?
  [ "$code" = 0 ] || echec "« $ligne » a échoué (code $code)"
done

echo "3/3 Terminé"
echo "OK : procédure du README suivie sur une copie neuve (${#lignes[@]} commandes), tous les tests passent."
