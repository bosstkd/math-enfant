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
cp .env.example .env
docker compose up --build
```

Ouvrir ensuite l'application dans le navigateur : <http://localhost:8080>

Arrêt : `Ctrl+C`, puis `docker compose down` (les données restent dans le volume `donnees-mongo`).

## Tests

Les tests Vitest se lancent avec Node.js 22 et npm :

```bash
(cd server && npm ci && npm test)
(cd client && npm ci && npm test)
```

Ou tout vérifier d'un coup (tests + build) : `./devpilot-verify.sh`.

## Lancer les tests en conteneurs

Toute la suite de tests (Vitest du serveur et du client) tourne dans des conteneurs, contre une vraie base
MongoDB 8 (image `mongo:8`), sans rien installer d'autre. La CI GitHub Actions lance la même commande
(`npm run test:docker`, étape par étape : `test:docker:construire`, `test:docker:demarrer`,
`test:docker:tester`, `test:docker:nettoyer`).

Prérequis :

- Docker
- Docker Compose v2 (commande `docker compose`)
- npm (Node.js 22) pour lancer la commande ; sans npm : `bash scripts/tests-docker.sh`

Depuis la racine d'un clone neuf :

```bash
cp .env.example .env
npm run test:docker
```

Code de sortie 0 si tous les tests passent. Les conteneurs et leurs volumes sont supprimés à la fin, même en
cas d'échec. Le démarrage des conteneurs est limité à 300 secondes (`DELAI_DEMARRAGE=600 npm run test:docker`
pour une machine lente). Cette procédure est exécutée telle quelle par la CI et par `./devpilot-verify.sh` si
Docker est disponible (`scripts/verifier-readme-tests-docker.sh`).

Si un conteneur échoue, le service en cause et ses 50 dernières lignes de logs sont affichés. Pour relire
l'erreur à loisir, lancer les étapes une à une puis lire les logs du service (`mongo`, `api`, `front`) :

```bash
npm run test:docker:construire
npm run test:docker:demarrer
docker compose -f docker-compose.test.yml logs <service>
```

Tout arrêter et supprimer (conteneurs, réseau, volumes de test) :

```bash
docker compose -f docker-compose.test.yml down -v
```

Toujours garder `-f docker-compose.test.yml` : sans lui, `docker compose down -v` viserait l'application
(`docker-compose.yml`) et effacerait ses données.

## Sécurité

Ne jamais publier le fichier `.env` : il est ignoré par Git et peut contenir des mots de passe.
Seul le modèle `.env.example`, sans valeur sensible, est versionné.
MongoDB est protégé par mot de passe dès le premier lancement : il est généré automatiquement dans le volume
Docker `secrets-mongo`, sans rien renseigner.

## Documentation

Voir le dossier [docs](docs/README.md) : guide utilisateur, installation, architecture et API.
