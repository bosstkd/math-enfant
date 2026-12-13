# Installation

## Prérequis

- Pour le développement : Node.js 22 et npm.
- Pour le déploiement : Docker et Docker Compose.

## Organisation

| Dossier | Contenu |
| --- | --- |
| `client/` | Interface React (servie par nginx en production) |
| `server/` | API Node.js / Express |
| `docs/` | Documentation |

## Variables d'environnement

| Variable | Où | Rôle | Défaut |
| --- | --- | --- | --- |
| `PORT` | serveur | Port d'écoute de l'API | `3000` |
| `MONGODB_URI` | serveur | Adresse de la base MongoDB (ex. `mongodb://mongo:27017/maths-en-jouant`) | aucune : l'API démarre sans base |
| `BASE_HREF` | build du client | Préfixe d'URL sous lequel l'interface est publiée (ex. `/test/les-maths-en-jouant/`) | `/` |

Aucun secret n'est nécessaire à ce stade. Ne placez jamais de mot de passe dans le dépôt : utilisez un fichier `.env` local (ignoré par Git) ou les secrets de la plateforme d'hébergement.

## Démarrage en développement

```bash
cd server && npm ci && npm start      # API sur http://localhost:3000
cd client && npm ci && npm run dev    # Interface sur http://localhost:5173
```

Le serveur de développement du client relaie `/api` vers `http://localhost:3000`.

## Tests

```bash
./devpilot-verify.sh
```

Ce script installe les dépendances, lance tous les tests (Vitest) du serveur et du client, puis construit le client avec le préfixe `/test/les-maths-en-jouant/`. Il s'arrête en erreur au moindre échec. Le même contrôle est exécuté par GitHub Actions (`.github/workflows/ci.yml`) à chaque envoi de code.

## Démarrage avec Docker Compose

```bash
docker compose up --build
```

L'application est alors disponible sur `http://localhost:8080`. Trois services sont lancés :

- `web` : nginx sur le port 8080, sert l'interface et relaie `/api/` vers `api` ;
- `api` : serveur Node.js sur le port 3000 ;
- `mongo` : base MongoDB 7, données dans le volume nommé `donnees-mongo`.

## Déploiement sous un préfixe d'URL

Le fichier `docker-compose.devpilot.yml` construit l'interface avec `BASE_HREF=/test/les-maths-en-jouant/`. Le proxy placé devant doit retirer ce préfixe avant de transmettre les requêtes au service `web` (port 8080). Pour un autre préfixe, modifiez l'argument de build `BASE_HREF`.

## Sauvegarde

Les données (collections `progressions` : niveau, dernière série et cumul des réponses par profil anonyme et par opération ; `reglages` : opérations actives choisies par le parent) sont stockées dans le volume `donnees-mongo`. Pour une sauvegarde :

```bash
docker compose exec mongo mongodump --archive > sauvegarde.archive
```

Pour restaurer :

```bash
docker compose exec -T mongo mongorestore --archive < sauvegarde.archive
```
