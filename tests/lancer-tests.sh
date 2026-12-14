#!/usr/bin/env bash
# Lance toute la suite Vitest dans le conteneur « tests » (docker-compose.test.yml) : server/ puis client/.
# Les deux suites sont toujours exécutées ; code de sortie 0 seulement si toutes deux réussissent.
set -uo pipefail
cd "$(dirname "$0")/.."

code=0
for module in server client; do
  echo "=== $module : tests Vitest ==="
  (cd "$module" && npm test) || code=1
done

if [ "$code" = 0 ]; then
  echo "Suite Vitest : tous les tests passent."
else
  echo "Suite Vitest : au moins un test échoue." >&2
fi
exit "$code"
