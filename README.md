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

Avec Docker seulement (MongoDB 8, API, interface et toute la suite Vitest dans des conteneurs) :

```bash
cp .env.example .env
npm run test:docker
```

Code de sortie 0 si tous les tests passent ; les conteneurs sont supprimés à la fin. Étapes séparées (mêmes
commandes que la CI) : `npm run test:docker:construire`, `test:docker:demarrer`, `test:docker:tester`,
`test:docker:nettoyer`.

## Sécurité

Ne jamais publier le fichier `.env` : il est ignoré par Git et peut contenir des mots de passe.
Seul le modèle `.env.example`, sans valeur sensible, est versionné.
MongoDB est protégé par mot de passe dès le premier lancement : il est généré automatiquement dans le volume
Docker `secrets-mongo`, sans rien renseigner.

## Documentation

Voir le dossier [docs](docs/README.md) : guide utilisateur, installation, architecture et API.
