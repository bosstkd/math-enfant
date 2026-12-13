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

Toutes les variables sont listées et commentées dans le fichier modèle `.env.example` à la racine. Pour les personnaliser, copiez-le en `.env` (ce fichier est ignoré par Git) ; Docker Compose le lit automatiquement.

```bash
cp .env.example .env
```

| Variable | Où | Rôle | Défaut |
| --- | --- | --- | --- |
| `PORT` | serveur | Port d'écoute de l'API | `3000` |
| `MONGODB_URI` | serveur | Adresse de la base MongoDB (ex. `mongodb://mongo:27017/maths-en-jouant`) | hors Compose : aucune, l'API démarre sans base ; avec Compose : `mongodb://mongo:27017/maths-en-jouant` |
| `BASE_HREF` | build du client | Préfixe d'URL sous lequel l'interface est publiée (ex. `/test/les-maths-en-jouant/`) | `/` |
| `MONGO_INITDB_ROOT_USERNAME` | Compose (`mongo`) | Compte administrateur MongoDB créé au premier démarrage | vide (pas d'authentification) |
| `MONGO_INITDB_ROOT_PASSWORD` | Compose (`mongo`) | Mot de passe de ce compte | vide (pas d'authentification) |

Par défaut, MongoDB n'exige pas d'authentification : il n'est joignable que depuis le réseau interne de Docker Compose (aucun port publié). Pour activer l'authentification, renseignez les deux variables `MONGO_INITDB_ROOT_*` **avant le premier démarrage** (elles ne sont lues qu'à la création de la base) et reportez-les dans `MONGODB_URI`, par exemple `mongodb://<utilisateur>:<mot-de-passe>@mongo:27017/maths-en-jouant?authSource=admin`. Générez un mot de passe aléatoire (`openssl rand -hex 24`).

## Secrets et publication du code

- Aucun mot de passe, jeton ni chaîne de connexion avec identifiants n'est écrit dans le dépôt : le code lit `process.env` (serveur) et la configuration Vite (client) ; les fichiers Compose utilisent des variables `${VAR}`.
- Le fichier `.gitignore` exclut les dépendances (`node_modules/`), les résultats de build (`dist/`, `build/`, `coverage/`), les fichiers `.env` et `.env.*` (sauf `.env.example`) et les dossiers de données locales MongoDB (`/data/`, `/mongo-data/`, à la racine uniquement). Les fichiers `.dockerignore` excluent aussi les `.env` des images.
- Les données MongoDB sont stockées dans le volume Docker nommé `donnees-mongo`, jamais dans un dossier du dépôt.
- Contrôle : `gitleaks detect --no-git --source .` (fichiers) et `gitleaks detect --source .` (historique Git) ne doivent remonter aucun secret. Ils sont lancés par la CI GitHub Actions et par `./devpilot-verify.sh` si `gitleaks` est installé ; le test `server/test/secrets.test.js` vérifie en plus ces règles à chaque exécution des tests.
- Si un vrai secret est découvert (dans un fichier ou dans l'historique), prévenez l'équipe : il doit être considéré comme compromis, révoqué et remplacé par un nouveau ; le retirer du dépôt ne suffit pas.

## Dépôt de référence sur GitHub

- Dépôt : `https://github.com/bosstkd/math-enfant.git`, branche par défaut `main` (version de référence partagée). Le remote local s'appelle `origin`.
- Authentification : jeton d'accès personnel GitHub saisi au moment du `git push` et conservé par le gestionnaire d'identifiants (`git config --global credential.helper store` ou le gestionnaire du système). Ne mettez jamais le jeton dans l'URL du remote ni dans un fichier du projet.
- Envoi : `git pull --rebase origin main` pour intégrer les commits distants, puis `git push origin main`. Jamais de `git push --force` sur `main`.
- Avant chaque envoi : `git status` et `git ls-files` ne doivent montrer ni `.env`, ni `node_modules/`, ni `dist/`, ni données MongoDB ; `gitleaks detect --source .` ne doit rien remonter.
- Le test `server/test/publication.test.js` vérifie à chaque exécution des tests : présence de tout le projet dans les fichiers suivis (client, serveur, Compose, CI, docs, `README.md`, `.gitignore`, `.env.example`), absence de fichiers locaux, aucun fichier suivi exclu par une règle `.gitignore` trop large, URL des remotes sans identifiants, `origin` pointant vers le dépôt du projet. Il est ignoré si le projet n'est pas un dépôt Git (archive).
- Vérification d'un clone frais : suivez la section « Démarrage avec Docker Compose » dans un dossier vide ; l'accueil doit s'afficher sur `http://localhost:8080`.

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

À partir d'un clone du dépôt (même procédure que dans le `README.md` racine) :

```bash
git clone https://github.com/bosstkd/math-enfant.git
cd math-enfant
cp .env.example .env
docker compose up --build
```

Ne publiez jamais le fichier `.env`.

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
