#!/usr/bin/env bash
# Lance toute la suite Vitest dans le conteneur « tests » (docker-compose.test.yml) : server/ puis client/, puis les
# tests navigateur de l'application installable (Chromium : manifeste, icônes, service worker, installabilité,
# standalone, aucune requête externe) et du hors connexion (Chromium, Firefox, WebKit ; E2E_NAVIGATEURS restreint) :
# client/playwright.application.config.js.
# Toutes les suites sont toujours exécutées ; code de sortie 0 seulement si toutes réussissent.
# Chaque suite en échec est nommée sur une ligne « SUITE EN ÉCHEC : <suite> » (relue et annotée en CI par
# scripts/tests-conteneurs.sh) : un échec sans test nommé (navigateur qui ne démarre pas dans l'image, build de
# l'interface, configuration) reste lisible sans les journaux complets du job.
set -uo pipefail
cd "$(dirname "$0")/.." || exit 1

code=0
# suite <nom> <commande…> : lance la commande ; échec → code 1 et suite nommée.
suite() {
  local nom=$1
  shift
  "$@" && return 0
  code=1
  echo "SUITE EN ÉCHEC : $nom"
}
# shellcheck disable=SC2317  # appelée par « suite »
vitest() { (cd "$1" && npm test); }
# shellcheck disable=SC2317  # appelée par « suite »
application() { (cd client && npm run test:application); }

for module in server client; do
  echo "=== $module : tests Vitest ==="
  suite "$module (Vitest)" vitest "$module"
done

echo "=== client : application installable et hors connexion (Playwright) ==="
suite "client (Playwright : application installable et hors connexion)" application

if [ "$code" = 0 ]; then
  echo "Suite Vitest : tous les tests passent."
else
  echo "Suite Vitest : au moins un test échoue." >&2
fi
exit "$code"
