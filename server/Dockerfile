# Construit depuis la racine du dépôt (contexte « . ») : le serveur importe le référentiel commun partage/.
# Étape 1 : dépendances de production
FROM node:22.24.0-alpine3.25 AS deps
WORKDIR /app/server
COPY server/package.json server/package-lock.json ./
RUN npm ci --omit=dev

# Étape 2 : image d'exécution (/app/server/src importe ../../partage → /app/partage)
FROM node:22.24.0-alpine3.25
ENV NODE_ENV=production
WORKDIR /app/server
COPY --from=deps /app/server/node_modules ./node_modules
COPY server/package.json ./
COPY server/src ./src
COPY partage /app/partage
USER node
EXPOSE 3000
CMD ["node", "src/index.js"]
