# Registre de la dette technique

Dettes techniques ouvertes, à résorber avant les étapes indiquées. Chaque entrée précise son origine, son risque et la condition de sa fermeture. Une dette fermée est retirée du registre (les fermetures récentes sont rappelées en fin de fichier).

| Statut | Dette | Origine | Échéance |
| --- | --- | --- | --- |
| Ouverte | MongoDB 4.4 en fin de vie, sans correctif de sécurité : montée de version obligatoire avant toute mise en production | Story #215 | Avant toute mise en production |
| Ouverte | Preuve MongoDB 4.4 du poste WSL2 non produite | Story #218 | Avant de clore #209 |
| Ouverte | Preuve du démarrage WSL2 avec MongoDB 4.4.29 non produite | Story #219 | Avant de clore #219 |
| Ouverte | Démarrage avec contrôles préalables non constaté sur le poste WSL2 | Story #221 | Avant de clore #221 |
| Ouverte | Commandes du README « Lancer l'application » non constatées avec le vrai Docker | Story #224 | Avant de clore #224 |
| Ouverte | Compose applicatif résilient et cloisonné non constaté avec le vrai Docker | Story #222 | Avant de clore #222 |
| Ouverte | Volumes d'une installation antérieure au projet fixe non repris automatiquement | Story #222 | Avant la prochaine mise à jour d'un poste déjà installé |
| Ouverte | Mise en service réelle non constatée sur le poste WSL2 | Story #223 | Avant de clore #223, #218 et #222 |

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
- **Validation de #218 (story #223)** : #218 est validée en renvoyant à la preuve de mise en service (`docs/preuves/mise-en-service/README.md`), qui relève une seule fois `db.version()` sur le poste ; aucun second relevé de la version n'est fait.

## Démarrage avec contrôles préalables non constaté sur le poste WSL2

