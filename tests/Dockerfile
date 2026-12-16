# Image des tests (service « tests » de docker-compose.test.yml) : toute la suite Vitest (server/ puis client/), puis
# les tests navigateur de l'application installable (Playwright, Chromium : client/e2e/application.pwa.js) et du hors
# connexion (Chromium, Firefox, WebKit : client/e2e/horsConnexion.pwa.js).
# Construite depuis la racine du dépôt (contexte « . ») : les tests relisent tout le projet (Compose, docs/,
# scripts/, partage/…). Debian (et non alpine) : bash et git sont nécessaires aux tests des scripts.
FROM node:22.24.0-bookworm-slim AS dependances
RUN apt-get update \
  && apt-get install -y --no-install-recommends git ca-certificates \
  && rm -rf /var/lib/apt/lists/*
WORKDIR /app
# Dépendances installées d'après les package-lock.json (npm ci), avant le code pour profiter du cache.
COPY server/package.json server/package-lock.json server/
COPY client/package.json client/package-lock.json client/
RUN cd server && npm ci --no-audit --no-fund \
  && cd ../client && npm ci --no-audit --no-fund
# Chromium, Firefox et WebKit (versions de Playwright du package-lock) et leurs bibliothèques système : application
# installable (Chromium) et hors connexion (trois moteurs). Installés à la construction de l'image (réseau) ; les tests
# tournent ensuite sur le réseau interne, sans Internet.
RUN cd client && npm exec -- playwright install-deps chromium firefox webkit
RUN cd client && npm exec -- playwright install chromium firefox webkit

FROM dependances
# Copie du dépôt (sans .git, .env, node_modules ni dist : voir .dockerignore racine).
COPY . .
ENV CI=1
CMD ["bash", "tests/lancer-tests.sh"]
