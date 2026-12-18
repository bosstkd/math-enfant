#!/usr/bin/env bash
# Compile le projet et lance tous les tests automatisés (sans Docker).
set -euo pipefail
cd "$(dirname "$0")"

echo "=== server : préparation de MongoDB pour les tests d'intégration ==="
# Vrai mongod temporaire (mongodb-memory-server) figé en MongoDB 4.4.29, seule version du dépôt (MONGOMS_VERSION,
# server/e2e/mongoTemporaire.js) + libssl1.1 en cache utilisateur ; sert aussi à l'API des tests navigateur.
# libssl1.1 impossible à obtenir : les tests MongoDB échouent en demandant MONGODB_URI_TEST / MONGODB_URI_E2E.
if exports=$(./scripts/preparer-mongodb.sh); then
  eval "$exports"
elif [ "${MONGO_OBLIGATOIRE:-0}" = 1 ]; then
  echo "ÉCHEC : MongoDB impossible à préparer et MONGO_OBLIGATOIRE=1" >&2
  exit 1
else
  echo "AVERTISSEMENT : libssl1.1 impossible à préparer ici : sans base fournie (MONGODB_URI_TEST, MONGODB_URI_E2E vers un conteneur mongo:4.4.29), les tests MongoDB échoueront avec la marche à suivre." >&2
fi

echo "=== server : MongoDB 4.4.29 du service mongo (contrôle de santé exécuté sans Docker) ==="
# Client « mongo » + mongod 4.4.29 (archive officielle ubuntu2004 = base de l'image mongo:4.4.29, en cache utilisateur) :
# server/test/santeMongo.integration.test.js exécute la commande du healthcheck de docker-compose.test.yml
# contre un vrai mongod 4.4. Impossible ici : test sauté avec avertissement ; MONGO_SANTE_OBLIGATOIRE=1 → échec.
if exports=$(./scripts/preparer-mongo-binaires.sh); then
  eval "$exports"
elif [ "${MONGO_SANTE_OBLIGATOIRE:-0}" = 1 ]; then
  echo "ÉCHEC : MongoDB 4.4 impossible à préparer et MONGO_SANTE_OBLIGATOIRE=1" >&2
  exit 1
else
  echo "AVERTISSEMENT : MongoDB 4.4 impossible à préparer ici, contrôle de santé de mongo non exécuté (vérifié par la CI)." >&2
fi

for module in server client; do
  echo "=== $module : installation ==="
  (cd "$module" && npm ci --no-audit --no-fund)
  echo "=== $module : tests ==="
  (cd "$module" && npm test)
done

echo "=== Recettes sur appareils réels : cohérence et cases restantes (aucune observation faite ici) ==="
node scripts/consigner-recette.mjs verifier
node scripts/consigner-recette.mjs bilan
node scripts/consigner-recette.mjs dettes

echo "=== client : build (BASE_HREF=/test/les-maths-en-jouant/) ==="
(cd client && BASE_HREF=/test/les-maths-en-jouant/ npm run build)
grep -q '/test/les-maths-en-jouant/assets/' client/dist/index.html

echo "=== client : tests dans de vrais navigateurs (Playwright : Chromium, Firefox, WebKit ; 360 et 768 px) ==="
# Chaque navigateur est préparé sans sudo (bibliothèques manquantes extraites dans un cache utilisateur,
# liste fournie par Playwright pour la distribution). Navigateur impossible à lancer ici : sauté avec
# avertissement (toujours exécuté par la CI) ; E2E_OBLIGATOIRE=1 transforme ce saut en échec.
# E2E_NAVIGATEURS (ex. « chromium ») restreint la liste.
# Cache de résultats (scripts/empreinte-e2e.mjs) : un navigateur déjà passé au vert avec exactement les mêmes entrées
# (sources client/partage/serveur, tests e2e, verrous npm, variables E2E_*) n'est pas rejoué ; marqueurs dans
# ~/.cache/maths-en-jouant/e2e, écrits seulement après une suite au vert. E2E_CACHE=0 rejoue tout (la CI n'a pas de cache).
cache_e2e=${XDG_CACHE_HOME:-$HOME/.cache}/maths-en-jouant/e2e
declare -A empreintes=()
(
  retenus=()
  for navigateur in $(tr ',' ' ' <<<"${E2E_NAVIGATEURS:-chromium,firefox,webkit}"); do
    empreinte=$(node scripts/empreinte-e2e.mjs "$navigateur")
    if [ "${E2E_CACHE:-1}" != 0 ] && [ -f "$cache_e2e/$navigateur-$empreinte" ]; then
      echo "$navigateur : déjà vérifié au vert avec les mêmes entrées (empreinte ${empreinte:0:12}), sauté (E2E_CACHE=0 pour le rejouer)."
      continue
    fi
    empreintes[$navigateur]=$empreinte
    if exports=$(./scripts/preparer-navigateur.sh "$navigateur"); then
      eval "$exports"
      retenus+=("$navigateur")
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
    # E2E_PARTIE=i/n pour répartir la suite sur plusieurs machines. Aucune reprise d'un test en échec (WebKit local
    # contourné compris, comme en CI) : playwright.config.js fixe retries 0 et failOnFlakyTests.
    (cd client && E2E_BUILD_FAIT=1 E2E_NAVIGATEURS=$(IFS=,; echo "${retenus[*]}") npm run test:e2e)
    mkdir -p "$cache_e2e"
    for navigateur in "${retenus[@]}"; do
      rm -f "$cache_e2e/$navigateur"-*
      touch "$cache_e2e/$navigateur-${empreintes[$navigateur]}"
    done
  fi
)

