# Construit depuis la racine du dépôt (contexte « . ») : l'interface importe le référentiel commun partage/.
# Étape 1 : build de l'interface React
FROM node:22.24.0-alpine3.25 AS build
WORKDIR /app/client
COPY client/package.json client/package-lock.json ./
RUN npm ci
COPY partage /app/partage
COPY client ./
ARG BASE_HREF=/
ENV BASE_HREF=${BASE_HREF}
RUN npm run build

# Étape 2 : service web (nginx) sur le port 8080, relais /api vers le serveur
FROM nginx:1.27-alpine
# nginx.conf est un modèle : l'image nginx y substitue API_HOTE/API_PORT/API_RESOLVEUR au démarrage
# et écrit le résultat dans /etc/nginx/conf.d/default.conf. API_RESOLVEUR = DNS interne de Docker (réseaux Compose).
ENV API_HOTE=api \
    API_PORT=3000 \
    API_RESOLVEUR=127.0.0.11 \
    NGINX_ENVSUBST_FILTER=^API_
COPY client/nginx.conf /etc/nginx/templates/default.conf.template
COPY --from=build /app/client/dist /usr/share/nginx/html
EXPOSE 8080
