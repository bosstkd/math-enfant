# Preuve : Tester l'application sur le poste WSL2

Statut : EN ATTENTE

Cette preuve n'a pas encore été produite : elle exige le vrai Docker du poste du décideur (WSL2), indisponible dans
l'environnement de développement automatisé (accès au démon Docker refusé). Aucune sortie n'est inventée ici.

## Produire la preuve

Sur le poste, dans l'espace Linux de WSL (dépôt cloné sous `~/`, pas sous `/mnt/c`), Docker Desktop démarré avec
l'intégration WSL, Node.js 22 et `curl` installés :

```bash
./scripts/preuve-wsl2-redeploiement.sh
```

Le script remplace ce fichier par la preuve réelle (sorties brutes, sans secret, dossier personnel remplacé par `~`),
puis affiche le statut : code 0 si tous les critères sont conformes. Il suffit ensuite de versionner ce fichier.

Ce qu'il exécute, sur un clone neuf (`git clone --config core.autocrlf=true`, sous `~/`, sans `.env`) :

1. « Tester l'application » deux fois de suite : `docker compose -p les-maths-en-jouant -f docker-compose.devpilot.yml up -d --build`,
   attente des trois services `healthy` (`mongo`, `api` = server, `web` = front), durée mesurée, sortie de
   `docker compose -p les-maths-en-jouant ps`, puis `curl -s -o /dev/null -w '%{http_code}'` sur l'adresse du front
   (`http://127.0.0.1:8091/test/les-maths-en-jouant/`, relais qui retire le préfixe comme le proxy DevPilot) ;
2. les tests e2e Playwright contre ces services démarrés (`E2E_URL`, Chromium par défaut, `E2E_NAVIGATEURS` pour les trois),
   dont `client/e2e/apiReelle.e2e.js` qui passe par nginx, l'API et MongoDB réels (aucune interception) ;
3. la panne simulée de mongo (`scripts/forcer-panne-mongo-devpilot.sh panne`) : message nommant mongo, ses journaux,
   durée, puis `docker ps -a` ;
4. le nettoyage complet (conteneurs, volumes, clone).

## Contenu attendu

Tableau des critères, versions de Docker et de Docker Compose, sorties de ps et de curl pour chaque clic, durée du
démarrage, sortie des tests e2e, sortie de la panne simulée et résultat de `docker ps -a` après l'échec.

La commande lancée par le bouton DevPilot lui-même se constate à part, après un clic sur le bouton :
`./scripts/constater-bouton-devpilot.sh` (voir [bouton-devpilot.md](bouton-devpilot.md)).

## Pièce jointe : MongoDB 4.4

La preuve que MongoDB 4.4.29 démarre en bonne santé et que toute la suite de tests passe sur ce même poste (commande
unique de test, deux lancements enchaînés, test buildInfo, mongo suspendu pendant l'attente) se produit à part avec
`./scripts/preuve-mongodb-44.sh` : voir [mongodb-44-wsl2.md](mongodb-44-wsl2.md).

## Backlog

Les éléments #201 et #203 seront marqués terminés, avec un lien vers ce fichier, quand son statut sera CONFORME.