echo "=== client : application installable (Chromium) et hors connexion (Chromium, Firefox, WebKit) — Playwright ==="
# Même suite que tests/lancer-tests.sh (script de test unique du conteneur « tests », job CI « tests »), sur client/dist
# déjà construit. Moteurs préparés dans ce shell : leurs bibliothèques (LD_LIBRARY_PATH, EGL de WebKit…) et
# E2E_NAVIGATEURS (moteurs retenus) servent aussi à la répétition sans Docker de l'image tests
# (scripts/repeter-deploiement.mjs), qui relance cette suite. Moteur impossible ici : sauté avec avertissement
# (exécuté par la CI) ; E2E_OBLIGATOIRE=1 → échec.
moteurs_application=()
for navigateur in $(tr ',' ' ' <<<"${E2E_NAVIGATEURS:-chromium,firefox,webkit}"); do
  if exports=$(./scripts/preparer-navigateur.sh "$navigateur"); then
    eval "$exports"
    moteurs_application+=("$navigateur")
  elif [ "${E2E_OBLIGATOIRE:-0}" = 1 ]; then
    echo "ÉCHEC : $navigateur indisponible et E2E_OBLIGATOIRE=1" >&2
    exit 1
  else
    echo "AVERTISSEMENT : $navigateur indisponible ici, ses tests application/hors connexion sont sautés (exécutés par la CI, job tests)." >&2
  fi
done
if [ ${#moteurs_application[@]} -gt 0 ]; then
  E2E_NAVIGATEURS=$(IFS=,; echo "${moteurs_application[*]}")
  export E2E_NAVIGATEURS
  (cd client && E2E_BUILD_FAIT=1 npm run test:application)
fi
if [[ ",${E2E_NAVIGATEURS:-}," == *",webkit,"* ]]; then
  echo "=== WebKit sur un hôte sans route par défaut (conteneur des tests) : cause du hors connexion rouge reproduite (story #299) ==="
  # Code 3 = reproduction impossible ici (gcc absent, moniteur réseau de GLib autre que netlink) : avertissement.
  code_sans_route=0
  E2E_BUILD_FAIT=1 node scripts/reproduire-webkit-sans-route.mjs || code_sans_route=$?
  if [ "$code_sans_route" = 3 ]; then
    echo "AVERTISSEMENT : reproduction « hôte sans route par défaut » impossible ici (voir ci-dessus)." >&2
  elif [ "$code_sans_route" != 0 ]; then
    exit "$code_sans_route"
  fi
fi

echo "=== shellcheck des scripts de démarrage DevPilot ==="
# Même contrôle que le job CI « compose-devpilot ». shellcheck du PATH, sinon ~/.cache/maths-en-jouant/shellcheck ;
# absent : avertissement (vérifié par la CI) ; SHELLCHECK_OBLIGATOIRE=1 → échec.
scripts_shellcheck=(scripts/verifier-compose-devpilot.sh scripts/forcer-panne-mongo-devpilot.sh scripts/preuve-wsl2-redeploiement.sh scripts/constater-bouton-devpilot.sh scripts/mongo-e2e.sh scripts/preuve-mongodb-44.sh scripts/demarrer-dev.sh scripts/attente-services.sh demarrer-app.sh scripts/preuve-demarrage-wsl2.sh mongo/sonder-volume.sh scripts/preuve-sonde-volume.sh scripts/preuve-mise-en-service.sh scripts/preuve-demarrer-app.sh tests/lancer-tests.sh)
shellcheck_bin=$(command -v shellcheck || true)
[ -n "$shellcheck_bin" ] || [ ! -x "$HOME/.cache/maths-en-jouant/shellcheck" ] || shellcheck_bin=$HOME/.cache/maths-en-jouant/shellcheck
if [ -n "$shellcheck_bin" ]; then
  "$shellcheck_bin" "${scripts_shellcheck[@]}"
elif [ "${SHELLCHECK_OBLIGATOIRE:-0}" = 1 ]; then
  echo "ÉCHEC : shellcheck introuvable et SHELLCHECK_OBLIGATOIRE=1" >&2
  exit 1
else
  echo "AVERTISSEMENT : shellcheck introuvable ici ; vérifié par la CI (job compose-devpilot)." >&2
fi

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
  echo "=== Répétition du redéploiement sans Docker (Dockerfiles api, web et tests rejoués, API démarrée, suite Vitest hors Git) ==="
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

echo "=== Constat de la CI de main sur GitHub Actions (jobs tests et secrets) ==="
# Même script que le workflow « Constat CI main » (lancé après chaque run de CI sur main). Informatif ici :
# il lit l'état publié de main (pas ce poste) ; rouge, en cours ou API injoignable → avertissement ;
# CONSTAT_CI_OBLIGATOIRE=1 → échec si la CI de main n'est pas constatée au vert.
code_constat=0
./scripts/constater-ci-main.sh || code_constat=$?
if [ "$code_constat" != 0 ]; then
  if [ "${CONSTAT_CI_OBLIGATOIRE:-0}" = 1 ]; then
    echo "ÉCHEC : CI de main non constatée au vert (code $code_constat) et CONSTAT_CI_OBLIGATOIRE=1" >&2
    exit 1
  fi
  echo "AVERTISSEMENT : CI de main non constatée au vert (code $code_constat) : voir le workflow « Constat CI main » après l'envoi sur main." >&2
fi

echo "=== Vérification OK ==="
