#!/usr/bin/env bash
# Constat RÉEL de la commande lancée par le bouton DevPilot « Tester l'application » : à lancer sur le poste juste
# après un clic sur le bouton, services encore démarrés. Docker Compose inscrit sur chaque conteneur la commande qui
# l'a créé (étiquettes com.docker.compose.project, .project.config_files, .project.working_dir, .service) : le script
# les relit et les compare à la commande que rejouent scripts/preuve-wsl2-redeploiement.sh et
# scripts/verifier-compose-devpilot.sh :
#   docker compose -p les-maths-en-jouant -f docker-compose.devpilot.yml up -d --build   (services mongo, api, web)
# Conteneurs retenus : ceux du projet les-maths-en-jouant ou créés depuis un fichier docker-compose.devpilot.yml.
# Écrit SORTIE_CONSTAT (défaut docs/preuves/bouton-devpilot.md) : « Statut : CONFORME|NON CONFORME », tableau des
# critères, étiquettes relevées et « docker compose ls --all » bruts (dossier personnel remplacé par « ~ »).
# Usage : ./scripts/constater-bouton-devpilot.sh
# Codes : 0 conforme ; 1 au moins un écart ; 2 aucun conteneur du bouton trouvé (rien d'écrit : cliquer d'abord) ;
#         3 Docker inutilisable (rien d'écrit).
set -uo pipefail
outils=$(cd "$(dirname "$0")" && pwd)
depot=$(cd "$outils/.." && pwd)
PROJET=les-maths-en-jouant
FICHIER=docker-compose.devpilot.yml
SERVICES_ATTENDUS="api mongo web"
sortie=${SORTIE_CONSTAT:-$depot/docs/preuves/bouton-devpilot.md}

etat=$(bash "$outils/etat-docker.sh" 2>/dev/null) || true
if [ "$etat" != pret ]; then
  echo "Docker inutilisable ($etat) : constat impossible ici, rien n'est écrit." >&2
  exit 3
fi

# Une ligne par conteneur Compose : projet|fichiers|dossier|service|état
format='{{.Label "com.docker.compose.project"}}|{{.Label "com.docker.compose.project.config_files"}}|{{.Label "com.docker.compose.project.working_dir"}}|{{.Label "com.docker.compose.service"}}|{{.State}}'
toutes=$(docker ps -a --filter label=com.docker.compose.project --format "$format" 2>&1)
retenues=$(awk -F'|' -v p="$PROJET" -v f="$FICHIER" '$1 == p || ("," $2 ",") ~ ("[,/\\\\]" f ",") { print }' <<<"$toutes")
if [ -z "$retenues" ]; then
  echo "Aucun conteneur du bouton « Tester l'application » trouvé (projet $PROJET ou fichier $FICHIER) : cliquer d'abord sur le bouton, puis relancer ce script pendant que les services tournent." >&2
  echo "Projets Compose présents :" >&2
  docker compose ls --all >&2 2>&1 || true
  exit 2
fi

criteres=()
critere() { criteres+=("$1|$2"); echo "[$2] $1"; }
valeurs() { cut -d'|' -f"$1" <<<"$retenues" | sort -u | paste -sd' ' -; }

projets=$(valeurs 1)
if [ "$projets" = "$PROJET" ]; then critere "Nom de projet (-p) : $PROJET" OK; else critere "Nom de projet (-p) : $PROJET" "NON CONFORME (relevé : $projets)"; fi

fichiers=$(cut -d'|' -f2 <<<"$retenues" | tr ',' '\n' | sed 's|.*[/\\]||' | sort -u | paste -sd' ' -)
if [ "$fichiers" = "$FICHIER" ]; then critere "Fichier Compose (-f) : $FICHIER seul" OK; else critere "Fichier Compose (-f) : $FICHIER seul" "NON CONFORME (relevé : $fichiers)"; fi

services=$(valeurs 4)
if [ "$services" = "$SERVICES_ATTENDUS" ]; then critere "Services : mongo, api, web" OK; else critere "Services : mongo, api, web" "NON CONFORME (relevé : $services)"; fi

dossiers=$(valeurs 3)
if [ "$(wc -w <<<"$dossiers")" = 1 ]; then critere "Un seul dossier de travail" OK; else critere "Un seul dossier de travail" "NON CONFORME (relevé : $dossiers)"; fi

statut=CONFORME
for c in "${criteres[@]}"; do [ "${c#*|}" = OK ] || statut="NON CONFORME"; done

anonymiser() { sed "s|$HOME|~|g"; }
mkdir -p "$(dirname "$sortie")"
{
  echo "# Constat : commande du bouton « Tester l'application »"
  echo
  echo "Statut : $statut"
  echo
  echo "Relevé le $(date -u +%Y-%m-%dT%H:%M:%SZ) (UTC), commit $(git -C "$depot" rev-parse --short HEAD 2>/dev/null || echo inconnu), par \`./scripts/constater-bouton-devpilot.sh\` après un clic sur le bouton DevPilot."
  echo
  echo "Commande rejouée par les scripts du dépôt : \`docker compose -p $PROJET -f $FICHIER up -d --build\`."
  echo
  echo "## Critères"
  echo
  echo "| Critère | Résultat |"
  echo "| --- | --- |"
  for c in "${criteres[@]}"; do echo "| ${c%%|*} | ${c#*|} |"; done
  echo
  echo "## Étiquettes Compose relevées"
  echo
  echo "Projet, fichiers de configuration, dossier de travail, service et état de chaque conteneur retenu :"
  echo
  echo '```text'
  anonymiser <<<"$retenues"
  echo '```'
  echo
  echo "## Projets Compose présents"
  echo
  echo '```text'
  docker compose ls --all 2>&1 | anonymiser
  echo '```'
} >"$sortie"
echo "Constat écrit : $sortie (Statut : $statut)"
[ "$statut" = CONFORME ]
