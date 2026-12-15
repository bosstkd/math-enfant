#!/usr/bin/env bash
# Lance toute la suite Vitest dans le conteneur « tests » (docker-compose.test.yml) : server/ puis client/, puis les
# tests navigateur de l'application installable (Chromium : manifeste, icônes, service worker, installabilité,
# standalone, aucune requête externe) et du hors connexion (Chromium, Firefox, WebKit ; E2E_NAVIGATEURS restreint) :
# client/playwright.application.config.js.
# Toutes les suites sont toujours exécutées ; code de sortie 0 seulement si toutes réussissent.
set -uo pipefail
cd "$(dirname "$0")/.."

code=0
for module in server client; do
  echo "=== $module : tests Vitest ==="
  (cd "$module" && npm test) || code=1
done

echo "=== client : application installable et hors connexion (Playwright) ==="
(cd client && npm run test:application) || code=1

if [ "$code" = 0 ]; then
  echo "Suite Vitest : tous les tests passent."
else
  echo "Suite Vitest : au moins un test échoue." >&2
fi
exit "$code"
