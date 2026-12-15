# Preuve : démarrage sur le poste WSL2 avec MongoDB 4.4.29

Statut : EN ATTENTE

Cette preuve n'a pas encore été produite : elle ne peut l'être que sur le poste WSL2 du décideur, avec le vrai Docker.
Aucune sortie n'est écrite ici à la main : tout le contenu vient du script.

## Commande à lancer sur le poste du décideur

Depuis le dépôt cloné sous `~/` (jamais sous `/mnt/c`) :

```bash
./scripts/preuve-demarrage-wsl2.sh
```

Le script consigne, dans ce fichier et dans `docs/preuves/demarrage-wsl2-accueil.png` :

- le résultat de `grep -c avx /proc/cpuinfo`, les versions de Docker et de Docker Compose ;
- le journal brut et le code de sortie du démarrage actuel (`./scripts/demarrer-dev.sh` lancé tel quel, ou le journal
  d'un échec déjà constaté fourni par `JOURNAL_ECHEC=<fichier> CODE_ECHEC=<code>`), sa cause (132 « Illegal
  instruction » pour l'absence d'AVX, 62 « featureCompatibilityVersion » pour un volume créé par la version 8 de
  MongoDB, ou autre cause décrite) et `docker volume ls` après l'échec ;
- le démarrage en une commande, `docker compose ps` (mongo, api, web « healthy »), la version renvoyée par le serveur
  MongoDB, `GET /api/sante` (200), la capture de l'accueil avec ses quatre opérations ;
- `client/e2e/apiReelle.e2e.js` lancé avec `E2E_URL` sur la pile démarrée (un exercice joué) ;
- les progressions relues en base par `mongo --eval` ;
- un second démarrage sur le volume 4.4, sans aucune alerte.

Si le volume a été créé par la version 8 de MongoDB, le script s'arrête sans rien effacer. La remise à zéro unique
(qui efface les progressions locales) se fait alors avec `./scripts/preuve-demarrage-wsl2.sh --remise-a-zero`.

Pièce jointe de la même démarche : [preuve MongoDB 4.4 (story #218)](mongodb-44-wsl2.md).
