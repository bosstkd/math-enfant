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
| `scripts/` | Exploitation : activation de l'authentification MongoDB, vérification d'un clone frais, protection de `main` |
| `.githooks/` | Hook Git `pre-push` (refuse le `push --force` sur `main`) |

## Variables d'environnement

Toutes les variables sont listées et commentées dans le fichier modèle `.env.example` à la racine. Pour les personnaliser, copiez-le en `.env` (ce fichier est ignoré par Git) ; Docker Compose le lit automatiquement.

```bash
cp .env.example .env
```

| Variable | Où | Rôle | Défaut |
| --- | --- | --- | --- |
| `PORT` | serveur, Compose (`api` et relais nginx de `web`) | Port d'écoute de l'API ; sous Compose, nginx relaie `/api/` vers ce même port | `3000` |
| `MONGODB_URI` | serveur | Adresse de la base MongoDB (ex. `mongodb://mongo:27017/maths-en-jouant`) | hors Compose : aucune, l'API démarre sans base ; avec Compose : `mongodb://mongo:27017/maths-en-jouant` |
| `BASE_HREF` | build du client | Préfixe d'URL sous lequel l'interface est publiée (ex. `/test/les-maths-en-jouant/`) | `/` |
| `MONGO_INITDB_ROOT_USERNAME` | Compose (`mongo` et `api`) | Compte administrateur MongoDB ; l'API l'utilise pour se connecter | vide (pas d'authentification) |
| `MONGO_INITDB_ROOT_PASSWORD` | Compose (`mongo` et `api`) | Mot de passe de ce compte | vide (pas d'authentification) |
| `MONGO_AUTH_OBLIGATOIRE` | Compose (`api`) | `1` = l'API refuse de démarrer si la base est configurée sans identifiants (production) | `0` |

### Authentification MongoDB

Par défaut, MongoDB n'exige pas d'authentification : c'est un choix volontaire (aucun mot de passe dans le dépôt, base joignable uniquement depuis le réseau interne de Docker Compose, aucun port publié) ; l'API le rappelle au démarrage par un avertissement. En production, activez-la :

1. Générez un mot de passe aléatoire (`openssl rand -hex 24`) et renseignez `MONGO_INITDB_ROOT_USERNAME` et `MONGO_INITDB_ROOT_PASSWORD` dans `.env`. Inutile de modifier `MONGODB_URI` : l'API ajoute elle-même ces identifiants à la chaîne de connexion (avec `authSource=admin`) et indique au démarrage « authentification active ».
2. **Nouvelle base** (premier démarrage, volume vide) : `docker compose up -d` suffit, le compte est créé à l'initialisation.
3. **Base existante** (créée sans authentification) : lancez `./scripts/activer-auth-mongo.sh` (ajoutez `-f docker-compose.devpilot.yml` pour l'environnement de test). Le script redémarre MongoDB avec authentification, crée le compte depuis l'intérieur du conteneur (les identifiants ne passent jamais en ligne de commande), puis redémarre l'API. Les données sont conservées. Relancer le script avec les mêmes identifiants est sans effet.
4. Renseignez `MONGO_AUTH_OBLIGATOIRE=1` dans `.env` : si les identifiants venaient à manquer (fichier `.env` incomplet, oubli lors d'un redéploiement), l'API refuse de démarrer avec le message « MONGO_AUTH_OBLIGATOIRE=1 : MongoDB sans authentification refusé » au lieu d'utiliser une base ouverte.

Changer ensuite de mot de passe se fait dans MongoDB (`db.changeUserPassword`) puis dans `.env`, suivi de `docker compose up -d`.

## Secrets et publication du code

- Aucun mot de passe, jeton ni chaîne de connexion avec identifiants n'est écrit dans le dépôt : le code lit `process.env` (serveur) et la configuration Vite (client) ; les fichiers Compose utilisent des variables `${VAR}`.
- Le fichier `.gitignore` exclut les dépendances (`node_modules/`), les résultats de build (`dist/`, `build/`, `coverage/`), les fichiers `.env` et `.env.*` (sauf `.env.example`) et les dossiers de données locales MongoDB (`/data/`, `/mongo-data/`, à la racine uniquement). Le fichier `.dockerignore` (racine) exclut aussi des images les `.env`, les dépendances, les builds et `.git`.
- Les données MongoDB sont stockées dans le volume Docker nommé `donnees-mongo`, jamais dans un dossier du dépôt.
- Contrôle : `gitleaks detect --no-git --source .` (fichiers) et `gitleaks detect --source .` (historique Git) ne doivent remonter aucun secret. Ils sont lancés par la CI GitHub Actions et par `./devpilot-verify.sh` si `gitleaks` est installé ; le test `server/test/secrets.test.js` vérifie en plus ces règles à chaque exécution des tests.
- Si un vrai secret est découvert (dans un fichier ou dans l'historique), prévenez l'équipe : il doit être considéré comme compromis, révoqué et remplacé par un nouveau ; le retirer du dépôt ne suffit pas.

## Dépôt de référence sur GitHub

- Dépôt : `https://github.com/bosstkd/math-enfant.git`, branche par défaut `main` (version de référence partagée). Le remote local s'appelle `origin`.
- Authentification : jeton d'accès personnel GitHub saisi au moment du `git push` et conservé par le gestionnaire d'identifiants (`git config --global credential.helper store` ou le gestionnaire du système). Ne mettez jamais le jeton dans l'URL du remote ni dans un fichier du projet.
- Envoi : `git pull --rebase origin main` pour intégrer les commits distants, puis `git push origin main`. Jamais de `git push --force` sur `main`.
- Protection de `main` sur GitHub : un administrateur du dépôt lance une fois `./scripts/proteger-branche-main.sh` (GitHub CLI `gh` authentifié). GitHub refuse alors tout `push --force` et toute suppression de `main`, administrateurs compris ; les envois normaux restent possibles. Le script relit la protection et échoue si elle n'est pas complète. Tant que ce n'est pas fait, chaque envoi sur `main` affiche un avertissement « Protection de main » dans le résumé de la CI (job `protection-main`, qui lance `./scripts/proteger-branche-main.sh --verifier` en lecture seule ; `PROTECTION_OBLIGATOIRE=1` le transforme en échec).
- Garde-fou local (chaque clone) : le hook `pre-push` (`.githooks/`) refuse avant envoi toute réécriture ou suppression de `main`. Il est activé automatiquement par `npm ci` / `npm install` dans `client/` ou `server/` (script `prepare` : `git config core.hooksPath .githooks`, sauf si `core.hooksPath` est déjà réglé, sans effet hors dépôt Git) ; à la main : `git config core.hooksPath .githooks`.
- Avant chaque envoi : `git status` et `git ls-files` ne doivent montrer ni `.env`, ni `node_modules/`, ni `dist/`, ni données MongoDB ; `gitleaks detect --source .` ne doit rien remonter.
- Le test `server/test/publication.test.js` vérifie à chaque exécution des tests : présence de tout le projet dans les fichiers suivis (client, serveur, Compose, CI, docs, `README.md`, `.gitignore`, `.env.example`), absence de fichiers locaux, aucun fichier suivi exclu par une règle `.gitignore` trop large, URL des remotes sans identifiants, `origin` pointant vers le dépôt du projet. Il est ignoré si le projet n'est pas un dépôt Git (archive).
- Vérification d'un clone frais : `./scripts/verifier-clone-docker.sh` rejoue le déroulé du `README.md` dans un dossier temporaire (`git clone`, `cp .env.example .env`, `docker compose up --build`), attend l'accueil sur `http://localhost:8080`, vérifie le script de l'interface et `/api/sante` (base connectée), puis supprime conteneurs et volumes. Sans argument, il clone le dépôt GitHub ; avec un chemin, il clone ce dépôt local. La CI l'exécute à chaque envoi (job `clone-docker`).

## Démarrage en développement

```bash
cd server && npm ci && npm start      # API sur http://localhost:3000
cd client && npm ci && npm run dev    # Interface sur http://localhost:5173
```

Le serveur de développement du client relaie `/api` vers `http://localhost:3000` (ou le port indiqué par `PORT`).

## Tests

```bash
./devpilot-verify.sh
```

Ce script prépare MongoDB pour les tests d'intégration, installe les dépendances, lance tous les tests (Vitest) du serveur et du client, construit le client avec le préfixe `/test/les-maths-en-jouant/`, puis lance les tests dans de vrais navigateurs (Chromium, Firefox, WebKit) et, si le démon Docker est joignable, construit et vérifie l'environnement `docker-compose.devpilot.yml`. Il s'arrête en erreur au moindre échec. Le même contrôle est exécuté par GitHub Actions (`.github/workflows/ci.yml`) à chaque envoi de code, avec en plus la vérification d'un clone frais sous Docker, celle de l'environnement `docker-compose.devpilot.yml` et la recherche de secrets.

### Tests dans de vrais navigateurs

Les tests Playwright (`client/e2e/*.e2e.js`) ouvrent l'interface dans **trois moteurs** : Chromium (Chrome, Android), Firefox et WebKit (moteur de Safari, utilisé par tous les navigateurs des iPhone et iPad). Pour chacun, aux largeurs 360 px (téléphone) et 768 px (tablette), sous le préfixe `/test/les-maths-en-jouant/` (`vite build` puis `vite preview` sur le port 4173), ils **mesurent** la taille de chaque bouton (au moins 64 × 64 px, 48 px pour le bouton discret « Parents ») et l'absence de défilement horizontal sur chaque écran, vérifient au niveau 3 que l'illustration d'une correction reste compacte (24 éléments au plus, moins de 60 % de la hauteur d'écran), et jouent un parcours complet : correction affichée, passage au niveau 2, série envoyée à l'API (simulée).

```bash
cd client && npx playwright install --with-deps chromium firefox webkit && npm run test:e2e
# un seul moteur :
E2E_NAVIGATEURS=webkit npm run test:e2e
```

Sans droits administrateur, `./scripts/preparer-navigateur.sh <chromium|firefox|webkit>` prépare un navigateur :

1. il télécharge le navigateur s'il manque ;
2. si des bibliothèques système manquent et que `sudo` fonctionne sans mot de passe, il les installe (`playwright install-deps`) ;
3. sinon, sur Debian ou Ubuntu (x64 ou arm64), il télécharge les paquets que Playwright déclare nécessaires pour ce navigateur et cette version de la distribution, ainsi que leurs dépendances absentes du système (`scripts/paquets-navigateur.mjs`), et les extrait dans un cache utilisateur (`~/.cache/maths-en-jouant/libs-navigateurs`, modifiable par `MATHS_CACHE_LIBS`). Les paquets déjà téléchargés sont réutilisés ; un téléchargement interrompu est repris.

Il affiche des lignes `export` à évaluer (`eval "$(./scripts/preparer-navigateur.sh webkit)"`).

| Variable | Rôle |
| --- | --- |
| `E2E_NAVIGATEURS` | moteurs testés, séparés par des virgules (défaut : `chromium,firefox,webkit`) |
| `E2E_OBLIGATOIRE` | `1` : `devpilot-verify.sh` échoue si un navigateur ne peut pas être lancé (sinon il est sauté avec un avertissement ; la CI teste toujours les trois) |
| `MIROIR_PAQUETS` | miroir Debian/Ubuntu à utiliser (réseau d'entreprise, miroir local) |
| `MATHS_CACHE_LIBS` | dossier du cache des bibliothèques extraites |

### Tests d'intégration MongoDB

`server/test/mongo.integration.test.js` exerce le dépôt MongoDB et l'API sur une vraie base (index uniques, niveau écrit en une seule opération atomique et identique au dépôt en mémoire, envois simultanés, cumul, séries en double par numéro, date de jeu, clé du profil, réglages protégés par clé).

| Variable | Rôle |
| --- | --- |
| `MONGODB_URI_TEST` | base à utiliser (la CI fournit un service `mongo:8`) ; la base de test créée est supprimée à la fin |
| `MONGO_OBLIGATOIRE` | `1` : échec si MongoDB ne peut pas être lancé (sinon tests sautés avec avertissement) |
| `MONGO_VERSION_OBLIGATOIRE` | `1` : échec si la version majeure testée n'est pas celle de la production (image `mongo:8` de `docker-compose.devpilot.yml`) ; activé en CI |
| `MONGOMS_VERSION`, `MONGOMS_DISTRO` | version du `mongod` temporaire (lus par mongodb-memory-server) |

Sans `MONGODB_URI_TEST`, un `mongod` temporaire est téléchargé une fois (`~/.cache/mongodb-binaries`) et lancé par `mongodb-memory-server-core`. `./scripts/preparer-mongodb.sh` (appelé par `devpilot-verify.sh`) gère les processeurs sans instructions AVX, où MongoDB 5 et plus ne démarre pas : il choisit MongoDB 4.4 (version de **compatibilité**, signalée par un avertissement : la version de production, 8, y est impossible ; elle reste vérifiée par la CI avec `MONGO_VERSION_OBLIGATOIRE=1`) et extrait sans sudo la bibliothèque `libssl1.1` dans `~/.cache/maths-en-jouant/libs-mongodb` (modifiable par `MATHS_CACHE_LIBS_MONGO`). Avec AVX, le `mongod` par défaut de mongodb-memory-server est de la même version majeure que la production (testé). Le script affiche des lignes `export` à évaluer :

```bash
eval "$(./scripts/preparer-mongodb.sh)" && (cd server && npm test)
```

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
- `api` : serveur Node.js sur le port `PORT` (3000 par défaut) ; le relais nginx suit automatiquement cette valeur ;
- `mongo` : base MongoDB 8, données dans le volume nommé `donnees-mongo`.

Le démarrage est ordonné par des contrôles de santé (`healthcheck`) : `api` attend que `mongo` réponde au `ping`, puis `web` attend que `api` soit prête (`node src/verifierSante.js` : `/api/sante` répond avec la base connectée — ou l'API seule si `MONGODB_URI` est vide). `docker compose ps` affiche l'état `healthy` de chaque service ; `docker compose up -d --wait` rend la main une fois tout prêt. Si la base est absente au démarrage (ou s'arrête avant la première connexion), l'API **réessaie sans limite**, avec une attente croissante (1 s, 2 s, 4 s… jusqu'à 30 s) : elle reste « non prête » (`503`, contrôle de santé en échec) puis le redevient d'elle-même dès que MongoDB répond, sans redémarrage manuel. Une fois connectée, le pilote MongoDB rétablit seul la connexion après une coupure.

## Déploiement sous un préfixe d'URL

Les deux images (`client/Dockerfile`, `server/Dockerfile`) sont construites depuis la **racine du dépôt** (contexte `.`) : elles embarquent le référentiel commun `partage/`. Pour construire une image à la main : `docker build -f server/Dockerfile .` (depuis la racine).

Le fichier `docker-compose.devpilot.yml` construit l'interface avec `BASE_HREF=/test/les-maths-en-jouant/`. Le proxy placé devant doit retirer ce préfixe avant de transmettre les requêtes au service `web` (port 8080). Pour un autre préfixe, modifiez l'argument de build `BASE_HREF`.

### Vérifier l'environnement DevPilot

```bash
./scripts/verifier-compose-devpilot.sh
```

Ce script valide `docker-compose.devpilot.yml`, construit les images, démarre les services et attend qu'ils soient sains (`--wait`), puis vérifie de l'intérieur du réseau Compose (aucun port publié) : l'accueil, le script de l'interface référencé sous `/test/les-maths-en-jouant/`, la configuration nginx réellement générée par l'image (`proxy_pass http://api:3000;`, `$host` intact), `/api/sante` via nginx (base connectée) et l'écriture puis la relecture d'une progression dans MongoDB. Il arrête ensuite MongoDB, redémarre l'API, vérifie qu'elle réessaie puis redevient prête seule quand la base revient ; enfin il active l'authentification sur cette base existante avec `scripts/activer-auth-mongo.sh` (identifiants aléatoires générés pour l'occasion, jamais affichés), vérifie que MongoDB refuse les requêtes sans identifiants et relit la progression. Conteneurs et volumes sont supprimés à la fin.

La CI l'exécute à chaque envoi (job `compose-devpilot`), et `devpilot-verify.sh` le lance aussi dès que le démon Docker est joignable (`DOCKER_VERIFICATION=0` : étape désactivée ; `DOCKER_OBLIGATOIRE=1` : échec si Docker manque). Nécessite Docker Compose 2.17 ou plus récent.

## Sauvegarde

Les données (collections `progressions` : niveau, dernière série et cumul des réponses par profil anonyme et par opération ; `reglages` : opérations actives choisies par le parent ; `albums` : autocollants obtenus par profil anonyme) sont stockées dans le volume `donnees-mongo`. Pour une sauvegarde :

```bash
docker compose exec mongo mongodump --archive > sauvegarde.archive
```

Pour restaurer :

```bash
docker compose exec -T mongo mongorestore --archive < sauvegarde.archive
```
