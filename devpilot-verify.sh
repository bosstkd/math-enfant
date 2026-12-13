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

echo "=== client : tests dans un vrai navigateur (Playwright/Chromium, 360 et 768 px) ==="
# Chromium est préparé sans sudo (bibliothèques manquantes extraites dans un cache utilisateur).
# Navigateur impossible à lancer ici : tests sautés avec avertissement (toujours exécutés par la CI).
# E2E_OBLIGATOIRE=1 transforme ce saut en échec.
if libs=$(./scripts/preparer-chromium.sh); then
  (cd client && LD_LIBRARY_PATH="${libs}${LD_LIBRARY_PATH:+:$LD_LIBRARY_PATH}" npm run test:e2e)
elif [ "${E2E_OBLIGATOIRE:-0}" = 1 ]; then
  echo "ÉCHEC : Chromium indisponible et E2E_OBLIGATOIRE=1" >&2
  exit 1
else
  echo "AVERTISSEMENT : Chromium indisponible ici, tests navigateur sautés (exécutés par la CI)." >&2
fi

echo "=== Recherche de secrets (gitleaks) ==="
if command -v gitleaks >/dev/null 2>&1; then
  gitleaks detect --no-git --source . --redact --no-banner
  gitleaks detect --source . --redact --no-banner
else
  echo "gitleaks absent : contrôle ignoré ici (exécuté par la CI ; le test server/test/secrets.test.js couvre les motifs courants)."
fi

echo "=== Vérification OK ==="
