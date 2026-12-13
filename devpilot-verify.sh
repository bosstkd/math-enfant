#!/usr/bin/env bash
# Compile le projet et lance tous les tests automatisés (sans Docker).
set -euo pipefail
cd "$(dirname "$0")"

for module in server client; do
  echo "=== $module : installation ==="
  (cd "$module" && npm ci --no-audit --no-fund)
  echo "=== $module : tests ==="
  (cd "$module" && npm test)
done

echo "=== client : build (BASE_HREF=/test/les-maths-en-jouant/) ==="
(cd client && BASE_HREF=/test/les-maths-en-jouant/ npm run build)
grep -q '/test/les-maths-en-jouant/assets/' client/dist/index.html

echo "=== Vérification OK ==="
