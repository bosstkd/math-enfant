# Registre de la dette technique

Dettes techniques ouvertes, à résorber avant les étapes indiquées. Chaque entrée précise son origine, son risque et la condition de sa fermeture. Une dette fermée est retirée du registre.

| Statut | Dette | Origine | Échéance |
| --- | --- | --- | --- |
| Ouverte | MongoDB 4.4 en fin de vie, sans correctif de sécurité : montée de version obligatoire avant toute mise en production | Story #215 | Avant toute mise en production |
| Ouverte | Service `mongo-compat` redondant | Story #215 | À la prochaine montée de version de MongoDB |

## MongoDB 4.4 en fin de vie

**MongoDB 4.4 en fin de vie, sans correctif de sécurité : montée de version obligatoire avant toute mise en production.**

- **Constat** : tout le dépôt utilise une seule version, MongoDB 4.4.29 (`FROM mongo:4.4.29` de `mongo/Dockerfile`, images des fichiers Compose, `mongod` temporaire des tests). Elle a été retenue parce qu'elle démarre sur un processeur sans instructions AVX (postes WSL2 dont l'hyperviseur ne les expose pas), contrairement aux versions 5 et suivantes.
- **Risque** : la branche 4.4 n'est plus maintenue par MongoDB ; aucune faille découverte ne sera corrigée. Le client `mongo` et la bibliothèque `libssl1.1` dont elle dépend sont eux aussi anciens.
- **Fermeture** : choisir une version maintenue, sur des machines avec AVX ; mettre à jour ensemble le `FROM` de `mongo/Dockerfile`, les images de `docker-compose.test.yml`, la version figée des tests (`server/e2e/mongoTemporaire.js`, `server/package.json`, `scripts/preparer-mongodb.sh`), les healthchecks et scripts qui utilisent le client `mongo`, puis faire évoluer `server/test/referencesMongo.test.js`, qui refuse aujourd'hui toute autre version.

## Service mongo-compat redondant

- **Constat** : `docker-compose.test.yml` garde le service `mongo-compat`, autrefois chargé de vérifier les opérateurs MongoDB dans une seconde version. Il utilise désormais la même image `mongo:4.4.29` que `mongo` : il ne sert plus qu'à exécuter les exemples d'opérateurs sur une instance neuve.
- **Risque** : un conteneur de plus à démarrer à chaque lancement de la suite conteneurisée, sans gain de couverture de version.
- **Fermeture** : à la montée de version de MongoDB, lui rendre son rôle (ancienne et nouvelle version vérifiées ensemble), ou le retirer avec `MONGODB_URI_TEST_COMPAT`, `MONGO_COMPAT_OBLIGATOIRE` et `scripts/preparer-mongo-compat.sh`.
