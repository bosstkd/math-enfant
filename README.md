# Les Maths en Jouant

Application web éducative de mathématiques, en français, pour les enfants de 6 à 10 ans.
Elle fait découvrir pas à pas l'addition, la soustraction, la multiplication et la division
avec des exercices en forme de jeux, des explications illustrées et un espace parent.

## Technologies

- React (interface)
- Node.js (API Express)
- MongoDB (sauvegarde des progrès)
- Vitest (tests)
- Docker Compose (lancement)
- GitHub Actions (intégration continue)

## Pré-requis

- Docker
- Docker Compose

## Lancement

```bash
git clone https://github.com/bosstkd/math-enfant.git
cd math-enfant
cp .env.example .env   # facultatif : sans .env, chaque réglage a sa valeur par défaut
docker compose up --build
```

Ouvrir ensuite l'application dans le navigateur : <http://localhost:8080>

Ports de l'hôte réglables dans `.env` : `PORT_FRONT` (interface, 8080) et `PORT_SERVEUR` (API, 3000). MongoDB n'est jamais publié : un MongoDB déjà lancé sur le port 27017 du poste ne gêne pas. Relancer `docker compose up --build` sans `down` préalable fonctionne.

Arrêt : `Ctrl+C`, puis `docker compose down` (les données restent dans le volume `donnees-mongo`).

## Version de MongoDB

MongoDB 4.4.29 est la seule version utilisée, partout : application (`mongo/Dockerfile`), tests en conteneurs et
CI (image `mongo:4.4.29`), base temporaire des tests locaux. Le shell d'administration est le client `mongo` fourni
avec cette version.

Contrainte AVX : les versions 5 et suivantes de MongoDB exigent un processeur exposant les instructions AVX ; sur
certains postes Windows (WSL2), l'hyperviseur ne les expose pas et la base s'arrête dès son lancement. MongoDB
4.4.29 démarre sans AVX : c'est la raison de ce choix.

Données créées par une version plus récente (par exemple la version 8 de MongoDB, utilisée auparavant) : MongoDB
4.4.29 refuse de les ouvrir et le service `mongo` ne démarre pas (il s'arrête ou reste « unhealthy », journal :
`docker compose logs mongo`). Purger le volume de données, puis relancer :

```bash
docker compose down -v
docker compose up --build
```

