#!/usr/bin/env bash
# Compile le projet et lance tous les tests automatisés (sans Docker).
set -euo pipefail
cd "$(dirname "$0")"

echo "=== server : préparation de MongoDB pour les tests d'intégration ==="
# Vrai mongod temporaire (mongodb-memory-server) de la version de production (8) ; CPU sans AVX : MongoDB 4.4
# (compatibilité, signalée) + libssl1.1 en cache utilisateur. MONGO_VERSION_OBLIGATOIRE=1 exige la version de production.
# Impossible ici : tests d'intégration sautés avec avertissement (exécutés par la CI) ; MONGO_OBLIGATOIRE=1 → échec.
if exports=$(./scripts/preparer-mongodb.sh); then
  eval "$exports"
  if [ -n "${MONGOMS_VERSION:-}" ]; then
    echo "AVERTISSEMENT : processeur sans AVX, tests d'intégration sur MongoDB $MONGOMS_VERSION (compatibilité) ; MongoDB 8 (production) est vérifié par la CI." >&2
  fi
elif [ "${MONGO_OBLIGATOIRE:-0}" = 1 ]; then
  echo "ÉCHEC : MongoDB impossible à préparer et MONGO_OBLIGATOIRE=1" >&2
  exit 1
else
  echo "AVERTISSEMENT : MongoDB impossible à préparer ici, tests d'intégration MongoDB sautés." >&2
fi

for module in server client; do
  echo "=== $module : installation ==="
  (cd "$module" && npm ci --no-audit --no-fund)
  echo "=== $module : tests ==="
  (cd "$module" && npm test)
done

echo "=== client : build (BASE_HREF=/test/les-maths-en-jouant/) ==="
(cd client && BASE_HREF=/test/les-maths-en-jouant/ npm run build)
grep -q '/test/les-maths-en-jouant/assets/' client/dist/index.html

echo "=== client : tests dans de vrais navigateurs (Playwright : Chromium, Firefox, WebKit ; 360 et 768 px) ==="
# Chaque navigateur est préparé sans sudo (bibliothèques manquantes extraites dans un cache utilisateur,
# liste fournie par Playwright pour la distribution). Navigateur impossible à lancer ici : sauté avec
# avertissement (toujours exécuté par la CI) ; E2E_OBLIGATOIRE=1 transforme ce saut en échec.
# E2E_NAVIGATEURS (ex. « chromium ») restreint la liste.
(
  retenus=()
  for navigateur in $(tr ',' ' ' <<<"${E2E_NAVIGATEURS:-chromium,firefox,webkit}"); do
    if exports=$(./scripts/preparer-navigateur.sh "$navigateur"); then
      eval "$exports"
      retenus+=("$navigateur")
      # WebKit local contourné (bibliothèques extraites, contrôle d'hôte sauté) : une reprise d'un test qui
      # s'interrompt (fermeture du navigateur sous charge) ; signalée « flaky ». La CI n'en fait aucune.
      if [ "$navigateur" = webkit ] && grep -q PLAYWRIGHT_SKIP_VALIDATE_HOST_REQUIREMENTS <<<"$exports"; then
        export E2E_REPRISES_WEBKIT="${E2E_REPRISES_WEBKIT:-1}"
      fi
    elif [ "${E2E_OBLIGATOIRE:-0}" = 1 ]; then
      echo "ÉCHEC : $navigateur indisponible et E2E_OBLIGATOIRE=1" >&2
      exit 1
    else
      echo "AVERTISSEMENT : $navigateur indisponible ici, ses tests navigateur sont sautés (exécutés par la CI)." >&2
    fi
  done
  if [ ${#retenus[@]} -gt 0 ]; then
    echo "Navigateurs testés : ${retenus[*]}"
    # client/dist vient d'être construit avec le même préfixe : servi tel quel (E2E_BUILD_FAIT=1) ;
    # un worker Playwright par cœur (E2E_WORKERS pour moins ; jamais plus), délais allongés sous 4 cœurs ;
    # E2E_PARTIE=i/n pour répartir la suite sur plusieurs machines.
    cd client && E2E_BUILD_FAIT=1 E2E_NAVIGATEURS=$(IFS=,; echo "${retenus[*]}") npm run test:e2e
  fi
)

echo "=== Docker : images, healthchecks, nginx, reconnexion, authentification MongoDB et tests conteneurisés du README ==="
# Exécuté dès que Docker est utilisable (scripts/etat-docker.sh : « pret » ; sinon absent, compose-absent,
# permission ou injoignable, avec la marche à suivre) : scripts/verifier-compose-devpilot.sh comme le job CI
# « compose-devpilot ». Sinon : répétition du redéploiement sans Docker (scripts/repeter-deploiement.mjs :
# Dockerfiles api et web rejoués, npm ci/build réels, API lancée par la CMD de l'image et contrôle de santé),
# avec avertissement. DOCKER_OBLIGATOIRE=1 → échec si Docker est inutilisable ;
# DOCKER_VERIFICATION=0 → étape Docker volontairement désactivée (la répétition reste faite).
if [ "${DOCKER_VERIFICATION:-1}" = 0 ]; then
  echo "Vérification Docker désactivée (DOCKER_VERIFICATION=0)."
  node scripts/repeter-deploiement.mjs
elif etat_docker=$(./scripts/etat-docker.sh); then
  ./scripts/verifier-compose-devpilot.sh
  # Procédure du README « Lancer les tests en conteneurs » à la lettre sur une copie neuve : vrais conteneurs,
  # scripts/tests-conteneurs.sh et diagnostic-conteneurs.sh réellement exécutés (comme le job CI « tests »).
  ./scripts/verifier-readme-tests-docker.sh
elif [ "${DOCKER_OBLIGATOIRE:-0}" = 1 ]; then
  echo "ÉCHEC : Docker inutilisable ici ($etat_docker) et DOCKER_OBLIGATOIRE=1" >&2
  exit 1
else
  echo "AVERTISSEMENT : Docker inutilisable ici ($etat_docker) : images réelles, environnement Compose et tests conteneurisés vérifiés par la CI (jobs compose-devpilot, tests, readme-tests-docker) ou par DevPilot." >&2
  echo "=== Répétition du redéploiement sans Docker (Dockerfiles api et web rejoués, API démarrée) ==="
  node scripts/repeter-deploiement.mjs
fi

echo "=== Recherche de secrets (gitleaks : fichiers et historique Git complet) ==="
# Même script que le job CI « secrets » : gitleaks du PATH, sinon version figée téléchargée dans ~/.cache.
# gitleaks indisponible (hors ligne, code 3) ou historique absent/superficiel (code 4) : avertissement ;
# GITLEAKS_OBLIGATOIRE=1 → échec. Secret trouvé (code 1) : toujours un échec.
code_gitleaks=0
./scripts/gitleaks.sh || code_gitleaks=$?
if { [ "$code_gitleaks" = 3 ] || [ "$code_gitleaks" = 4 ]; } && [ "${GITLEAKS_OBLIGATOIRE:-0}" != 1 ]; then
  echo "AVERTISSEMENT : gitleaks incomplet ici (code $code_gitleaks), contrôle exécuté par la CI (job secrets) ; server/test/secrets.test.js couvre les motifs courants." >&2
elif [ "$code_gitleaks" != 0 ]; then
  exit 1
fi

echo "=== Vérification OK ==="
