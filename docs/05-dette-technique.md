# Registre de la dette technique

Dettes techniques ouvertes, à résorber avant les étapes indiquées. Chaque entrée précise son origine, son risque et la condition de sa fermeture. Une dette fermée est retirée du registre (les fermetures récentes sont rappelées en fin de fichier).

| Statut | Dette | Origine | Échéance |
| --- | --- | --- | --- |
| Ouverte | MongoDB 4.4 en fin de vie, sans correctif de sécurité : montée de version obligatoire avant toute mise en production | Story #215 | Avant toute mise en production |
| Ouverte | Preuve MongoDB 4.4 du poste WSL2 non produite | Story #218 | Avant de clore #209 |
| Ouverte | Preuve du démarrage WSL2 avec MongoDB 4.4.29 non produite | Story #219 | Avant de clore #219 |

## MongoDB 4.4 en fin de vie

**MongoDB 4.4 en fin de vie, sans correctif de sécurité : montée de version obligatoire avant toute mise en production.**

- **Constat** : tout le dépôt utilise une seule version, MongoDB 4.4.29 (`FROM mongo:4.4.29` de `mongo/Dockerfile`, image de `docker-compose.test.yml`, `mongod` temporaire des tests). Elle a été retenue parce qu'elle démarre sur un processeur sans instructions AVX (postes WSL2 dont l'hyperviseur ne les expose pas), contrairement aux versions 5 et suivantes.
- **Risque** : la branche 4.4 n'est plus maintenue par MongoDB ; aucune faille découverte ne sera corrigée. Le client `mongo` et la bibliothèque `libssl1.1` dont elle dépend sont eux aussi anciens.
- **Garde-fou en place (story #225)** : l'obligation est vérifiée par le code. Avec `MISE_EN_PRODUCTION=1`, l'API lit la version du serveur (`buildInfo`) à chaque connexion et refuse de démarrer (code 1) si sa branche est en fin de vie (`server/src/versionServeur.js` : branches 7.0 et suivantes admises ; constante à relever quand une branche atteint sa fin de vie). Sans cette variable (développement, tests, DevPilot), un avertissement est écrit dans les journaux. Testé par `server/test/versionServeur.test.js` et, contre le vrai serveur 4.4.29, par `server/test/mongo.integration.test.js`. Aucun fichier Compose du dépôt ne fixe cette variable.
- **Pourquoi elle reste ouverte** : la montée de version elle-même exige des machines avec AVX ; le poste WSL2 du décideur n'en a pas. C'est une décision du responsable du projet, hors de portée d'un développement.
- **Fermeture** : choisir une version maintenue, sur des machines avec AVX ; mettre à jour ensemble le `FROM` de `mongo/Dockerfile`, l'image de `docker-compose.test.yml`, la version figée des tests (`server/e2e/mongoTemporaire.js`, `server/package.json`, `scripts/preparer-mongodb.sh`, `scripts/preparer-mongo-binaires.sh`), les healthchecks et scripts qui utilisent le client `mongo`, puis faire évoluer `server/test/referencesMongo.test.js`, qui refuse aujourd'hui toute autre version. Le garde-fou laisse alors démarrer l'API en production.

## Preuve MongoDB 4.4 du poste WSL2 non produite

- **Constat** : `docs/preuves/mongodb-44-wsl2.md` est « EN ATTENTE » : `./scripts/preuve-mongodb-44.sh` n'a pas tourné sur le poste WSL2 du décideur (aucun Docker dans l'environnement de développement ; aucune sortie n'est inventée).
- **Réduit (story #225)** : le script et le cas `attente-mongo` ne sont plus testés seulement avec un `docker` simulé. La CI les rejoue avec le vrai Docker du runner Linux à chaque passage : job `preuve-mongodb-44` (script complet, fichier produit en artefact `preuve-mongodb-44`) et job `echecs-forces` (`attente-mongo` fait désormais partie des cas par défaut et de la relecture `--verifier`). Le point d'entrée qui suspend `mongod` dans ce cas est en outre exécuté pour de vrai sous `sh` par `server/test/scripts.test.js`.
- **Risque restant** : un comportement propre à Docker Desktop sous WSL2 (état, délai) ne serait découvert qu'au lancement sur le poste.
- **Fermeture** : lancer `./scripts/preuve-mongodb-44.sh` sur le poste WSL2 du décideur et versionner le fichier au statut CONFORME (sinon corriger le critère signalé).

## Preuve du démarrage WSL2 avec MongoDB 4.4.29 non produite

- **Constat** : `docs/preuves/demarrage-wsl2-mongo44.md` est « EN ATTENTE ». Les critères de la story #219 qui exigent le poste du décideur (journal brut de l'échec actuel, `grep -c avx /proc/cpuinfo`, cause confirmée, `docker compose ps` « healthy », capture de l'accueil, exercice joué par `apiReelle.e2e.js` avec `E2E_URL`, progression relue par `mongo --eval`) ne peuvent pas être produits sans Docker ; aucune sortie n'est inventée.
- **En place** : `./scripts/demarrer-dev.sh` (une commande, pré-vérification en lecture seule du volume), `mongo/sonder-volume.sh`, `./scripts/preuve-demarrage-wsl2.sh` (produit le fichier et la capture), testés avec des commandes simulées (`server/test/demarrageDev.test.js`).
- **Risque restant** : le code de sortie et le journal réels de `mongod --queryableBackupMode` 4.4.29 sur un volume de la version 8 de MongoDB ne sont pas observés ici ; si la sonde répondait autre chose que 62, le démarrage continuerait et le service `mongo` échouerait (nommé avec ses journaux) au lieu du message de remise à zéro.
- **Fermeture** : lancer `./scripts/preuve-demarrage-wsl2.sh` (avec `--remise-a-zero` si le volume est incompatible) sur le poste WSL2 du décideur, versionner le fichier et la capture au statut CONFORME, puis fermer #218 comme fusionnée dans #219.

## Dettes fermées par la story #225

- **Service `mongo-compat` redondant** : retiré de `docker-compose.test.yml` avec `MONGODB_URI_TEST_COMPAT` et `MONGO_COMPAT_OBLIGATOIRE`. Son rôle (exemples d'opérateurs exécutés sur une instance neuve) est repris par `server/test/mongo.integration.test.js`, qui rejoue ces exemples dans une base neuve du service `mongo`. Le contrôle de santé exécuté sans Docker vise désormais le service `mongo` (`server/test/santeMongo.integration.test.js`, binaires de `scripts/preparer-mongo-binaires.sh`, variables `MONGO_BINAIRES` et `MONGO_SANTE_OBLIGATOIRE`). Testé par `server/test/deploiement.test.js`.
- **Liste tenue à la main des opérateurs des versions 5.0+ de MongoDB** : `OPERATEURS_MONGO_5` est supprimée. La liste fermée `OPERATEURS_ADMIS` (un exemple exécuté sur MongoDB 4.4.29 par opérateur) s'applique désormais à tout le JavaScript du dépôt — code, tests, scripts, e2e — et non plus au seul code serveur : un opérateur nouveau, quelle que soit sa version, fait échouer `server/test/compatibiliteMongo.test.js`. Rien à tenir à jour quand MongoDB ajoute des opérateurs.
- **Contrôle de santé espacé dans le cas `attente-mongo`** : la copie n'espace plus le healthcheck de `mongo` (commande et délais identiques au dépôt). La course est supprimée par construction : le point d'entrée de `mongo` dans la copie lance l'entrée officielle en tâche de fond et la suspend aussitôt (`kill -STOP`), avant que `mongod` n'écoute ; aucun contrôle ne peut réussir. La marque du cas est écrite par le conteneur dans ses journaux. Testé par `server/test/scripts.test.js` (copie préparée par `--preparer`, point d'entrée exécuté pour de vrai).
