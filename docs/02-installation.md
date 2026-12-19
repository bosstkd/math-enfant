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
| `APP_PORT` | `docker-compose.yml` (`web`), `./demarrer-app.sh` | Port de l'hôte où l'application est publiée (`http://localhost:<APP_PORT>`) ; vérifié libre par `./demarrer-app.sh`, à changer si le script le signale occupé | `8080` (vide = `PORT_FRONT`) |
| `PORT_FRONT` | `docker-compose.yml` (`web`) | Ancien nom du port de l'interface, lu seulement si `APP_PORT` est vide | `8080` |
| `PORT_SERVEUR` | `docker-compose.yml` (`api`) | Port de l'hôte où l'API est publiée directement (elle reste aussi relayée sous `/api/` par `web`) | `3000` |
| `MONGODB_URI` | serveur | Adresse de la base MongoDB (ex. `mongodb://mongo:27017/maths-en-jouant`) | hors Compose : aucune, l'API démarre sans base ; avec Compose : `mongodb://mongo:27017/maths-en-jouant` |
| `BASE_HREF` | build du client | Préfixe d'URL sous lequel l'interface est publiée (ex. `/test/les-maths-en-jouant/`) | `/` |
| `MONGO_INITDB_ROOT_USERNAME` | Compose (`mongo` et `api`) | Compte administrateur MongoDB ; l'API l'utilise pour se connecter | `maths-en-jouant` |
| `MONGO_INITDB_ROOT_PASSWORD` | Compose (`mongo` et `api`) | Mot de passe de ce compte ; renseigné, il remplace le mot de passe généré | vide (mot de passe généré) |
| `MONGO_INITDB_ROOT_PASSWORD_FILE` | serveur (Compose : `/secrets/mongo-motdepasse`) | Fichier lu par l'API quand `MONGO_INITDB_ROOT_PASSWORD` est vide | fixé par Compose |
| `MONGO_AUTH_OBLIGATOIRE` | serveur, Compose (`api`) | `1` = l'API refuse de démarrer si la base est configurée sans identifiants | Compose : `1` ; hors Compose : `0` |
| `INSTANCES_API` | serveur, Compose (`api`) | Nombre d'instances de l'API derrière le même relais : tant que MongoDB est absent ou en panne, chaque instance compte les requêtes seule, avec la limite divisée par ce nombre (total inchangé) | `1` |
| `SESSION_SECRET` | serveur, Compose (`api`) | Secret de signature des cookies de session du compte parent, **obligatoire** (au moins 32 caractères aléatoires, ex. `openssl rand -hex 32`) : sans lui (ni `SESSION_SECRET_FILE`), l'API refuse de démarrer. La valeur de `.env.example` est fictive : sous Compose le secret généré la remplace, hors Compose l'API l'accepte avec un avertissement | Compose : généré au premier démarrage (`/secrets/session-secret`) ; hors Compose : aucun (refus) |
| `SESSION_SECRET_FILE` | serveur (Compose : `/secrets/session-secret`) | Fichier lu par l'API quand `SESSION_SECRET` est vide (ou fictif) ; généré par `mongo/demarrer-mongo.sh` dans le volume `secrets-mongo` | fixé par Compose |
| `SMTP_URL` | serveur, Compose (`api`) | Serveur d'envoi des e-mails « mot de passe oublié » (`smtp://serveur:587`, identifiants placés avant `@serveur`, `smtps://…` pour TLS direct). Valeur sensible : seulement dans `.env`, jamais versionnée. Vide : aucun e-mail ne part, le message (avec son lien) est écrit dans le journal de l'API (développement seulement : refusé avec `MISE_EN_PRODUCTION=1`) ; valeur autre que `smtp://…`/`smtps://…` : l'API refuse de démarrer | vide |
| `EMAIL_EXPEDITEUR` | serveur, Compose (`api`) | Adresse « De » de ces e-mails | `Les Maths en Jouant <ne-pas-repondre@localhost>` |
| `URL_APPLICATION` | serveur, Compose (`api`) | Adresse publique de l'interface, terminée par `/` (préfixe compris, ex. `https://exemple.fr/test/les-maths-en-jouant/`) : base du lien envoyé (`<URL_APPLICATION>parent?reinitialisation=…`) ; jamais déduite de la requête | `http://localhost:8080/` |
| `MISE_EN_PRODUCTION` | serveur | `1` sur un déploiement de production : l'API refuse de démarrer (code 1) si le serveur MongoDB est d'une branche en fin de vie (4.4.29 aujourd'hui, voir `05-dette-technique.md`) ; refuse aussi de démarrer sans `SMTP_URL` (sinon les liens « mot de passe oublié » seraient écrits dans le journal) ; vide : simple avertissement à chaque connexion. Jamais fixée par les fichiers Compose du dépôt | vide |

### Authentification MongoDB

L'authentification MongoDB est **active par défaut**, sans rien configurer et sans aucun mot de passe dans le dépôt. Le service `mongo` utilise l'image du projet (`mongo/Dockerfile` : image officielle `mongo:4.4.29`, seule version MongoDB du dépôt, + script `mongo/demarrer-mongo.sh`) :

1. **Premier démarrage** : un mot de passe aléatoire (48 caractères hexadécimaux) est généré dans le volume nommé `secrets-mongo` (fichier `/secrets/mongo-motdepasse`), puis le compte administrateur `maths-en-jouant` est créé et MongoDB démarre avec `--auth`. L'API lit ce fichier (volume monté en lecture seule, absent du service `web`) et ajoute elle-même les identifiants à la chaîne de connexion (`authSource=admin`). Le mot de passe n'est jamais affiché ni passé en ligne de commande.
2. **Redémarrages** : le mot de passe du volume est réutilisé.
3. **Base existante créée sans authentification** (ancien déploiement) : au redémarrage de `mongo` (`docker compose up -d --build`), MongoDB démarre avec `--auth` et le compte est créé automatiquement depuis l'intérieur du conteneur (exception « localhost », possible tant qu'aucun compte n'existe). Les données sont conservées ; l'API se reconnecte seule.
4. `MONGO_AUTH_OBLIGATOIRE` vaut `1` sous Compose : si les identifiants venaient à manquer, l'API refuse de démarrer (« MONGO_AUTH_OBLIGATOIRE=1 : MongoDB sans authentification refusé ») au lieu d'utiliser une base ouverte.

Choisir son propre mot de passe : renseignez `MONGO_INITDB_ROOT_PASSWORD` (et éventuellement `MONGO_INITDB_ROOT_USERNAME`) dans `.env` **avant** le premier démarrage ; il prime sur le fichier généré. Pour une base où un compte existe déjà, changez d'abord le mot de passe dans MongoDB (`db.changeUserPassword`), puis dans `.env`, et relancez `docker compose up -d`.

**Données créées par une version plus récente** (par exemple la version 8 de MongoDB, utilisée auparavant) : MongoDB 4.4.29 refuse de les ouvrir et le service `mongo` ne démarre pas (journal : `docker compose logs mongo`). Purger le volume puis relancer : `docker compose down -v` puis `docker compose up --build` (environnement DevPilot : `docker compose -p les-maths-en-jouant -f docker-compose.devpilot.yml down -v`). Les progrès enregistrés côté serveur sont effacés, le navigateur garde sa copie locale.

Les volumes `donnees-mongo` et `secrets-mongo` (noms complets `maths-en-jouant-app_donnees-mongo` et `maths-en-jouant-app_secrets-mongo`) vont ensemble : supprimer `secrets-mongo` seul (sans `.env` renseigné) génère un nouveau mot de passe que la base existante refuse. Dans ce cas, renseignez l'ancien mot de passe dans `.env`, ou supprimez les deux volumes (`docker compose down -v`, données perdues).

### Secret de session du compte parent

Le compte parent (e-mail + mot de passe haché par bcrypt, coût 12) ouvre une session enregistrée dans MongoDB (collection `sessions`, expiration automatique à 30 jours par index TTL) ; le cookie de session est signé avec `SESSION_SECRET`. Sous Compose, rien à configurer : au premier démarrage, `mongo/demarrer-mongo.sh` génère aussi un secret aléatoire (64 caractères hexadécimaux) dans `/secrets/session-secret` du volume `secrets-mongo`, lu par l'API (`SESSION_SECRET_FILE`). Pour fournir le sien, renseignez `SESSION_SECRET` dans `.env`. Changer de secret ferme toutes les sessions ouvertes (les parents se reconnectent). Hors Compose (`npm start`), `SESSION_SECRET` est obligatoire : `SESSION_SECRET=$(openssl rand -hex 32) MONGODB_URI=… npm start`. 

### E-mails « mot de passe oublié »

Un parent qui a oublié son mot de passe reçoit par e-mail un lien valable 30 minutes, une seule fois (collection `reinitialisations`, index TTL ; seule l'empreinte du jeton est enregistrée). En production, renseignez dans `.env` le serveur d'envoi de votre messagerie (`SMTP_URL`, `EMAIL_EXPEDITEUR`) et l'adresse publique de l'interface (`URL_APPLICATION`), puis redémarrez l'API. Sans `SMTP_URL` (développement, environnement de test), l'API écrit au démarrage « SMTP_URL non défini … » et place chaque message, lien compris, dans son journal (`docker compose logs api`) : ne laissez pas ce mode sur une installation ouverte aux familles (avec `MISE_EN_PRODUCTION=1`, l'API refuse de démarrer sans `SMTP_URL`, et n'écrirait de toute façon jamais le lien dans son journal).

Au démarrage, l'API vérifie le serveur d'envoi (connexion et identifiants) : « Serveur d’envoi SMTP joignable (identifiants acceptés). » ou un avertissement dans son journal (jamais bloquant). Pour constater l'envoi réel jusqu'à une boîte de réception, lancez dans le conteneur de l'API :

```bash
docker compose exec api node src/essaiCourrier.js parent@exemple.fr
```

Pour garder la trace de cet essai (constat de mise en service), ajoutez `--constat` : les messages passent sur la sortie d'erreur et la sortie standard reçoit le constat en Markdown (statut CONFORME si le serveur accepte l'envoi, sinon NON CONFORME ; date ; protocole, hôte et port du serveur, jamais d'identifiant ; seul le domaine du destinataire), à versionner à la place de la fiche « EN ATTENTE » :

```bash
docker compose exec -T api node src/essaiCourrier.js --constat parent@exemple.fr > docs/preuves/courrier-exploitant.md
```

Un e-mail d'essai (sans lien) part vers l'adresse donnée ; codes de sortie 0 (accepté par le serveur, vérifiez la réception), 1 (serveur injoignable, identifiants ou destinataire refusés), 2 (adresse invalide, `SMTP_URL` absente ou illisible). La valeur de `SMTP_URL` n'est jamais affichée. En `smtps://`, le certificat du serveur doit être valide (un certificat auto-signé est refusé).

Hors Compose (développement : `npm start`), l'API accepte une base sans authentification (`MONGO_AUTH_OBLIGATOIRE` vaut `0` par défaut) et l'indique par un avertissement.

## Secrets et publication du code

- Aucun mot de passe, jeton ni chaîne de connexion avec identifiants n'est écrit dans le dépôt : le code lit `process.env` (serveur) et la configuration Vite (client) ; les fichiers Compose utilisent des variables `${VAR}`.
- Le fichier `.gitignore` exclut les dépendances (`node_modules/`), les résultats de build (`dist/`, `build/`, `coverage/`), les fichiers `.env` et `.env.*` (sauf `.env.example`) et les dossiers de données locales MongoDB (`/data/`, `/mongo-data/`, à la racine uniquement). Le fichier `.dockerignore` (racine) exclut aussi des images les `.env`, les dépendances, les builds et `.git`.
- Les données MongoDB sont stockées dans le volume Docker nommé `donnees-mongo` (`maths-en-jouant-app_donnees-mongo`), et le mot de passe MongoDB généré dans le volume `secrets-mongo`, jamais dans un dossier du dépôt.
- Contrôle : `bash scripts/gitleaks.sh` lance `gitleaks detect --no-git --source .` (fichiers) puis `gitleaks detect --source .` (historique Git **complet**, refusé sur un clone superficiel) ; aucun secret ne doit remonter (code 0). gitleaks est pris dans le `PATH`, sinon la version figée 8.30.1 est téléchargée une fois dans `~/.cache/maths-en-jouant/`. Le même script est lancé par la CI (job `secrets`, clone complet `fetch-depth: 0`) et par `./devpilot-verify.sh` (gitleaks impossible à obtenir hors ligne ou historique absent : avertissement, échec si `GITLEAKS_OBLIGATOIRE=1`). Codes : 0 aucun secret, 1 secret trouvé, 3 gitleaks indisponible, 4 historique absent ou incomplet. Le test `server/test/secrets.test.js` vérifie en plus ces règles à chaque exécution des tests.
- Règles : `.gitleaks.toml` (racine), passé explicitement par le script (`--config`) : règles par défaut de gitleaks, plus **une seule exception, indépendante des commits** : une valeur de la forme `valeur-fictive-<suffixe>` (minuscules, chiffres, tirets) placée dans `server/test/` ou `client/test/` n'est pas signalée (règle `generic-api-key`, chemin **et** valeur exigés). Un test qui a besoin d'une valeur ressemblant à un secret (mot de passe, jeton) emploie ce marqueur ; on n'ajoute jamais d'empreinte de commit (pas de `.gitleaksignore`). Cette exception ne vaut **que pour la règle `generic-api-key`** : une valeur fictive au format précis d'un jeton (jeton GitHub ou GitLab, clé AWS, jeton Slack, Stripe ou npm, JWT, clé privée) serait signalée par sa propre règle, même marquée ; un test qui en a besoin l'obtient de `server/test/jetonsFictifs.js` (`jetonFictif(regle)` / `exempleFictif(regle)`), qui le construit à l'exécution depuis l'expression de la règle — aucun jeton reconnu par **l'une des quelque 220 règles par défaut de gitleaks** n'est jamais écrit en littéral dans le dépôt, contrôlé sans gitleaks par `secrets.test.js` sur tous les fichiers texte. Ces règles sont la recopie exacte de la configuration embarquée dans gitleaks `VERSION_GITLEAKS` (`server/test/defaut.gitleaks.toml`, que gitleaks ignore par son nom), rejouées en JavaScript par `scripts/regles-gitleaks.mjs` (traduction des expressions Go, `\p{…}`, `(?U)` et `\Q…\E` compris, mots-clés, entropie, exceptions, décodage récursif base64/hex/percent sur 5 niveaux comme `--max-decode-depth`, commentaires `gitleaks:allow`, règle `generic-api-key` avec l'exception du marqueur lue dans `.gitleaks.toml`) : `secrets.test.js` refait ainsi le contrôle du job `secrets` sans binaire (un jeton encodé en base64 ou hex est trouvé par Vitest comme par gitleaks ; un commentaire `gitleaks:allow` n'y masque rien) et, si gitleaks est présent, compare ses résultats à ceux du binaire. Après une montée de version de gitleaks dans `scripts/gitleaks.sh`, régénérer ce fichier : `node scripts/regles-gitleaks.mjs <binaire gitleaks> <version>` (si le binaire est présent, `secrets.test.js` exige que le fichier soit identique à sa configuration et que gitleaks signale chaque exemple par sa propre règle). C'est aussi ce marqueur qui couvre le mot de passe fictif d'un ancien test de script resté dans l'historique (story #182). L'historique de `main` n'est jamais réécrit. `server/test/secrets.test.js` vérifie la configuration, l'absence de `.gitleaksignore`, que le marqueur n'apparaît que dans les dossiers de tests et, si gitleaks est présent sur le poste, son effet réel (valeur marquée ignorée dans un test, signalée ailleurs ; toute autre valeur signalée ; chaque jeton au format précis signalé par sa propre règle, même à côté du marqueur).
- Si un vrai secret est découvert (dans un fichier ou dans l'historique), prévenez l'équipe : il doit être considéré comme compromis, révoqué et remplacé par un nouveau ; le retirer du dépôt ne suffit pas.

## Dépôt de référence sur GitHub

- Dépôt : `https://github.com/bosstkd/math-enfant.git`, branche par défaut `main` (version de référence partagée). Le remote local s'appelle `origin`.
- Authentification : jeton d'accès personnel GitHub saisi au moment du `git push` et conservé par le gestionnaire d'identifiants (`git config --global credential.helper store` ou le gestionnaire du système). Ne mettez jamais le jeton dans l'URL du remote ni dans un fichier du projet.
- Envoi : `git pull --rebase origin main` pour intégrer les commits distants, puis `git push origin main`. Jamais de `git push --force` sur `main`.
- Protection de `main` sur GitHub (GitHub refuse alors tout `push --force` et toute suppression de `main`, administrateurs compris ; les envois normaux restent possibles) : appliquée **automatiquement par la CI** à chaque envoi sur `main` (job `protection-main`) dès que le secret de dépôt `PROTECTION_ADMIN_TOKEN` existe (jeton d'un administrateur avec le droit « Administration : écriture » sur le dépôt ; *Settings → Secrets and variables → Actions*). Le job contrôle la protection avec le jeton de la CI et, si elle manque, l'applique avec ce jeton puis la relit. Sans ce secret, un administrateur peut aussi lancer une fois `./scripts/proteger-branche-main.sh` (GitHub CLI `gh` authentifié). Tant que la protection manque, le job `protection-main` **échoue** (croix rouge « Protection de main » sur chaque envoi sur `main`).
- Garde de l'historique de `main`, **sans aucun secret** (job CI `historique-main`, `scripts/verifier-historique-main.sh`) : à chaque envoi sur `main`, l'ancien sommet doit rester dans l'historique. Après une réécriture (`push --force`) ou une suppression, le job échoue, sauvegarde l'ancien sommet sous une étiquette `sauvegarde-main-<date>-<commit>` sur GitHub, puis **restaure l'historique automatiquement**, sans `push --force` (donc avec le seul jeton de la CI) : réécriture → commit de fusion « Restauration de l'historique de main » (parents : nouveau sommet et ancien sommet, contenu du nouveau sommet) poussé en avance rapide, les commits écartés reviennent dans l'historique de `main` ; suppression → `main` recréée sur l'ancien sommet. Si `main` a bougé entre-temps, la restauration est refusée et signalée (l'étiquette reste). Avant une réécriture **voulue** (ex. retrait d'un secret de l'historique), un administrateur met la variable de dépôt `RESTAURATION_MAIN` à `0` (*Settings → Secrets and variables → Actions → Variables* ; ce n'est pas un secret) puis la remet à `1` ou la supprime.
- Garde-fou local (chaque clone) : le hook `pre-push` (`.githooks/`) refuse avant envoi toute réécriture ou suppression de `main`. Il est activé automatiquement par `npm ci` / `npm install` dans `client/` ou `server/` (script `prepare` : `git config core.hooksPath .githooks`, sauf si `core.hooksPath` est déjà réglé, sans effet hors dépôt Git) ; à la main : `git config core.hooksPath .githooks`.
- Constat de la CI sur `main` : après chaque run du workflow « CI » sur `main`, le workflow « Constat CI main » (`.github/workflows/constat-ci.yml`, lecture seule) lance `scripts/constater-ci-main.sh`, qui relit sur l'API GitHub les jobs `tests` (`./scripts/tests-conteneurs.sh`) et `secrets` (`scripts/gitleaks.sh`) de ce commit : tous deux au vert → coche verte et constat dans le résumé du run ; sinon croix rouge nommant le job en cause. À la main : `./scripts/constater-ci-main.sh` (dépôt déduit d'`origin`, lecture anonyme d'un dépôt public, ou `GH_TOKEN`). Codes : 0 vert, 1 job requis rouge/annulé/absent, 2 pas encore constatable (commit non poussé ou run en cours), 3 API injoignable. `./devpilot-verify.sh` l'affiche à titre informatif (échec si `CONSTAT_CI_OBLIGATOIRE=1`). Pour chaque job requis en échec, le constat relit aussi ses **annotations d'échec** (lisibles sans jeton, contrairement aux journaux des jobs) et les affiche comme causes : les scripts de la CI en émettent une par test Vitest en échec (`scripts/tests-conteneurs.sh`, « Test en échec : <fichier> > <test> ») et par service en panne, avec un extrait de son journal (`scripts/verifier-compose-devpilot.sh`). Une autre branche se constate de la même façon : `SHA_ATTENDU=<commit> ./scripts/constater-ci-main.sh <propriétaire/dépôt> <branche>`. Une story qui dépend de la CI de `main` (ex. #197, #198, #199) ne se valide qu'après ce constat au vert.
- Avant chaque envoi : `git status` et `git ls-files` ne doivent montrer ni `.env`, ni `node_modules/`, ni `dist/`, ni données MongoDB ; `gitleaks detect --source .` ne doit rien remonter.
- Le test `server/test/publication.test.js` vérifie à chaque exécution des tests : présence de tout le projet dans les fichiers suivis (client, serveur, Compose, CI, docs, `README.md`, `.gitignore`, `.env.example`), absence de fichiers locaux, aucun fichier suivi exclu par une règle `.gitignore` trop large, URL des remotes sans identifiants, `origin` pointant vers le dépôt du projet. Il est ignoré si le projet n'est pas un dépôt Git (archive).
- Vérification d'un clone frais : `./scripts/verifier-clone-docker.sh` rejoue le déroulé du `README.md` dans un dossier temporaire (`git clone`, `cp .env.example .env`, `docker compose up --build`), attend l'accueil sur `http://localhost:8080` (ou `PORT_FRONT`), après un nettoyage préalable de son projet fixe `maths-clone` (rejouable même après un arrêt brutal), vérifie le script de l'interface et `/api/sante` (base connectée), puis supprime conteneurs et volumes. Sans argument, il clone le dépôt GitHub ; avec un chemin, il clone ce dépôt local. La CI l'exécute à chaque envoi (job `clone-docker`).

## Démarrage en développement

### Démarrer l'application avec contrôles préalables (`./demarrer-app.sh`)

À la racine du clone, sur le poste WSL2 (pas à pas pour l'équipe : section « Lancer l'application » du `README.md` racine : adresse depuis le navigateur Windows, changement de port par `APP_PORT`, que faire pour chaque message, redémarrage automatique de Docker avec WSL) :

```bash
./demarrer-app.sh
```

Le script utilise uniquement `docker-compose.yml` (plus `docker-compose.override.yml` s'il existe, comme `docker compose up`), jamais `docker-compose.test.yml`. Il n'efface jamais rien : les commandes d'effacement sont seulement affichées. Étapes et codes de sortie :

| Étape | Contrôle | En cas de problème |
| --- | --- | --- |
| 1 | Processeur : lit `/proc/cpuinfo`, affiche « AVX présent » ou « AVX absent » (MongoDB 4.4.29 démarre sans AVX) | information seulement |
| 2 | Redémarrage de Docker avec WSL : Docker Desktop, ou `systemd=true` dans la section `[boot]` de `/etc/wsl.conf` et `systemctl is-enabled docker` = `enabled` | avertissement et marche à suivre, rien n'est modifié |
| 3 | Docker utilisable (`scripts/etat-docker.sh`) | code 3 et marche à suivre |
| 4 | Images MongoDB : `docker-compose.yml`, `compose.override.yml`/`.yaml`, `docker-compose.override.yml`/`.yaml`, `.env`, `mongo/Dockerfile` et `docker image ls` ; version 5 ou plus, `latest` ou sans version refusée | code 4, fichier et ligne ou image nommés (`docker image rm …` affiché) |
| 5 | Port de l'application libre (`APP_PORT`, sinon `PORT_FRONT`, de l'environnement puis de `.env` ; défaut 8080) | code 5 avant tout `docker compose up` : port nommé, `APP_PORT=<port libre>` à écrire dans `.env`, `docker compose ps -a` relu (vide) |
| 6 | Construction, `up -d`, attente de `mongo`, `api` et `web` « healthy » (`DELAI_SANTE`, 300 s par défaut) | code 1, service en panne nommé avec ses journaux ; journal de mongo citant une incompatibilité (`featureCompatibilityVersion`, version de fichiers WiredTiger refusée… : mêmes libellés que la sonde `mongo/sonder-volume.sh`) : code 62, ligne du journal citée, explication et commande `docker volume rm <volume>` affichée, jamais exécutée |

Succès (code 0) : « Application prête : http://localhost:<port>/ (port <port>) ». Chaque message est aussi écrit, horodaté, dans `journaux/demarrage-app.log` (ignoré par Git). Code 2 : paramètre invalide (port, délais). Variables utiles : `APP_PORT`, `PROJET_APP` (nom du projet Compose, défaut : `name:` de `docker-compose.yml`, `maths-en-jouant-app`), `DELAI_SANTE`, `PAUSE_SANTE`, `JOURNAL_DEMARRAGE`. Le script partage avec `./scripts/demarrer-dev.sh` les fonctions d'attente et de message du service en panne (`scripts/attente-services.sh`).

### Toute l'application en une commande (Docker)

```bash
./scripts/demarrer-dev.sh
```

Le script vérifie Docker (`scripts/etat-docker.sh`, code 3 sinon), construit les images de `docker-compose.yml`, vérifie le volume de données MongoDB, lance `docker compose up -d`, attend que `mongo`, `api` et `web` soient « healthy » (lecture par `docker inspect` toutes les `PAUSE_SANTE` s, au plus `DELAI_SANTE` s, défauts 2 et 300 ; service non sain → nommé avec ses 50 dernières lignes de journal, code 1), puis interroge `/api/sante` à travers `web` (200 exigé). L'application est alors sur `http://localhost:8080` ; les services restent démarrés (arrêt : `docker compose -p <projet> -f docker-compose.yml down`, sans `-v` pour garder les données). Variables propres au script (non lues par Compose, absentes de `.env.example`) : `PROJET_DEV` (défaut : nom du dossier du dépôt normalisé comme Compose, donc le même projet qu'un `docker compose up` lancé ici), `FICHIER_COMPOSE` (défaut `docker-compose.yml` ; `docker-compose.devpilot.yml` avec `PROJET_DEV=les-maths-en-jouant` pour vérifier le volume de l'environnement DevPilot), `DELAI_SANTE`, `PAUSE_SANTE`.

**Pré-vérification du volume.** Si le volume `<projet>_donnees-mongo` existe, le script lance d'abord MongoDB 4.4.29 en **lecture seule** sur ce volume : conteneur jetable de l'image `mongo/`, volume monté en `:ro`, sans réseau, `mongo/sonder-volume.sh` (`mongod --queryableBackupMode`, arrêté dès qu'il répond au `ping`). Résultats :

| Code de la sonde | Signification | Suite |
| --- | --- | --- |
| 0 | volume lisible par MongoDB 4.4.29 | démarrage normal, aucune alerte |
| 62 | volume créé par une version plus récente (la version 8 de MongoDB) : décidé quel que soit le code de sortie de `mongod` si son journal cite une incompatibilité (« featureCompatibilityVersion », version de fichiers WiredTiger refusée) ou si le fichier `WiredTiger` du volume a été écrit par un moteur WiredTiger 11 ou plus | arrêt, code 62, message avec `docker volume rm <volume>` |
| 132 (« Illegal instruction ») | le processeur ne sait pas exécuter ce `mongod` | arrêt, code 132, message |
| autre | non concluant (base arrêtée brutalement…) | démarrage normal ; les journaux de `mongo` diront la cause |

La sonde affiche toujours le code de sortie réel de `mongod` (« SONDE : code de sortie de mongod : N »). Le job CI `sonde-volume` (`scripts/preuve-sonde-volume.sh`, vrai Docker) écrit un volume avec la version 8 de MongoDB (image figée par digest), vérifie que `./scripts/demarrer-dev.sh` s'arrête avec le code 62 sans rien effacer, puis repart après `docker volume rm` ; le code réel de `mongod` et les sorties brutes sont gardés en artefact `preuve-sonde-volume` ; statut et code réel sont aussi publiés en annotation du job (lisible sans jeton GitHub). L'image de la version 8 n'est admise par le détecteur de versions (`server/test/referencesMongo.js`) que tant qu'elle est plus récente que la version de production. Volume absent : aucune sonde, le premier démarrage le crée. Le script n'efface jamais rien. **Remise à zéro unique** (seulement après le message du code 62 ; efface les progressions enregistrées sur ce poste, le volume `secrets-mongo` est gardé) :

```bash
docker compose -p <projet> -f docker-compose.yml down
docker volume rm <projet>_donnees-mongo
./scripts/demarrer-dev.sh
```

Preuve sur le poste WSL2 du décideur : `./scripts/preuve-demarrage-wsl2.sh` (vrai Docker, code 3 sinon, rien d'écrit). Il relève `grep -c avx /proc/cpuinfo` et les versions de Docker et Docker Compose, consigne le journal brut et le code du démarrage actuel (ou celui fourni par `JOURNAL_ECHEC=<fichier> CODE_ECHEC=<code>`) avec sa cause et `docker volume ls`, puis — si le volume est incompatible, seulement avec l'option `--remise-a-zero` — supprime ce volume, démarre en une commande, relève `docker compose ps`, `db.version()`, le code HTTP de `/api/sante`, capture l'accueil (`scripts/capture-accueil.mjs`, Chromium 360 × 640, quatre opérations exigées) dans `docs/preuves/demarrage-wsl2-accueil.png`, lance `client/e2e/apiReelle.e2e.js` avec `E2E_URL=http://localhost:8080/` (Chromium, `E2E_NAVIGATEURS` pour d'autres), relit les progressions par `mongo --eval` (identifiants lus dans le conteneur, jamais en ligne de commande), redémarre une seconde fois (aucune alerte attendue) et écrit [preuves/demarrage-wsl2-mongo44.md](preuves/demarrage-wsl2-mongo44.md) (statut, critères, sorties brutes, dossier personnel remplacé par `~`, refusé si le mot de passe MongoDB y apparaît). Codes : 0 conforme, 1 critère non conforme, 2 option inconnue, 3 Docker inutilisable. Chromium est préparé avant la capture. Le job CI `preuve-demarrage-wsl2` rejoue ce script avec le vrai Docker d'un runner Linux (fichier et capture dans `$RUNNER_TEMP`, artefact `preuve-demarrage-wsl2`, lieu « runner GitHub Actions » écrit dans le fichier) ; il ne remplace pas la preuve du poste.

### Serveur et interface sans Docker

```bash
cd server && npm ci && npm start      # API sur http://localhost:3000
cd client && npm ci && npm run dev    # Interface sur http://localhost:5173
```

Le serveur de développement du client relaie `/api` vers `http://localhost:3000` (ou le port indiqué par `PORT`).

### Sons de l'espace enfant

Les 8 sons (`client/src/assets/sons/*.wav`) sont versionnés et intégrés à l'interface au build : aucune configuration ni variable d'environnement, aucun service externe. Ils sont fabriqués par synthèse ; pour en modifier un, changer sa recette dans `scripts/generer-sons.mjs`, puis :

```bash
node scripts/generer-sons.mjs
(cd client && npm test)
```

## Tests

```bash
./devpilot-verify.sh
```

Ce script prépare MongoDB pour les tests d'intégration, installe les dépendances, lance tous les tests (Vitest) du serveur et du client, construit le client avec le préfixe `/test/les-maths-en-jouant/`, puis lance les tests dans de vrais navigateurs (Chromium, Firefox, WebKit) et, si le démon Docker est joignable, construit et vérifie l'environnement `docker-compose.devpilot.yml` puis exécute pour de vrai la procédure « Lancer les tests en conteneurs » du `README.md` (`scripts/verifier-readme-tests-docker.sh`). Il s'arrête en erreur au moindre échec. GitHub Actions (`.github/workflows/ci.yml`) exécute à chaque envoi de code la suite Vitest dans les conteneurs de test (job `tests`, voir ci-dessous), le build et les tests navigateurs Playwright (job séparé `e2e`), avec en plus la procédure du `README.md` exécutée sur une copie neuve (job `readme-tests-docker`), la vérification d'un clone frais sous Docker, celle de l'environnement `docker-compose.devpilot.yml` et la recherche de secrets.

### Tests dans des conteneurs (une seule commande)

Sur un clone neuf, avec Docker, Docker Compose v2 et bash (même procédure que la section « Lancer les tests en conteneurs » du `README.md` racine), **sans fichier `.env`** : chaque variable de `docker-compose.test.yml` a sa valeur de test par défaut (forme `VAR:-valeur_test`), et `.env.example` liste ces mêmes valeurs fictives (un `.env` copié de ce modèle ne change donc rien) :

```bash
./scripts/tests-conteneurs.sh
# équivalent : npm run test:docker
```

Code de retour attendu : `0` si tous les tests passent ; différent de `0` sinon, avec une ligne `ÉCHEC : …` qui nomme la cause (voir le tableau ci-dessous). C'est exactement la commande du job CI `tests` (une seule étape `run: ./scripts/tests-conteneurs.sh`, aucune autre commande Vitest dans `.github/workflows/`).

La commande est portée par un seul script, `scripts/tests-conteneurs.sh` (`set -euo pipefail`), qui travaille toujours sur le projet Compose `lmej-test` (`docker compose -p lmej-test -f docker-compose.test.yml …`). Elle est **rejouable** : elle commence par `down -v --remove-orphans` (restes d'un lancement précédent, même interrompu), puis enchaîne construction, `up --build --wait` et `run` du service `tests` ; à la sortie, un `trap` refait `down -v --remove-orphans` en conservant le code de sortie d'origine (un test rouge donne toujours un code non nul). Après chaque nettoyage, le script vérifie que `docker ps -a --filter label=com.docker.compose.project=lmej-test` et `docker volume ls --filter label=com.docker.compose.project=lmej-test` sont vides (sinon « Nettoyage incomplet », code 1). Aucun port n'est publié et tous les services sont sur un réseau Compose interne (`internal: true`) : un MongoDB local sur 27017 ne crée aucun conflit.

Étapes enchaînées par la commande, aussi lançables séparément (`./scripts/tests-conteneurs.sh <étape>` ou `npm run test:docker:<étape>`) :

| Étape | Commande | En cas d'échec |
| --- | --- | --- |
| Construction des images | `npm run test:docker:construire` (`mongo` téléchargée, puis `api`, `front`, `tests` construites une à une) | « ÉCHEC : service <service> (construction de l'image…) » puis « Échec de construction de l'image <service> » |
| Démarrage | `npm run test:docker:demarrer` (`docker compose -p lmej-test … up --detach --build --wait mongo api front` : attend leurs contrôles de santé, `DELAI_DEMARRAGE` secondes au plus, défaut 300) | délai dépassé : « Délai de démarrage dépassé (n s) » ; dans tous les cas le diagnostic (`scripts/diagnostic-conteneurs.sh`) lit l'état des services dans `docker compose ps --all --format json` et, pour chaque service arrêté, en redémarrage, non sain ou absent, affiche « ÉCHEC : service <service> (état, code, santé) », puis `docker compose -p lmej-test ps` et `docker compose logs --tail=50 <service>` |
| Tests | `npm run test:docker:tester` (`docker compose -p lmej-test … run --rm -T tests` : suite Vitest) | même diagnostic (un service arrêté pendant les tests, par exemple `docker compose stop mongo`, est nommé ; tous sains : « ÉCHEC : service tests » + `ps`), puis « Échec des tests Vitest (code n) », code de sortie non nul |
| Nettoyage | `npm run test:docker:nettoyer` (`docker compose -p lmej-test … down -v --remove-orphans`, puis contrôle : aucun conteneur ni volume du projet) | exécuté avant le lancement et à la sortie (`trap`) par `./scripts/tests-conteneurs.sh`, même après un échec ; restes → « Nettoyage incomplet » |

Le diagnostic est toujours affiché **avant** le nettoyage final du `trap` (conteneurs encore présents, logs lisibles). Sous GitHub Actions, ces messages apparaissent aussi en annotation d'erreur dans le résumé du job.

Échecs forcés (preuve du diagnostic, vrai Docker) : `./scripts/forcer-echecs-conteneurs.sh [arret-mongo|sante-mongo|build-api|attente-mongo]` rejoue sur une copie neuve du dépôt (jamais sur le dépôt lui-même) quatre pannes volontaires : `docker compose stop mongo` dès que les tests commencent, healthcheck de `mongo` remplacé par `false`, build du serveur (`server/Dockerfile`) cassé, `mongod` suspendu dès son lancement pendant l'attente du démarrage (`attente-mongo` : le point d'entrée de `mongo` dans la copie lance l'entrée officielle en tâche de fond et la suspend aussitôt par `kill -STOP`, puis écrit la marque « mongod suspendu pendant l'attente (échec forcé) » dans les journaux ; healthcheck inchangé, commande et délais, sans course possible). `--preparer <cas> <dossier>` applique seulement la modification d'un cas à une copie. Chacune doit donner un code non nul et « ÉCHEC : service mongo » (ou « api ») ; sinon le script échoue. Sorties complètes dans `DOSSIER_PREUVES` (défaut : dossier temporaire affiché), un fichier `<cas>.log` par cas ; `ATTENTE_TESTS` (défaut 1200 s) borne l'attente de l'étape des tests. Chaque sortie commence par la version du démon Docker ; à la fin, les preuves sont relues (`./scripts/forcer-echecs-conteneurs.sh --verifier <dossier>`, utilisable seul sur un artefact téléchargé : version réelle du démon, code non nul, service nommé et cause forcée présents). La CI l'exécute à chaque envoi (job `echecs-forces`, sorties en artefact `preuves-echecs-forces`, relues par une étape dédiée). À ne pas lancer en même temps que `./scripts/tests-conteneurs.sh` (même projet `lmej-test`).

Preuves réelles de la commande unique (vrai Docker) : `./scripts/preuves-docker.sh` clone le dépôt (dernier commit) sous `~` sans `.env`, lance `./scripts/tests-conteneurs.sh` deux fois de suite, puis une troisième fois avec un MongoDB local sur le port 27017 de l'hôte (port déjà ouvert gardé tel quel, sinon conteneur `lmej-preuve-mongo` `mongo:4.4.29` publié sur `127.0.0.1:27017` puis supprimé), et relève après chaque lancement `docker ps -a -q` et `docker volume ls -q` filtrés sur `com.docker.compose.project=lmej-test` (vides attendus). Dossier `DOSSIER_PREUVES` : `environnement.txt` (système, WSL2, AVX, versions Docker/Compose), `lancement-<n>.log`, `restes-<n>.txt`, `resume.md`. Code 0 si les trois lancements donnent 0 sans reste, 3 si Docker est inutilisable. Variables : `DOSSIER_CLONE` (défaut `$HOME`), `PORT_MONGO_LOCAL` (27017), `ATTENTE_MONGO_LOCAL` (120 s). La CI l'exécute à chaque envoi (job `preuves-docker`, artefact `preuves-docker`).

Réseau interne : dans le conteneur `tests`, `server/test/reseauInterne.integration.test.js` (actif avec `RESEAU_INTERNE_OBLIGATOIRE=1`, fixé par `docker-compose.test.yml`) vérifie que MongoDB répond et qu'aucune adresse publique n'est joignable ; toute la suite tournant dans ce même conteneur, aucun test n'a besoin d'Internet.

La limite de démarrage est appliquée par le script lui-même (l'option `--wait-timeout` de Compose est absente des anciennes versions) : un service resté « starting » est interrompu, nommé et ses logs affichés. Pour une machine lente : `DELAI_DEMARRAGE=600 ./scripts/tests-conteneurs.sh` (variable d'environnement du shell, non lue depuis `.env`). Les jobs CI Docker ont en plus une limite de durée (`timeout-minutes`).

Vérification de la procédure elle-même : `./scripts/verifier-readme-tests-docker.sh` copie le dépôt (fichiers suivis et nouveaux non ignorés, sans `.env` ni dépendances) dans un dossier temporaire, y exécute à la lettre les commandes de la section « Lancer les tests en conteneurs » du `README.md` avec le vrai Docker, puis supprime conteneurs, volumes et copie. `./devpilot-verify.sh` le lance dès que le démon Docker répond, et la CI à chaque envoi (job `readme-tests-docker`).

Avant toute étape, la commande vérifie que Docker est utilisable (`scripts/etat-docker.sh`) ; sinon elle s'arrête sur « Docker inutilisable (<cause>) » avec la marche à suivre : `permission` (accès au socket refusé : ajouter l'utilisateur au groupe `docker`), `injoignable` (démon arrêté), `compose-absent`, `absent`. MongoDB 4.4.29 n'exige pas les instructions AVX : la commande fonctionne aussi sur un processeur qui en est dépourvu (postes WSL2 compris).

Poste Windows (WSL2) :

- cloner depuis le terminal WSL dans le système de fichiers Linux (`cd ~ && git clone …`), pas sous `/mnt/c` (droit d'exécution de `./scripts/tests-conteneurs.sh` conservé, fichiers rapides) ; aucun `.env` requis ;
- `.gitattributes` impose des fins de ligne LF aux scripts `*.sh` et `.githooks/*`, même avec `core.autocrlf=true` (un CRLF casse bash : « $'\r': command not found ») ; les lanceurs sont invoqués par `bash` (droit d'exécution perdu sans effet) ;
- Docker Desktop avec l'intégration WSL activée pour la distribution (« Resources > WSL integration »), ou Docker Engine dans la distribution, utilisateur dans le groupe `docker` ; Docker Compose v2 (`docker compose version`) ;
- le healthcheck de `mongo` (MongoDB 4.4.29) utilise le client `mongo --quiet --eval "db.adminCommand('ping')"` ; cette commande est exécutée réellement, sans Docker, contre un vrai `mongod` 4.4.29 par `server/test/santeMongo.integration.test.js` (binaires officiels préparés par `./scripts/preparer-mongo-binaires.sh` dans `~/.cache/maths-en-jouant/mongo-4.4.29`).

Pour relire l'erreur d'un conteneur, lancer `./scripts/tests-conteneurs.sh construire` puis `./scripts/tests-conteneurs.sh demarrer`, puis `docker compose -p lmej-test -f docker-compose.test.yml logs <service>` ; tout arrêter : `docker compose -p lmej-test -f docker-compose.test.yml down -v`. Garder `-p lmej-test -f docker-compose.test.yml` (le fichier fixe aussi `name: lmej-test`) : sans eux, la commande viserait l'application (`docker-compose.yml`) et `down -v` effacerait ses données.

`docker-compose.test.yml` construit et démarre, dans cet ordre :

| Service | Image | Prêt quand |
| --- | --- | --- |
| `mongo` | `mongo:4.4.29` (base jetable, sans compte, non publiée) | `mongo --quiet --eval "db.adminCommand('ping')"` répond |
| `api` | `server/Dockerfile` | `/api/sante` répond avec la base connectée |
| `front` | `client/Dockerfile` (build Vite puis nginx) | l'accueil est servi |
| `tests` | `tests/Dockerfile` (Node 22, Debian) | — lance `tests/lancer-tests.sh` (`init: true` : processus init pour les navigateurs) |

Chaque service attend que le précédent soit sain (`depends_on: condition: service_healthy`). Le service `tests` exécute toute la suite Vitest du serveur puis du client : les tests d'intégration MongoDB tournent sur ce MongoDB 4.4.29 (obligatoires, version de production exigée), chaque opérateur MongoDB admis est exécuté sur ce même serveur, aussi dans une base neuve, et `server/test/conteneurs.integration.test.js` vérifie l'API démarrée (santé, progression écrite puis relue), l'interface construite et le relais `/api/` de nginx. La commande renvoie le code de sortie des tests : `0` si tous les tests passent, un autre code sinon. Aucun port n'est publié (pas de conflit avec la machine ni entre services : MongoDB 27017, API `PORT` = 3000, front 8080). Conteneurs, réseau et volumes sont supprimés à la fin.

Variables lues (toutes dans `.env.example`) : `PORT`, `MONGODB_URI` (défaut `mongodb://mongo:27017/maths-en-jouant`), `BASE_HREF`, `MONGODB_URI_TEST` (défaut `mongodb://mongo:27017/maths-en-jouant-test`). `MONGO_AUTH_OBLIGATOIRE` est fixé à `0` pour l'API de test (base jetable sans compte), quelle que soit la valeur du `.env`. Le job CI `tests` lance exactement `./scripts/tests-conteneurs.sh`, sans `.env` (aucun secret, aucune variable propre à la CI). Les tests Playwright tournent dans le job séparé `e2e`.

### Tests de l'application installable (Chromium) et du hors connexion (trois moteurs)

`client/e2e/application.pwa.js` (configuration `client/playwright.application.config.js`, Chromium complet seulement) vérifie dans un vrai navigateur : manifeste servi à la racine en `application/manifest+json` (noms, `id`/`start_url`/`scope` = préfixe de l'application, `standalone`, `orientation: any`, couleurs = jetons de la charte), chaque icône en 200 à sa taille, service worker qui contrôle la page au chargement suivant, contrôle d'installabilité de Chromium (protocole DevTools : aucune erreur), lancement en fenêtre d'application (`--app`, ouverte d'abord sur une icône de l'application pour qu'aucun appel d'API ne parte vers un service local avant la simulation de l'API) où `display-mode: standalone` est vrai, et aucune requête hors de l'origine de l'application (accueil, carte, précache).

`client/e2e/horsConnexion.pwa.js` (même configuration) est joué dans **Chromium, Firefox et WebKit** : chaque test passe par un relais local qui sert l'application et une API simulée, puis le coupe pour simuler la perte du réseau. `E2E_NAVIGATEURS` restreint les moteurs (défaut : les trois).

Les deux configurations Playwright lancent chaque navigateur avec `GIO_USE_NETWORK_MONITOR=base` (`RESEAU_NAVIGATEURS` de `client/playwright.config.js`) : sans cela, WebKit sous Linux se croit hors ligne sur une machine sans route par défaut, comme le conteneur des tests (réseau Docker interne), et n'émet jamais l'événement `online`. `node scripts/reproduire-webkit-sans-route.mjs` (gcc et WebKit requis, lancé par `devpilot-verify.sh`) reproduit cette situation sans Docker et rejoue le test concerné.

```bash
cd client && npx playwright install --with-deps chromium firefox webkit && npm run test:application
# un seul moteur (hors connexion seulement hors Chromium) :
E2E_NAVIGATEURS=webkit npm run test:application
```

Cette suite fait partie du **script de test unique** : `tests/lancer-tests.sh` (conteneur `tests`, donc `./scripts/tests-conteneurs.sh` et le job CI `tests`) la lance après les suites Vitest ; l'image `tests/Dockerfile` installe Chromium, Firefox, WebKit et leurs bibliothèques à la construction. Chaque suite en échec est nommée (« SUITE EN ÉCHEC : … ») et, en CI, chaque test Playwright ou suite en échec devient une annotation du job `tests` (« Test en échec », « Suite en échec »), lisible sans jeton. `./devpilot-verify.sh` la lance aussi. Le script `build` du client impose `NODE_ENV=production` (build de production même si l'environnement fixe `NODE_ENV=development`) : le service worker n'est enregistré que dans ce build.

### Tests dans de vrais navigateurs

Les tests Playwright (`client/e2e/*.e2e.js`) ouvrent l'interface dans **trois moteurs** : Chromium (Chrome, Android), Firefox et WebKit (moteur de Safari, utilisé par tous les navigateurs des iPhone et iPad ; ici en version bureau Linux, qui ne remplace pas un essai sur un vrai iPhone ou iPad). Pour chacun, aux largeurs 360 px (téléphone) et 768 px (tablette), sous le préfixe `/test/les-maths-en-jouant/` (`vite build` puis `vite preview` sur le port 4173), ils **mesurent** la taille de chaque bouton (au moins 64 × 64 px, 48 px pour le bouton discret « Parents ») et l'absence de défilement horizontal sur chaque écran, vérifient au niveau 3 que l'illustration d'une correction reste compacte (24 éléments au plus, moins de 60 % de la hauteur d'écran), et jouent un parcours complet : correction affichée, passage au niveau 2, série envoyée à l'API (simulée dans le navigateur), puis reprise d'une partie quittée (série de calcul et jeu des dizaines après rechargement, partage de la boutique après un retour, partage mêlant billets et pièces où l'enfant reprend une part de la valeur choisie), envoyée une seule fois. Les fins de série et les partages sont atteints par des **parcours courts** (`client/e2e/partiesCourtes.js` : partie reprise au dernier calcul, partage au plus petit nombre de parts, construits avec les vrais générateurs ; plateaux de la boutique, de la balance et des dizaines déjà remplis : jamais plus de 3 touchers répétés dans la mise en page), sans délai allongé. `client/e2e/appareils.e2e.js` rejoue en plus, dans chaque moteur, les gabarits d'un iPhone 13, d'un iPad, d'un Pixel 7 et d'une Galaxy Tab S4 (taille d'écran, densité de pixels 2 à 3, écran tactile ; `client/e2e/gabarits.js`) : chaque illustration de la carte, de l'album, des dizaines, d'un exercice et de la boutique est capturée à la densité de l'écran et doit être réellement dessinée sans déborder (`client/e2e/png.js`), et les expressions de Pilou, les confettis (< 2 s, jamais bloquants) et le mode « réduire les animations » sont contrôlés au toucher. Ce sont des émulations, pas de vrais appareils : les recettes `docs/preuves/illustrations-recette.md` et `docs/preuves/sons-recette.md` restent à faire.

`client/e2e/apiReelle.e2e.js` joue contre l'**API réelle**, sans aucune interception : Playwright lance `server/e2e/apiE2e.js` (même application Express et même dépôt MongoDB que la production, sur un `mongod` temporaire de `mongodb-memory-server-core` ou sur la base `MONGODB_URI_E2E`, port 4180 ; la version du serveur lue par `buildInfo` est affichée — « Serveur MongoDB des tests e2e : 4.4.29 » — et doit commencer par « 4.4. », sinon l'API ne démarre pas) et `vite preview` relaie `/test/les-maths-en-jouant/api/…` vers elle en retirant le préfixe, comme nginx. Il vérifie la création du compte parent, la connexion et la déconnexion par l'écran, la série enregistrée pour le profil d'enfant choisi (niveau, dernière série, cumul), l'autocollant gardé, le refus (403) des données d'un profil par un autre compte, deux profils du même compte jouant l'un après l'autre sans mélanger progression ni album, les progrès et l'album relus depuis le serveur après perte du stockage local, et une opération retirée par le parent pour un profil appliquée sur un « autre appareil ». Pour rester courts, ces parcours reprennent une série au dernier calcul (partie écrite dans le stockage local) et l'API de test hache les mots de passe au coût bcrypt 4 (la production garde le coût 12). Les dépendances du serveur doivent être installées (`cd server && npm ci`). Durée : environ 3,5 minutes pour les trois moteurs sur 4 cœurs (environ 40 s pour Chromium seul). Les workers sont plafonnés à un par cœur et les délais des tests sont allongés sur une machine de moins de 4 cœurs (×2 sur 2 cœurs, ×4 sur 1 cœur) : plus long, mais sans dépassement de délai. En CI, un job par navigateur tourne en parallèle (runner `ubuntu-24.04`, distribution connue de Playwright 1.57 : avec `ubuntu-latest`, `playwright install --with-deps` échouait), sur le conteneur `mongo:4.4.29` démarré par `bash scripts/mongo-e2e.sh demarrer` (service `mongo` de `docker-compose.test.yml` publié sur `127.0.0.1:27018` par `docker-compose.e2e.yml`, projet `lmej-e2e` ; attend l'état « healthy », affiche la version du serveur et exige 4.4.x ; `arreter` = `down -v`, toujours exécuté) avec `MONGODB_URI_E2E=mongodb://127.0.0.1:27018/maths-en-jouant-e2e` et `E2E_MONGO_OBLIGATOIRE=1` ; `E2E_PARTIE=i/n` répartit la suite sur plusieurs machines. En local, `./devpilot-verify.sh` garde un **cache de résultats** : un navigateur déjà passé au vert avec exactement les mêmes entrées (empreinte `scripts/empreinte-e2e.mjs` : fichiers de `client/`, `partage/`, `server/src`, `server/e2e`, verrous npm, préparation des navigateurs, version de Node, variables `E2E_*` et `BASE_HREF`) n'est pas rejoué (« déjà vérifié au vert avec les mêmes entrées ») ; marqueurs dans `~/.cache/maths-en-jouant/e2e`, écrits seulement après une suite au vert ; `E2E_CACHE=0` rejoue tout. Sur une machine lente, seule la première vérification après un changement paie donc la durée complète.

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
| `E2E_WORKERS` | nombre de workers Playwright (défaut : un par cœur du processeur ; une valeur plus grande est ramenée au nombre de cœurs, avec un avertissement) |
| `E2E_PARTIE` | `i/n` : n'exécute que la i-ème des n parties de la suite (ex. `1/2` sur une machine, `2/2` sur une autre) ; vide : toute la suite |
| `E2E_BUILD_FAIT` | `1` : `client/dist` est déjà construit avec le préfixe de test, `vite preview` le sert sans second build (fixé par `devpilot-verify.sh`) |
| `E2E_PORT_API` | port de l'API réelle des tests navigateur (défaut 4180, fixé par `playwright.config.js`) |
| `MONGODB_URI_E2E` | base MongoDB existante pour cette API, ex. un conteneur `mongo:4.4.29` (défaut : `mongod` temporaire 4.4.29 ; s'il ne peut pas démarrer faute de `libssl1.1`, échec avec un message demandant cette variable) |
| `E2E_MONGO_OBLIGATOIRE` | `1` : échec si MongoDB ne peut pas être lancé pour cette API (sinon dépôt en mémoire avec avertissement ; fixé à `1` en CI) |
| `PORT_MONGO_E2E` | port de `127.0.0.1` où `scripts/mongo-e2e.sh` publie le conteneur `mongo:4.4.29` des tests navigateur (défaut `27018` ; CI : `MONGODB_URI_E2E=mongodb://127.0.0.1:27018/maths-en-jouant-e2e`) |
| `E2E_OBLIGATOIRE` | `1` : `devpilot-verify.sh` échoue si un navigateur ne peut pas être lancé (sinon il est sauté avec un avertissement ; la CI teste toujours les trois) |
| `MIROIR_PAQUETS` | miroir Debian/Ubuntu à utiliser (réseau d'entreprise, miroir local) |
| `MATHS_CACHE_LIBS` | dossier du cache des bibliothèques extraites |

### Tests d'intégration MongoDB

`server/test/mongo.integration.test.js` exerce le dépôt MongoDB et l'API sur une vraie base (index uniques, compteurs de limites de requêtes communs à deux instances, chaque opérateur MongoDB admis exécuté avec son résultat attendu, niveau écrit en une seule opération atomique et identique au dépôt en mémoire, envois simultanés, cumul, séries en double par numéro, date de jeu, clé du profil, réglages protégés par clé).

| Variable | Rôle |
| --- | --- |
| `MONGODB_URI_TEST` | base à utiliser (fixée par `docker-compose.test.yml` : son `mongo:4.4.29`, utilisé par la CI) ; la base de test créée est supprimée à la fin |
| `MONGO_OBLIGATOIRE` | `1` : échec si MongoDB ne peut pas être lancé (sinon tests sautés avec avertissement) |
| `MONGO_BINAIRES` | dossier des binaires MongoDB 4.4 (`mongo`, `mongod`) où `server/test/santeMongo.integration.test.js` exécute réellement la commande du contrôle de santé du service `mongo` (fixé par `./scripts/preparer-mongo-binaires.sh`) ; vide : test sauté avec avertissement |
| `MONGO_SANTE_OBLIGATOIRE` | `1` : échec si ces binaires manquent |
| `MONGO_VERSION_OBLIGATOIRE` | `1` : échec si la version testée n'est pas celle de la production (`FROM mongo:4.4.29` de `mongo/Dockerfile`) ; activé en CI |
| `RESEAU_INTERNE_OBLIGATOIRE` | `1` : vérifie que le conteneur de tests est coupé d'Internet (`server/test/reseauInterne.integration.test.js` ; fixée par `docker-compose.test.yml`, vide ailleurs : test sauté) |
| `URL_API_TEST`, `URL_FRONT_TEST` | API et interface démarrées à vérifier (`server/test/conteneurs.integration.test.js` ; fixées par `docker-compose.test.yml`, vides ailleurs : test sauté) |
| `MONGOMS_VERSION`, `MONGOMS_DISTRO` | version (toujours `4.4.29`) et build du `mongod` temporaire, exportés par `scripts/preparer-mongodb.sh` ; la version est aussi figée dans le code (`server/e2e/mongoTemporaire.js`) et dans `server/package.json` (`config.mongodbMemoryServer.version`) |

Sans `MONGODB_URI_TEST`, un `mongod` temporaire **MongoDB 4.4.29** (jamais une version plus récente) est téléchargé une fois (`~/.cache/mongodb-binaries`) et lancé par `mongodb-memory-server-core` (`server/e2e/mongoTemporaire.js`, aussi utilisé par l'API des tests navigateur). MongoDB 4.4 exige la bibliothèque `libssl1.1`, absente des distributions récentes : `./scripts/preparer-mongodb.sh` (appelé par `devpilot-verify.sh`) exporte `MONGOMS_VERSION=4.4.29`, `MONGOMS_DISTRO=debian-11` et extrait sans sudo `libssl1.1` dans `~/.cache/maths-en-jouant/libs-mongodb` (modifiable par `MATHS_CACHE_LIBS_MONGO`). Si `mongod` ne peut quand même pas démarrer faute de cette bibliothèque, les tests **échouent** avec un message en français qui demande de fournir `MONGODB_URI_TEST` (ou `MONGODB_URI_E2E` pour les tests navigateur) vers le conteneur mongo 4.4, par exemple `docker run -d -p 127.0.0.1:27017:27017 mongo:4.4.29`. Le script affiche des lignes `export` à évaluer :

```bash
eval "$(./scripts/preparer-mongodb.sh)" && (cd server && npm test)
```

Les tests du serveur forment deux projets Vitest (`server/vitest.config.js`) : **scripts** = chaque fichier de test qui lance un script bash (avec des commandes simulées : docker, git, npm…), détecté d'après sa source, avec un délai de 60 s par test et par crochet (`DELAI_SCRIPTS_MS` de `server/test/delaisScripts.js`, aussi employé pour les délais de processus) ; **unitaires** = le reste, délais par défaut. Un nouveau test de script reçoit donc ce délai d'office ; `server/test/delaisScripts.test.js` refuse tout délai plus court écrit dans ces fichiers.

## Démarrage avec Docker Compose

À partir d'un clone du dépôt (même procédure que dans le `README.md` racine) :

```bash
git clone https://github.com/bosstkd/math-enfant.git
cd math-enfant
cp .env.example .env   # facultatif : sans .env, chaque réglage a sa valeur par défaut
docker compose up --build
```

Ne publiez jamais le fichier `.env`. Il est facultatif : chaque variable de `docker-compose.yml` est écrite `${VAR:-défaut}`, un clone neuf démarre sans rien préparer.

Poste Windows/WSL2 : le fichier `.gitattributes` impose des fins de ligne LF aux scripts (`*.sh eol=lf`, crochets `.githooks/`, `*.awk`) ; un clone fait avec `core.autocrlf=true` les exécute donc sans erreur `$'\r'` (vérifié par `server/test/clonePropre.test.js` sur un vrai clone).

Ports publiés : seuls l'application (`APP_PORT`, défaut 8080 ; vide = `PORT_FRONT`) et l'API (`PORT_SERVEUR`, défaut 3000) le sont. **MongoDB n'est jamais publié** (aucune section `ports` sur `mongo`) : l'API le joint par le réseau Compose (service `mongo`, `mongodb://mongo:27017/…`), un `mongod` déjà lancé sur le port 27017 du poste ne gêne donc pas. Contrôle sur le poste : `docker compose port mongo 27017` ne renvoie rien et `ss -ltn | grep 27017` n'affiche aucune écoute. Si 8080 ou 3000 est déjà pris, choisissez un autre port dans `.env` (ex. `APP_PORT=18080`).

**Projet et volumes propres à l'application.** `docker-compose.yml` fixe le nom de projet `maths-en-jouant-app` (`name:`) : conteneurs `maths-en-jouant-app-<service>-1`, volumes `maths-en-jouant-app_donnees-mongo` et `maths-en-jouant-app_secrets-mongo`. Les tests utilisent d'autres projets (`lmej-test`, `lmej-e2e`, `maths-clone`, et `les-maths-en-jouant` pour l'environnement DevPilot) : leurs `down -v` ne touchent jamais l'application ni ses données, et démarrer l'application ne touche pas les tests. Une ancienne installation (antérieure à ce nom fixe) avait ses volumes au nom du dossier du clone (ex. `math-enfant_donnees-mongo`) : ils ne sont plus utilisés ni effacés ; pour en reprendre les données, voir « Sauvegarde » (`mongodump` sur l'ancien projet `-p math-enfant`, puis `mongorestore` sur le nouveau).

**Redémarrage automatique.** `mongo`, `api` et `web` ont `restart: unless-stopped` : après un redémarrage de Docker ou du poste (Docker lancé au démarrage de WSL, contrôlé par `./demarrer-app.sh`), ils repartent seuls dans l'ordre des contrôles de santé ; un service arrêté volontairement (`docker compose stop` ou `down`) reste arrêté. Relancer `docker compose up --build` sans `down` préalable réutilise les conteneurs du projet.

L'application est alors disponible sur `http://localhost:8080`. Trois services sont lancés :

- `web` : nginx sur le port 8080, sert l'interface et relaie `/api/` vers `api` ;
- `api` : serveur Node.js sur le port `PORT` (3000 par défaut) ; le relais nginx suit automatiquement cette valeur ;
- `mongo` : base MongoDB 4.4.29 (image `mongo:4.4.29` figée par son digest `sha256` dans `mongo/Dockerfile`), données dans le volume nommé `donnees-mongo` (`maths-en-jouant-app_donnees-mongo`).

Le démarrage est ordonné par des contrôles de santé (`healthcheck`) : `api` attend que `mongo` réponde au `ping` (`mongo --quiet --eval "db.adminCommand('ping')"`, toutes les 10 s, 60 s de grâce au démarrage puis 12 essais : marge pour un premier démarrage lent sous WSL2), puis `web` attend que `api` soit prête (`node src/verifierSante.js` : `/api/sante` répond avec la base connectée — ou l'API seule si `MONGODB_URI` est vide). `docker compose ps` affiche l'état `healthy` de chaque service ; `docker compose up -d --wait` rend la main une fois tout prêt. Si la base est absente au démarrage (ou s'arrête avant la première connexion), l'API **réessaie sans limite**, avec une attente croissante (1 s, 2 s, 4 s… jusqu'à 30 s) : elle reste « non prête » (`503`, contrôle de santé en échec) puis le redevient d'elle-même dès que MongoDB répond, sans redémarrage manuel. Une fois connectée, le pilote MongoDB rétablit seul la connexion après une coupure.

### Application installable : en-têtes servis par nginx

`client/nginx.conf` sert `manifest.webmanifest` avec le type `application/manifest+json` et `sw.js` (service worker) avec `Cache-Control: no-cache`, pour qu'une nouvelle version soit toujours vue ; les deux répondent 404 s'ils manquent (jamais `index.html`). Vérifié contre le vrai nginx par `server/test/conteneurs.integration.test.js` (conteneurs de test, job CI `tests`) et par l'étape 4/8 de `scripts/verifier-compose-devpilot.sh` (job CI `compose-devpilot`). Une nouvelle version téléchargée attend ; le parent peut l'appliquer par « Mettre à jour » dans l'espace parent. Icônes : `client/public/icons/` (versionnées), refaites par `cd client && node ../scripts/generer-icones.mjs` à partir du dessin de la mascotte.

## Déploiement sous un préfixe d'URL

Les trois images (`client/Dockerfile`, `server/Dockerfile`, `mongo/Dockerfile`) sont construites depuis la **racine du dépôt** (contexte `.`) : `web` et `api` embarquent le référentiel commun `partage/`. Pour construire une image à la main : `docker build -f server/Dockerfile .` (depuis la racine). Sans Docker, `server/test/deploiement.test.js` rejoue les `COPY` de l'image `api` dans un dossier temporaire et y charge réellement chaque module (une copie oubliée échoue avant la construction réelle).

Répétition du redéploiement sans Docker (machine où Docker est absent ou inaccessible) : `node scripts/repeter-deploiement.mjs` (options `--images api,web,tests`, `--base-href /test/les-maths-en-jouant/`) copie le contexte de build (fichiers du dépôt moins `.dockerignore`), rejoue étape par étape `server/Dockerfile`, `client/Dockerfile` et `tests/Dockerfile` dans des dossiers temporaires (`npm ci`, `npm run build` réellement exécutés, `FROM <étape>` repris ; les `RUN apt-get` ne sont pas rejoués mais leurs commandes — `git` — doivent exister sur la machine ; toute autre commande `RUN` est refusée), démarre l'API par la `CMD` de son image (sans base) jusqu'au contrôle de santé, vérifie `index.html` et ses ressources sous le préfixe et la configuration nginx générée (`proxy_pass http://api:3000;`), puis lance la `CMD` de l'image des tests (toute la suite Vitest, serveur puis client) dans sa disposition, **sans `.git`** comme dans le conteneur `tests` de la CI : un test qui suppose un dépôt Git y échoue dès le poste (environ 1,5 min). `./scripts/etat-docker.sh` affiche l'état de Docker (`pret`, `absent`, `compose-absent`, `permission`, `injoignable`) et la marche à suivre ; `devpilot-verify.sh` lance la répétition dès que cet état n'est pas `pret`.

Le fichier `docker-compose.devpilot.yml` construit l'interface avec `BASE_HREF=/test/les-maths-en-jouant/`. Le proxy placé devant doit retirer ce préfixe avant de transmettre les requêtes au service `web` (port 8080). Pour un autre préfixe, modifiez l'argument de build `BASE_HREF`.

### Vérifier l'environnement DevPilot

```bash
./scripts/verifier-compose-devpilot.sh
```

Ce script valide `docker-compose.devpilot.yml`, construit les images, puis démarre le projet Compose fixe `les-maths-en-jouant` par `docker compose -p les-maths-en-jouant -f docker-compose.devpilot.yml up -d --build` (aucune option d'attente de Compose, absente ou différente selon les versions). Il interroge ensuite toutes les 2 s l'état de chaque service (`mongo`, `api`, `web`, dans l'ordre de démarrage) avec `docker inspect --format '{{.State.Health.Status}} {{.State.Status}}'` :

| Situation | Résultat |
| --- | --- |
| Les trois services `healthy` | « Services sains : mongo api web. Application disponible sur le service web : http://web:8080/ … », puis la suite des vérifications |
| Un service `unhealthy`, arrêté (`exited`, `dead`) ou en redémarrage | signalé aussitôt, sans attendre la fin du délai |
| Délai `DELAI_SANTE` dépassé (120 s par défaut) | le premier service non sain est signalé |
| Échec de construction des images | « ÉCHEC : la construction des images a échoué. Sortie de la construction : » suivi de la sortie complète ; aucun conteneur démarré |
| Ctrl+C (ou arrêt `TERM`) pendant l'attente | journaux du service attendu, puis arrêt complet |

En cas d'échec, le message nomme le premier service non sain (« ÉCHEC : Le service mongo n'est pas en bonne santé (…) »), affiche ses 50 dernières lignes de journaux (`logs --tail 50 <service>`), puis le script arrête le `up` encore en cours (avec tout son groupe de processus) et supprime conteneurs et volumes du projet (`down -v --remove-orphans`) ; il vérifie enfin qu'aucun conteneur du projet ne reste (sinon « nettoyage incomplet »). Code de sortie : 0 si tout est conforme, 1 en cas d'échec, 2 si `DELAI_SANTE` est invalide, 130/143 après Ctrl+C/`TERM`. Exemple pour une machine lente : `DELAI_SANTE=300 ./scripts/verifier-compose-devpilot.sh`. `FICHIER_SURCHARGE=<fichier.yml>` ajoute un fichier Compose de surcharge (`-f`).

Une fois les services sains, il vérifie de l'intérieur du réseau Compose (aucun port publié) : l'accueil, le script de l'interface référencé sous `/test/les-maths-en-jouant/`, la configuration nginx réellement générée par l'image (`proxy_pass http://api:3000;`, `$host` intact), `/api/sante` via nginx (base connectée) et l'écriture puis la relecture d'une progression dans MongoDB. Le profil de test est dérivé de sa clé par le code embarqué dans l'image `api`. Il arrête ensuite MongoDB, redémarre l'API, vérifie qu'elle réessaie puis redevient prête seule quand la base revient ; enfin il vérifie que l'authentification est active par défaut (MongoDB refuse les requêtes sans identifiants, mot de passe généré présent dans le volume `secrets-mongo`), supprime le compte puis redémarre `mongo` pour reproduire une base existante sans authentification : le compte doit être recréé automatiquement, l'API se reconnecter seule et la progression être relue. Conteneurs et volumes sont supprimés à la fin. Le projet étant fixe, les restes d'un lancement précédent (second lancement sans `down`, script tué par `kill -9`) sont supprimés avant toute autre commande (« Nettoyage préalable : docker compose -p les-maths-en-jouant down --remove-orphans ») ; ne pas lancer deux vérifications en même temps.

Panne forcée (vrai Docker) : `./scripts/forcer-panne-mongo-devpilot.sh [panne|delai|tous]` construit les images, puis lance le script avec un fichier Compose de surcharge qui rend faux le healthcheck de `mongo` : cas `panne` (`["CMD", "false"]`, `unhealthy` en quelques secondes) et cas `delai` (contrôle qui ne conclut jamais, `DELAI_SANTE` de 20 s, `DELAI_CAS_DELAI` pour le changer). Il exige un code non nul, une durée d'au plus `DELAI_SANTE` + 10 s, « Le service mongo n'est pas en bonne santé » et les journaux de `mongo`, aucun conteneur restant (`docker ps -a --filter label=com.docker.compose.project=les-maths-en-jouant`) et aucun processus `docker compose` (`pgrep`). Code 3 si Docker ou `pgrep` est indisponible.

La CI l'exécute à chaque envoi (job `compose-devpilot` : `shellcheck` des scripts de démarrage, vérification complète, puis panne forcée), et `devpilot-verify.sh` lance `shellcheck` (s'il est installé) puis la vérification dès que Docker est utilisable (`scripts/etat-docker.sh` : `pret`) ; sinon il affiche la cause et répète le redéploiement sans Docker (`DOCKER_VERIFICATION=0` : étape Docker désactivée, répétition faite ; `DOCKER_OBLIGATOIRE=1` : échec si Docker est inutilisable). Nécessite Docker Compose v2 (toute version). Le diagnostic d'origine sous WSL2 (versions de Docker, texte exact de l'erreur) est consigné dans [diagnostic-wsl2.md](diagnostic-wsl2.md).

### Preuve sur le poste WSL2 (« Tester l'application »)

Sur le poste du décideur (WSL2, dépôt sous `~/`, Docker Desktop avec intégration WSL, Node.js 22, `curl`) :

```bash
./scripts/preuve-wsl2-redeploiement.sh
```

Le script clone le dernier commit sous `~/` avec `core.autocrlf=true` et sans `.env`, lance deux fois « Tester l'application » (`docker compose -p les-maths-en-jouant -f docker-compose.devpilot.yml up -d --build`, sans arrêt entre les deux), attend les trois services `healthy` (`mongo`, `api`, `web`), mesure la durée, relève `docker compose -p les-maths-en-jouant ps` et le code HTTP de l'accueil par `curl`. Le port 8080 de `web` est publié sur `127.0.0.1:8090` par une surcharge temporaire (hors dépôt) et `scripts/relais-prefixe.mjs` sert l'application sous `http://127.0.0.1:8091/test/les-maths-en-jouant/` en retirant le préfixe, comme le proxy DevPilot. Il lance ensuite les tests e2e Playwright contre ces services (`E2E_URL`, Chromium par défaut, `E2E_NAVIGATEURS` pour d'autres), arrête les services, joue la panne simulée de `mongo` (`scripts/forcer-panne-mongo-devpilot.sh panne`) puis relève `docker ps -a`. Il écrit enfin [preuves/wsl2-redeploiement.md](preuves/wsl2-redeploiement.md) (tableau des critères, sorties brutes, dossier personnel remplacé par `~`, refusé si le mot de passe MongoDB y apparaît) : il ne reste qu'à versionner ce fichier.

Variables : `SORTIE_PREUVE` (fichier écrit), `DOSSIER_CLONE` (défaut `$HOME`), `PORT_WEB_PREUVE` (8090), `PORT_RELAIS_PREUVE` (8091), `DELAI_SANTE` (120 s), `E2E_NAVIGATEURS` (`chromium`). Codes : 0 tous critères conformes, 1 au moins un non conforme, 2 `DELAI_SANTE` invalide, 3 Docker inutilisable (rien n'est écrit). Contre ces services, `apiReelle.e2e.js` passe par nginx, l'API et MongoDB réels.

### Preuve MongoDB 4.4 sur le poste WSL2

Complément de la preuve précédente (dont elle est la pièce jointe) : MongoDB 4.4.29 en bonne santé et toute la suite de tests au vert sur le poste du décideur (WSL2, dépôt sous `~/`, Docker Desktop avec intégration WSL, Node.js 22) :

```bash
./scripts/preuve-mongodb-44.sh
```

Le script fait `docker compose down -v --remove-orphans` des projets `lmej-test`, `lmej-e2e` et `les-maths-en-jouant`, clone le dernier commit sous `~/` (`core.autocrlf=true`, sans `.env`), puis lance la commande unique de test `./scripts/tests-conteneurs.sh`. Pendant l'étape des tests, il relève l'état de `mongo` (image `mongo:4.4.29`, santé `healthy` lue par `docker inspect`, `db.version()`, ligne « Build Info » des journaux) ; la sortie Vitest doit afficher « Serveur MongoDB des tests d'intégration : 4.4.x » et « Tous les tests Vitest passent. ». Il relance aussitôt la même commande, sans nettoyage manuel (code 0, aucun conflit de port, aucun reste). Il démarre ensuite le conteneur de `scripts/mongo-e2e.sh` et exécute le test buildInfo `server/test/versionE2e.integration.test.js` avec `MONGODB_URI_E2E` vers ce conteneur (`VERSION_E2E_OBLIGATOIRE=1`). Enfin il suspend `mongod` pendant l'attente du démarrage (`./scripts/forcer-echecs-conteneurs.sh attente-mongo`) : le conteneur doit passer `unhealthy`, l'attente s'arrêter d'elle-même (avant `DELAI_DEMARRAGE`), le message nommer `mongo`, et aucun conteneur, volume ni processus Compose ne doit rester. Il écrit [preuves/mongodb-44-wsl2.md](preuves/mongodb-44-wsl2.md) (statut, tableau des 8 critères, sorties, dossier personnel remplacé par `~`) : il ne reste qu'à versionner ce fichier.

Variables : `SORTIE_PREUVE` (fichier écrit), `DOSSIER_CLONE` (défaut `$HOME`). Codes : 0 tous critères conformes, 1 au moins un non conforme, 3 Docker inutilisable (rien n'est écrit). Le cas `attente-mongo` se lance aussi seul ; il fait partie des cas par défaut et de `--verifier` (donc du job CI `echecs-forces`, vrai Docker). Le job CI `preuve-mongodb-44` rejoue tout ce script avec le Docker du runner (Linux, pas WSL2) et garde le fichier produit en artefact `preuve-mongodb-44` : il ne remplace pas la preuve versionnée du poste WSL2. Sous GitHub Actions, le script publie son statut et chaque critère non conforme en annotations (`preuve-mongodb-44`, avec un extrait de la sortie concernée), lisibles sans jeton GitHub.

### Preuve de mise en service sur le poste WSL2

Preuve datée, sur la machine de l'équipe, que l'application complète tourne et revient seule après un redémarrage. Le poste redémarrant entre deux relevés, elle se fait en trois commandes, depuis le dépôt cloné sous `~/`, sans modification locale :

```bash
./scripts/preuve-mise-en-service.sh initial
# Docker Desktop : « Restart », sans relancer l'application
./scripts/preuve-mise-en-service.sh apres-docker
# PowerShell : wsl --shutdown, puis rouvrir WSL, sans relancer l'application
./scripts/preuve-mise-en-service.sh apres-wsl
```

- `initial` refuse de démarrer (code 4, rien lancé) si les stories #215, #216, #217 et #219 ne sont pas dans l'historique, si un processus Compose tourne ou si des conteneurs des projets `lmej-test`, `lmej-e2e`, `les-maths-en-jouant`, `maths-clone` ou `lmej-sonde` sont en cours (exécution bloquante). Il lance ensuite `./demarrer-app.sh`, puis relève `/proc/cpuinfo` filtré sur AVX, `docker version`, `docker compose version`, `db.version()` (4.4.29 attendu ; ce relevé unique valide aussi la story #218), `docker compose ps` (mongo, api, web = nginx « healthy »), `curl -i` de `/api/sante` et de l'accueil (200), la capture de l'accueil, `client/e2e/apiReelle.e2e.js` avec `E2E_URL` sur l'accueil réel (Chromium, `E2E_NAVIGATEURS` pour d'autres), `docker compose port mongo 27017` (vide) et `ss -ltn` (sans 27017).
- `apres-docker` et `apres-wsl` ne démarrent rien : ils attendent la santé (`DELAI_SANTE`, 300 s), relèvent `docker compose ps`, les codes HTTP et les dates de démarrage des conteneurs, horodatés. Conformes seulement si les conteneurs ont redémarré après le relevé précédent, si `./demarrer-app.sh` n'a pas été relancé (journal `journaux/demarrage-app.log` inchangé) et, pour `apres-wsl`, si le noyau WSL a redémarré (`btime` de `/proc/stat`).
- Chaque relevé note le hash du commit testé et exige un arbre propre hors du dossier de preuves ; il est refusé (rien copié) si le mot de passe MongoDB apparaît dans les sorties. `docs/preuves/mise-en-service/README.md` est réécrit à chaque phase (statut `EN COURS`, `CONFORME` ou `NON CONFORME`, tableau des critères) après `./scripts/gitleaks.sh --fichiers` sur le dossier. `./scripts/preuve-mise-en-service.sh rediger` le réécrit seul. Il ne reste qu'à versionner le dossier.

Codes : 0 conforme, 1 critère non conforme ou secret trouvé, 2 usage ou phase précédente absente, 3 Docker inutilisable, 4 prérequis non remplis.

### Preuve du démarrage contrôlé et des commandes du README

Constat réel de `./demarrer-app.sh` et des cinq blocs de la section « Lancer l'application » du `README.md`, exécutés tels quels (extraits du README, `bash -c` à la racine d'un clone neuf `DOSSIER_CLONE`, défaut `~/lmej-preuve-demarrer-app`, `core.autocrlf=true`, sans `.env`) avec le vrai Docker :

```bash
./scripts/preuve-demarrer-app.sh releve
# PowerShell : wsl --shutdown, puis rouvrir WSL, sans rien relancer
./scripts/preuve-demarrer-app.sh apres-wsl
```

- `releve` refuse (code 4, rien lancé ni effacé) si le dépôt a des modifications locales, si le clone existe, si des conteneurs ou le volume `maths-en-jouant-app_donnees-mongo` existent (données de l'application : la preuve n'efface jamais ce qu'elle n'a pas créé) ou si les ports 8080/8081 sont occupés. Il relève ensuite la sortie brute de `docker info --format '{{.OperatingSystem}}'`, occupe le port 8080 (code 5 et « Aucun conteneur créé » attendus), joue le bloc 1 (port publié interrogé par `curl` et `docker compose port web 8080`), le bloc 2 (`APP_PORT=8081`), la commande d'arrêt du README (volume gardé), réécrit le volume (créé par la preuve) avec la version 8 de MongoDB, relance `./demarrer-app.sh` (code 62, **libellé exact** du journal de mongo relevé, volume gardé), joue le bloc 3 (remise à zéro), puis le bloc 4 si Docker est installé dans WSL sans section `[boot]`, et le bloc 5 aussitôt hors WSL.
- `apres-wsl` (WSL seulement) ne lance rien avant son constat : noyau redémarré (`btime`), Docker et `mongo`/`api`/`web` revenus seuls et sains, accueil 200 ; puis bloc 5 (Docker dans WSL) ou bloc 1 (Docker Desktop), avec le message « … Docker redémarrera avec WSL. » ou « Docker Desktop détecté » attendu.
- Le dossier `docs/preuves/demarrer-app/` (`DOSSIER_PREUVE`) reçoit `README.md` (statut `EN ATTENTE`, `EN COURS`, `CONFORME` ou `NON CONFORME`, commit testé, tableau des critères), `criteres.txt`, `1-releve/` et `2-apres-wsl/` (sorties brutes, dossier personnel remplacé par `~`). `rediger` réécrit seulement le `README.md`. Le job CI `demarrer-app` lance `releve` sur un runner Linux (artefact `preuve-demarrer-app`).

Codes : 0 conforme (ou en cours sans écart), 1 critère non conforme, 2 usage ou relevé absent, 3 Docker inutilisable (rien d'écrit), 4 prérequis non remplis.

### Constat de la commande du bouton DevPilot

Les scripts ci-dessus rejouent `docker compose -p les-maths-en-jouant -f docker-compose.devpilot.yml up -d --build`. Pour vérifier que c'est bien la commande du bouton « Tester l'application » : cliquer sur le bouton, puis, services démarrés :

```bash
./scripts/constater-bouton-devpilot.sh
```

Il relit les étiquettes Compose des conteneurs créés par le bouton (`com.docker.compose.project`, `.project.config_files`, `.project.working_dir`, `.service`), les compare (nom de projet, fichier Compose seul, services `mongo`/`api`/`web`, dossier de travail unique) et écrit [preuves/bouton-devpilot.md](preuves/bouton-devpilot.md). Codes : 0 conforme, 1 écart (nommé dans le fichier), 2 aucun conteneur du bouton trouvé, 3 Docker inutilisable (rien n'est écrit dans ces deux cas). Arrêter ensuite les services du bouton avant `preuve-wsl2-redeploiement.sh` (même nom de projet).

## Sauvegarde

Les données (collections `comptes`, `profils` ; par profil d'enfant : `progressions` (niveau, dernière série et cumul des réponses par opération), `reglages` (opérations actives, sons), `albums` (autocollants obtenus) ; `migrations` : marqueur de la migration des données sans profil) sont stockées dans le volume `donnees-mongo`. Pour une sauvegarde :

```bash
docker compose exec mongo mongodump --archive > sauvegarde.archive
```

Pour restaurer :

```bash
docker compose exec -T mongo mongorestore --archive < sauvegarde.archive
```

Reprise des données d'une installation antérieure au projet fixe `maths-en-jouant-app` (volumes au nom du dossier du clone, ici `math-enfant`) : démarrer seulement l'ancienne base, l'exporter, l'arrêter (sans `-v`), puis restaurer dans l'application démarrée :

```bash
docker compose -p math-enfant up -d mongo
docker compose -p math-enfant exec mongo mongodump --archive > reprise.archive
docker compose -p math-enfant stop mongo
docker compose exec -T mongo mongorestore --archive < reprise.archive
```

Les anciens volumes ne sont jamais effacés par l'application ; une fois la reprise vérifiée, `docker volume rm math-enfant_donnees-mongo math-enfant_secrets-mongo` les supprime.

## Migration des données sans profil

Les données enregistrées avant les profils d'enfants sont rangées **une seule fois** dans le premier profil créé par le premier compte de l'installation (détail : [04-api.md](04-api.md), « Migration des données sans profil »). La migration se lance seule au démarrage de l'API et après chaque création de profil ; rien n'est effacé et la relancer est sans effet. Lancement manuel (affiche le nombre de documents avant et après) :

```bash
docker compose exec api node src/migrer.js
```

Codes de sortie : 0 faite ou déjà faite, 2 en attente (aucun profil d'enfant encore créé), 1 échec. Faire une sauvegarde (ci-dessus) avant, par prudence. Côté navigateur, les progrès gardés sur l'appareil avant les profils sont rangés dans le premier profil du compte connecté, la première fois que « Mes enfants » est affiché.

## Anciens progrès d'un appareil sans clé

Un appareil d'une très ancienne version (sans clé d'ancien profil) ou dont le stockage du navigateur a été vidé ne peut pas prouver ses anciens progrès : l'application refuse de les rattacher depuis l'appareil. L'exploitant, qui a accès au serveur, les rattache à la demande d'un parent qu'il a reconnu (par exemple par l'adresse e-mail de son compte) :

```bash
docker compose exec api node src/anciensProgres.js lister
docker compose exec api node src/anciensProgres.js profils parent@exemple.fr
docker compose exec api node src/anciensProgres.js rattacher <ancien profil> <profil d'enfant>
```

- `lister` : anciens profils encore sur le serveur, le plus récemment joué d'abord (code — celui que l'espace parent de l'appareil affiche —, date du dernier jeu, niveaux, calculs, autocollants).
- `profils` : profils d'enfants du compte parent (identifiant et surnom).
- `rattacher` : ajoute les anciens progrès au profil d'enfant choisi, sans rien écraser (niveau le plus haut, calculs et autocollants additionnés, réglages de l'enfant gardés) ; un profil d'enfant actuel n'est jamais touché.

Codes de sortie : 0 fait, 2 usage, identifiant illisible ou refus (profil actuel, profil d'enfant inconnu, rien à rattacher), 1 échec (base injoignable). Faire une sauvegarde avant, par prudence.
