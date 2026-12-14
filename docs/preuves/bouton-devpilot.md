# Constat : commande du bouton « Tester l'application »

Statut : EN ATTENTE

Ce constat n'a pas encore été produit : il exige un clic sur le bouton DevPilot « Tester l'application » et le vrai
Docker du poste (indisponible dans l'environnement de développement automatisé). Aucune sortie n'est inventée ici.

## Produire le constat

1. Cliquer sur « Tester l'application » dans DevPilot et attendre que l'application réponde.
2. Pendant que les services tournent, dans l'espace Linux du poste (WSL2), depuis ce dépôt :

```bash
./scripts/constater-bouton-devpilot.sh
```

Le script relit les étiquettes que Docker Compose pose sur chaque conteneur créé par le bouton (nom de projet,
fichiers de configuration, dossier de travail, service) et les compare à la commande rejouée par
`scripts/preuve-wsl2-redeploiement.sh` et `scripts/verifier-compose-devpilot.sh` :
`docker compose -p les-maths-en-jouant -f docker-compose.devpilot.yml up -d --build` (services `mongo`, `api`, `web`).
Il remplace ce fichier par le constat (code 0 si conforme, 1 en cas d'écart, 2 si aucun conteneur du bouton n'est
trouvé). Il suffit ensuite de versionner ce fichier, puis d'arrêter les services du bouton avant de lancer
`./scripts/preuve-wsl2-redeploiement.sh` (même nom de projet).

## Contenu attendu

Statut, tableau des critères (nom de projet, fichier Compose seul, services mongo/api/web, dossier de travail
unique), étiquettes relevées et sortie de `docker compose ls --all`.