- **Constat d'origine** : `./demarrer-app.sh` (story #221) n'avait été exécuté qu'avec `docker` et `systemctl` simulés (`server/test/demarrerApp.test.js`) : l'environnement de développement n'a ni Docker utilisable ni systemd.
- **Réduit (story #233)** : `./scripts/preuve-demarrer-app.sh releve` exécute le vrai `./demarrer-app.sh` avec le vrai Docker dans un clone neuf : port 8080 occupé par un écouteur (code 5, aucun conteneur), démarrage normal, port publié interrogé depuis l'hôte (`curl` de l'accueil et de `/api/sante`, `docker compose port web 8080`), volume de données réécrit par la version 8 de MongoDB (code 62, volume gardé). Il relève la sortie brute de `docker info --format '{{.OperatingSystem}}'` et le **libellé exact** du journal de mongo. Le job CI `demarrer-app` le lance à chaque passage sur un runner Linux (artefact `preuve-demarrer-app`). Correction associée : `demarrer-app.sh` ne cherchait que `featureCompatibilityVersion` dans le journal de mongo ; il reconnaît désormais les mêmes libellés que la sonde `mongo/sonder-volume.sh` (`MOTIFS_INCOMPATIBLE` : fichiers WiredTiger refusés…), cite la ligne du journal, et les deux listes sont tenues identiques par `demarrerApp.test.js`. Script testé par `server/test/preuveDemarrerApp.test.js`.
- **Risque restant** : sortie de `docker info` sous Docker Desktop et port publié par Docker Desktop vu depuis WSL, observables seulement sur le poste.
- **Fermeture** : sur le poste WSL2, `./scripts/preuve-demarrer-app.sh releve` puis, après `wsl --shutdown`, `./scripts/preuve-demarrer-app.sh apres-wsl` ; versionner `docs/preuves/demarrer-app/README.md` au statut CONFORME (« EN ATTENTE » aujourd'hui, aucune sortie inventée).

## Commandes du README « Lancer l'application » non constatées avec le vrai Docker

- **Constat d'origine** : les 5 blocs de la section (story #224) ne sont rejoués qu'avec `docker`, `systemctl` et `sudo` simulés (`server/test/demarrerApp.test.js`).
- **Réduit (story #233)** : `./scripts/preuve-demarrer-app.sh` extrait ces blocs du README et les exécute **tels quels** (`bash -c`, à la racine d'un clone neuf sans `.env`), avec le vrai Docker : bloc 1, bloc 2 (`APP_PORT=8081`), commande d'arrêt du README (données gardées), bloc 3 (remise à zéro après un vrai volume de la version 8), bloc 4 (`sudo tee -a /etc/wsl.conf`, seulement si Docker est installé dans WSL et sans section `[boot]`), bloc 5 (`sudo systemctl enable --now docker`, après `wsl --shutdown` sur le poste, aussitôt hors WSL). Phase `apres-wsl` : noyau redémarré, Docker et les trois services revenus seuls (constat fait avant toute commande), accueil 200, puis bloc 5 ou bloc 1 (Docker Desktop) avec le message attendu. Le job CI `demarrer-app` exécute tous les blocs avec le vrai Docker du runner.
- **Risque restant** : `wsl --shutdown` et le redémarrage automatique de Docker avec WSL ne peuvent être constatés que sur le poste.
- **Fermeture** : la même preuve (`docs/preuves/demarrer-app/README.md` au statut CONFORME, phases `releve` et `apres-wsl`).

## Compose applicatif résilient et cloisonné non constaté avec le vrai Docker

- **Constat** : `docker-compose.yml` fixe le projet `maths-en-jouant-app`, donne `restart: unless-stopped` à `mongo`, `api` et `web`, ne publie pas `mongo` et lit le port dans `APP_PORT`. C'est vérifié sans Docker par `server/test/deploiement.test.js` (fichier analysé et interpolé, projets et volumes comparés à ceux des tests et des scripts), `demarrerApp.test.js` et `demarrageDev.test.js` (Docker simulé). L'environnement de développement n'a pas Docker.
- **Risque** : un comportement réel non observé (redémarrage effectif après arrêt de Docker Desktop, `docker compose port mongo 27017` vide, `ss -ltn` sans 27017).
- **Fermeture** : sur le poste WSL2, `./demarrer-app.sh`, puis `docker compose port mongo 27017` (aucune sortie), `ss -ltn | grep 27017` (aucune ligne), redémarrage de Docker Desktop (les trois services repartent « healthy »), `./scripts/tests-conteneurs.sh` (les conteneurs et volumes `maths-en-jouant-app` restent intacts : `docker volume ls`).

## Volumes d'une installation antérieure au projet fixe non repris automatiquement

- **Constat** : avant le nom de projet fixe, les volumes portaient le nom du dossier du clone (ex. `math-enfant_donnees-mongo`). Le projet `maths-en-jouant-app` démarre sur des volumes neufs ; les anciens restent sur le poste, jamais effacés, mais ne sont plus lus.
- **Risque** : sur un poste déjà installé, les progrès enregistrés côté serveur semblent perdus (le navigateur de l'enfant garde sa copie locale et la renvoie).
- **Fermeture** : reprise manuelle documentée (`docs/02-installation.md` : `mongodump` sur l'ancien projet, `mongorestore` sur le nouveau), ou script de reprise si plusieurs postes sont concernés.

## Mise en service réelle non constatée sur le poste WSL2

- **Constat** : `docs/preuves/mise-en-service/README.md` est « EN ATTENTE ». La story #223 exige des relevés sur la machine de l'équipe (vrai Docker, redémarrage de Docker, `wsl --shutdown`) que l'environnement de développement ne permet pas ; aucune sortie n'est inventée. Les prérequis présents dans l'historique (#215, #216, #217, #219) sont vérifiés par le script, mais « l'exécution bloquante arrêtée » n'est constatable que sur le poste (aucun processus Compose ni conteneur des projets de test/DevPilot en cours).
- **En place** : `./scripts/preuve-mise-en-service.sh initial|apres-docker|apres-wsl|rediger`, testé avec Docker, curl, Playwright, gitleaks et `./demarrer-app.sh` simulés dans un dépôt Git factice (`server/test/preuveMiseEnService.test.js`).
- **Risque restant** : retour réel des conteneurs après redémarrage de Docker Desktop et après `wsl --shutdown` (politique `restart: unless-stopped`), libellé réel de `docker compose port mongo 27017` sur un port non publié.
- **Fermeture** : lancer les trois phases sur le poste, versionner `docs/preuves/mise-en-service/` au statut CONFORME ; fermer alors aussi #218 (renvoi à cette preuve) et la dette « Compose applicatif résilient et cloisonné non constaté avec le vrai Docker ».

## Preuve du démarrage WSL2 avec MongoDB 4.4.29 non produite

- **Constat** : `docs/preuves/demarrage-wsl2-mongo44.md` est « EN ATTENTE ». Les critères de la story #219 qui exigent le poste du décideur (journal brut de l'échec actuel, `grep -c avx /proc/cpuinfo`, cause confirmée, `docker compose ps` « healthy », capture de l'accueil, exercice joué par `apiReelle.e2e.js` avec `E2E_URL`, progression relue par `mongo --eval`) ne peuvent pas être produits sans Docker ; aucune sortie n'est inventée.
- **En place** : `./scripts/demarrer-dev.sh` (une commande, pré-vérification en lecture seule du volume), `mongo/sonder-volume.sh`, `./scripts/preuve-demarrage-wsl2.sh` (produit le fichier et la capture), testés avec des commandes simulées (`server/test/demarrageDev.test.js`).
- **Réduit (story #226)** : la sonde ne dépend plus du code de sortie de `mongod` et son comportement réel est rejoué en CI sur un vrai volume de la version 8 de MongoDB (job `sonde-volume`, voir les dettes fermées ci-dessous).
- **Risque restant** : un comportement propre à Docker Desktop sous WSL2 et au volume réel du poste (créé avant la story #215) ne serait découvert qu'au lancement sur le poste.
- **Fermeture** : lancer `./scripts/preuve-demarrage-wsl2.sh` (avec `--remise-a-zero` si le volume est incompatible) sur le poste WSL2 du décideur, versionner le fichier et la capture au statut CONFORME ; #218 est validée par la preuve de mise en service (story #223).

## Dettes fermées par la story #220

- **Liste partielle des formats de jetons** : `FORMATS_JETONS` ne reprenait que 8 règles de gitleaks. Elle couvre désormais toutes les règles à expression de la configuration par défaut de gitleaks 8.30.1 (221, hors `generic-api-key` laissée au marqueur `valeur-fictive-…`). Cette configuration est recopiée telle quelle depuis le binaire dans `server/test/defaut.gitleaks.toml` et rejouée en JavaScript par `scripts/regles-gitleaks.mjs` (lecture TOML, traduction des expressions Go, mots-clés, groupe du secret, entropie, exceptions globales et par règle, règles limitées à un type de fichier). `server/test/secrets.test.js` cherche ainsi, sans gitleaks, tout jeton connu de gitleaks sur tous les fichiers texte du dépôt, construit un exemple par règle et, si le binaire est présent, vérifie que le fichier versionné est identique à sa configuration et que gitleaks signale chaque exemple par sa propre règle.

## Dettes fermées par la story #226

- **Sonde du volume non observée sur une vraie base** : la décision « volume incompatible » (code 62) ne dépend plus du code de sortie de `mongod`. `mongo/sonder-volume.sh` répond 62 si `mongod` sort avec 62, **ou** si son journal cite une incompatibilité (`featureCompatibilityVersion`, `UPGRADE PROBLEM`, version de fichiers WiredTiger refusée), **ou** si le fichier `WiredTiger` du volume a été écrit par un moteur de majeure supérieure à 10 (celle de MongoDB 4.4 ; 11 et plus pour les versions 7 et 8 de MongoDB) ; il affiche toujours le code réel (« SONDE : code de sortie de mongod : N »). Le comportement réel est rejoué à chaque passage de la CI : job `sonde-volume` (`scripts/preuve-sonde-volume.sh`) qui écrit un volume avec la version 8 de MongoDB (image figée par digest, seule exception du détecteur `server/test/referencesMongo.js`), exige l'arrêt de `./scripts/demarrer-dev.sh` avec le code 62, la commande `docker volume rm` affichée et le volume gardé, puis un démarrage sain après la remise à zéro ; code réel et sorties en artefact `preuve-sonde-volume`. Testé par `server/test/demarrageDev.test.js` (codes 14 et 100 de `mongod`, fichier WiredTiger 11) et `server/test/sondeVolume.test.js`.
- **Correction de SC2015 non confirmée en CI** : constatée par l'API GitHub (lecture anonyme) le 14/12/2026 : l'étape « shellcheck des scripts de démarrage DevPilot » du job `compose-devpilot` est au vert sur le commit 8ef8d19 (run 49405360883). Elle l'était déjà sur les runs précédents : SC2015 n'était pas la cause de l'échec du job. L'annotation de l'étape suivante a donné la vraie cause : « API restée non prête après le retour de la base », nginx relayant vers l'ancienne adresse IP de l'API après son redémarrage (502, « connect() failed (111) »). Corrigé : `client/nginx.conf` relit l'adresse de l'API auprès du DNS de Docker (`resolver ${API_RESOLVEUR} valid=10s`, `proxy_pass $relais_api`) ; testé par `server/test/deploiement.test.js`, `server/test/scripts.test.js` (configuration générée contrôlée par `verifier-compose-devpilot.sh`) et `scripts/repeter-deploiement.mjs`. Au passage, `verifier-compose-devpilot.sh` nomme désormais toujours le service attendu sur Ctrl+C, même reçu pendant l'interrogation de ce service (fenêtre où il était vide, révélée sous charge par la répétition de l'image des tests ; testé).

## Dettes fermées par la story #225

- **Service `mongo-compat` redondant** : retiré de `docker-compose.test.yml` avec `MONGODB_URI_TEST_COMPAT` et `MONGO_COMPAT_OBLIGATOIRE`. Son rôle (exemples d'opérateurs exécutés sur une instance neuve) est repris par `server/test/mongo.integration.test.js`, qui rejoue ces exemples dans une base neuve du service `mongo`. Le contrôle de santé exécuté sans Docker vise désormais le service `mongo` (`server/test/santeMongo.integration.test.js`, binaires de `scripts/preparer-mongo-binaires.sh`, variables `MONGO_BINAIRES` et `MONGO_SANTE_OBLIGATOIRE`). Testé par `server/test/deploiement.test.js`.
- **Liste tenue à la main des opérateurs des versions 5.0+ de MongoDB** : `OPERATEURS_MONGO_5` est supprimée. La liste fermée `OPERATEURS_ADMIS` (un exemple exécuté sur MongoDB 4.4.29 par opérateur) s'applique désormais à tout le JavaScript du dépôt — code, tests, scripts, e2e — et non plus au seul code serveur : un opérateur nouveau, quelle que soit sa version, fait échouer `server/test/compatibiliteMongo.test.js`. Rien à tenir à jour quand MongoDB ajoute des opérateurs.
- **Contrôle de santé espacé dans le cas `attente-mongo`** : la copie n'espace plus le healthcheck de `mongo` (commande et délais identiques au dépôt). La course est supprimée par construction : le point d'entrée de `mongo` dans la copie lance l'entrée officielle en tâche de fond et la suspend aussitôt (`kill -STOP`), avant que `mongod` n'écoute ; aucun contrôle ne peut réussir. La marque du cas est écrite par le conteneur dans ses journaux. Testé par `server/test/scripts.test.js` (copie préparée par `--preparer`, point d'entrée exécuté pour de vrai).