`down -v` supprime les volumes du projet (`donnees-mongo`, `secrets-mongo`) : les progrès enregistrés sur ce poste
sont effacés (le navigateur de l'enfant garde sa propre copie locale), et un nouveau mot de passe MongoDB est
généré. Même commande pour l'environnement DevPilot :
`docker compose -p les-maths-en-jouant -f docker-compose.devpilot.yml down -v`.

Fin de vie : MongoDB 4.4 n'est plus maintenu par son éditeur (aucun correctif de sécurité). Une montée de version
est obligatoire avant toute mise en production : dette ouverte dans
[docs/05-dette-technique.md](docs/05-dette-technique.md#mongodb-44-en-fin-de-vie).

En CI : le job `tests` démarre le service `mongo` (`mongo:4.4.29`) de `docker-compose.test.yml` par la commande
unique ci-dessous et attend qu'il soit sain (« healthy ») ; le job `e2e` démarre ce même service, publié sur
127.0.0.1 (`scripts/mongo-e2e.sh`, `docker-compose.e2e.yml`), et y branche l'API des tests Playwright
(`MONGODB_URI_E2E`, `E2E_MONGO_OBLIGATOIRE=1`). Les journaux des deux jobs affichent la version du serveur (4.4.x),
exigée par les tests.

## Tests

Les tests Vitest se lancent avec Node.js 22 et npm :

```bash
(cd server && npm ci && npm test)
(cd client && npm ci && npm test)
```

Tests Playwright (vrais navigateurs, Chromium, Firefox et WebKit) : `(cd client && npm run test:e2e)`. En CI, ils
tournent dans le job séparé `e2e` (un par navigateur), distinct du job `tests` (Vitest en conteneurs).

Ou tout vérifier d'un coup (tests + build) : `./devpilot-verify.sh`.

## Lancer les tests en conteneurs

Toute la suite Vitest (serveur et client) tourne dans des conteneurs, contre une vraie base MongoDB 4.4.29
(image `mongo:4.4.29`, seule version du dépôt, démarre sans AVX), sans rien installer d'autre que Docker. La CI GitHub Actions (job `tests`) lance la même
commande, `./scripts/tests-conteneurs.sh`, et aucune autre commande Vitest. Les tests Playwright (vrais navigateurs)
tournent à part, dans le job CI séparé `e2e` (hors conteneurs, voir « Tests » ci-dessus).

Prérequis :

- Docker (sous Windows : Docker Desktop avec l'intégration WSL activée pour la distribution utilisée,
  réglage « Resources > WSL integration »)
- Docker Compose v2 (commande `docker compose`, pas `docker-compose`)
- Dépôt cloné dans le système de fichiers Linux (par exemple `~/`), pas sous `/mnt/c`
- Aucun fichier `.env` requis

Depuis la racine d'un clone neuf, sans fichier `.env` (chaque variable a une valeur de test par défaut ;
un `.env` copié de `.env.example` donne les mêmes valeurs) :

```bash
./scripts/tests-conteneurs.sh
```

Code de retour attendu : `0` si tous les tests passent (`echo $?` affiche `0`) ; différent de `0` si un test
échoue ou si un service ne démarre pas. Équivalent : `npm run test:docker`. La commande se relance autant de fois
que voulu, sans nettoyage manuel : elle supprime d'abord les restes d'un lancement précédent, puis, à la fin (même
en cas d'échec), les conteneurs et volumes du projet Compose `lmej-test`. Aucun port n'est publié (réseau
interne) : un MongoDB local déjà démarré sur le port 27017 ne gêne pas. Le démarrage des conteneurs est limité à
300 secondes (`DELAI_DEMARRAGE=600 ./scripts/tests-conteneurs.sh` pour une machine lente). Cette procédure est
exécutée telle quelle par la CI et par `./devpilot-verify.sh` si Docker est disponible
(`scripts/verifier-readme-tests-docker.sh`).

Lire un message d'échec : chercher la ligne qui commence par `ÉCHEC :` (sortie d'erreur) ; en CI, elle apparaît
aussi en annotation `::error::` du job `tests`.

- `ÉCHEC : service <nom> (état, code, santé)` : le service nommé (`mongo`, `mongo-compat`, `api`, `front`, `tests`)
  ne démarre pas ou s'est arrêté ; suivent l'état des conteneurs (`docker compose -p lmej-test ps`) et les 50
  dernières lignes de logs de ce service, affichés avant tout nettoyage.
- `ÉCHEC : service <nom> (construction de l'image…)` : l'image de ce service ne se construit pas.
- `Délai de démarrage dépassé (n s)` (code 124) : relancer avec un `DELAI_DEMARRAGE` plus grand.
- `Docker inutilisable (<état>) : conseil` : Docker absent, arrêté ou sans droits, signalé avant toute construction.
- Sinon, un test Vitest a échoué : son nom et l'assertion en échec figurent dans la sortie `=== Tests Vitest`.

Pour relire l'erreur à loisir, lancer les étapes une à une puis lire les logs du service (`mongo`, `api`, `front`) :

```bash
./scripts/tests-conteneurs.sh construire
./scripts/tests-conteneurs.sh demarrer
docker compose -p lmej-test -f docker-compose.test.yml logs <service>
```

Tout arrêter et supprimer (conteneurs, réseau, volumes de test) :

```bash
docker compose -p lmej-test -f docker-compose.test.yml down -v
```

Toujours garder `-p lmej-test -f docker-compose.test.yml` : sans eux, `docker compose down -v` viserait l'application
(`docker-compose.yml`) et effacerait ses données.

Sous Windows (WSL2) : les scripts `.sh` gardent des fins de ligne LF et leur droit d'exécution (`.gitattributes`),
à condition de cloner depuis le terminal WSL. MongoDB 4.4.29 démarre aussi sur un processeur sans AVX.

Preuves à joindre (poste WSL2 ou Linux dont Docker est utilisable) : `./scripts/preuves-docker.sh` clone le dépôt
sous `~`, lance la commande deux fois de suite puis une troisième fois avec un MongoDB local sur 27017, et range
dans un dossier les sorties, les codes et les restes `docker ps -a` / `docker volume ls` (vides attendus). La CI
produit le même dossier à chaque envoi (artefact `preuves-docker`).

## Sécurité

Ne jamais publier le fichier `.env` : il est ignoré par Git et peut contenir des mots de passe.
Seul le modèle `.env.example`, sans valeur sensible, est versionné.
MongoDB est protégé par mot de passe dès le premier lancement : il est généré automatiquement dans le volume
Docker `secrets-mongo`, sans rien renseigner.

## Documentation

Voir le dossier [docs](docs/README.md) : guide utilisateur, installation, architecture et API.
