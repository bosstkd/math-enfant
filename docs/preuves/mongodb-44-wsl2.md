# Preuve : MongoDB 4.4 en bonne santé sur le poste WSL2

Statut : EN ATTENTE

Cette preuve n'a pas encore été produite : elle exige le vrai Docker du poste du décideur (WSL2), indisponible dans
l'environnement de développement automatisé. Aucune sortie n'est inventée ici. Elle est la pièce jointe de la preuve
#209 ([wsl2-redeploiement.md](wsl2-redeploiement.md)).

Validation de la story #218 : par la preuve de mise en service ([mise-en-service/README.md](mise-en-service/README.md)),
qui relève une seule fois la version du serveur MongoDB (`db.version()` = 4.4.29) sur le poste ; aucun second relevé
n'est exigé ici.

## Produire la preuve

Sur le poste, dans l'espace Linux de WSL (dépôt cloné sous `~/`, pas sous `/mnt/c`), Docker Desktop démarré avec
l'intégration WSL, Node.js 22 installé :

```bash
./scripts/preuve-mongodb-44.sh
```

Le script remplace ce fichier par la preuve réelle (sorties brutes, sans secret, dossier personnel remplacé par `~`),
puis affiche le statut : code 0 si tous les critères sont conformes. Il suffit ensuite de versionner ce fichier.

Ce qu'il exécute :

1. `docker compose down -v --remove-orphans` des projets `lmej-test`, `lmej-e2e` et `les-maths-en-jouant` ;
2. une copie neuve du dépôt (`git clone --config core.autocrlf=true`, sous `~/`, sans `.env`) ;
3. la commande unique de test `./scripts/tests-conteneurs.sh` ; pendant l'étape des tests, l'état de `mongo` est
   relevé : image `mongo:4.4.29`, santé `healthy` (`docker inspect`), `db.version()` et ligne « Build Info » des
   journaux ; la sortie Vitest doit afficher « Serveur MongoDB des tests d'intégration : 4.4.x » et
   « Tous les tests Vitest passent. » ;
4. un second lancement enchaîné aussitôt, sans nettoyage manuel : code 0, aucun conflit de port, rien ne reste ;
5. le conteneur de `scripts/mongo-e2e.sh demarrer` (healthy, version 4.4.x affichée), puis le test buildInfo
   `server/test/versionE2e.integration.test.js` avec `MONGODB_URI_E2E` pointant vers ce conteneur ;
6. `mongod` suspendu pendant l'attente du démarrage (`scripts/forcer-echecs-conteneurs.sh attente-mongo`) : le
   conteneur passe `unhealthy`, l'attente s'arrête avant son délai, le message nomme le service `mongo`, puis aucun
   conteneur, volume ni processus Compose ne reste.

## Contenu attendu

Tableau des critères, versions de Docker et de Docker Compose, sortie du nettoyage préalable, état de `mongo` et
lignes essentielles de chaque lancement, sortie du test buildInfo, sortie de l'arrêt forcé et restes constatés.
