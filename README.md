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
- npm (Node.js 22) pour lancer la commande ; sans npm : `bash scripts/tests-conteneurs.sh`

Depuis la racine d'un clone neuf, sans fichier `.env` (chaque variable a une valeur de test par défaut ;
un `.env` copié de `.env.example` donne les mêmes valeurs) :

```bash
npm run test:docker
```

Code de sortie 0 si tous les tests passent, différent de 0 si un test échoue. La commande se relance autant de
fois que voulu, sans nettoyage manuel : elle supprime d'abord les restes d'un lancement précédent, puis, à la fin
(même en cas d'échec), les conteneurs et volumes du projet Compose `lmej-test`. Aucun port n'est publié (réseau
interne) : un MongoDB local déjà démarré sur le port 27017 ne gêne pas. Le démarrage des conteneurs est limité à 300 secondes (`DELAI_DEMARRAGE=600 npm run test:docker`
pour une machine lente). Cette procédure est exécutée telle quelle par la CI et par `./devpilot-verify.sh` si
Docker est disponible (`scripts/verifier-readme-tests-docker.sh`).

Si un service ne démarre pas ou s'arrête pendant les tests, la commande affiche, avant de tout nettoyer, une
ligne `ÉCHEC : service <nom>` (état, santé), l'état des conteneurs (`docker compose -p lmej-test ps`) et les 50
dernières lignes de logs de ce service ; une image qui ne se construit pas est nommée de la même façon. Pour relire
l'erreur à loisir, lancer les étapes une à une puis lire les logs du service (`mongo`, `api`, `front`) :

```bash
npm run test:docker:construire
npm run test:docker:demarrer
docker compose -p lmej-test -f docker-compose.test.yml logs <service>
```

Tout arrêter et supprimer (conteneurs, réseau, volumes de test) :

```bash
docker compose -p lmej-test -f docker-compose.test.yml down -v
```

Toujours garder `-p lmej-test -f docker-compose.test.yml` : sans eux, `docker compose down -v` viserait l'application
(`docker-compose.yml`) et effacerait ses données.

Sous Windows (WSL2) : cloner dans le système de fichiers Linux (`~`), pas sous `/mnt/c`. Les scripts `.sh`
gardent des fins de ligne LF (`.gitattributes`). Docker inaccessible (droits, démon arrêté) : la commande le dit
avant toute construction. MongoDB 8 exige un processeur avec AVX : sans AVX, le diagnostic le signale.

## Sécurité

Ne jamais publier le fichier `.env` : il est ignoré par Git et peut contenir des mots de passe.
Seul le modèle `.env.example`, sans valeur sensible, est versionné.
MongoDB est protégé par mot de passe dès le premier lancement : il est généré automatiquement dans le volume
Docker `secrets-mongo`, sans rien renseigner.

## Documentation

Voir le dossier [docs](docs/README.md) : guide utilisateur, installation, architecture et API.
