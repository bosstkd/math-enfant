# Preuve : mise en service réelle sur le poste WSL2

Statut : EN ATTENTE

Commit testé : aucun (aucun relevé)

Cette preuve n'a pas encore été produite : elle exige le vrai Docker du poste WSL2 de l'équipe et deux redémarrages
(Docker, puis WSL), impossibles dans l'environnement de développement automatisé. Aucune sortie n'est inventée ici :
tout le contenu de ce dossier vient du script.

## Produire la preuve

Prérequis : stories #215, #216, #217 et #219 terminées (présentes dans l'historique), aucune exécution bloquante
(aucun processus Compose, aucun conteneur des projets `lmej-test`, `lmej-e2e`, `les-maths-en-jouant`, `maths-clone`,
`lmej-sonde`), dépôt cloné sous `~/` sans modification locale. Le script le vérifie et refuse sinon (code 4).

1. Relevé initial (démarre l'application par `./demarrer-app.sh`) :

```bash
./scripts/preuve-mise-en-service.sh initial
```

2. Redémarrer Docker (Docker Desktop : « Restart »), sans relancer l'application, puis :

```bash
./scripts/preuve-mise-en-service.sh apres-docker
```

3. Dans PowerShell : `wsl --shutdown`, rouvrir WSL (Docker Desktop redémarre), sans relancer l'application, puis :

```bash
./scripts/preuve-mise-en-service.sh apres-wsl
```

4. Versionner le dossier `docs/preuves/mise-en-service/` (le hash du commit testé figure en tête de ce fichier).

## Contenu attendu

- `1-initial/` : prérequis, journal de `./demarrer-app.sh`, `/proc/cpuinfo` filtré sur AVX, `docker version`,
  `docker compose version`, `db.version()` (4.4.29), `docker compose ps` (mongo, api, web = nginx « healthy »),
  `curl -i` de `/api/sante` et de l'accueil (200), capture `accueil.png`, sortie de Playwright
  (`client/e2e/apiReelle.e2e.js` avec `E2E_URL` sur l'accueil réel), `docker compose port mongo 27017` vide et
  `ss -ltn` sans 27017 ;
- `2-apres-redemarrage-docker/` et `3-apres-wsl-shutdown/` : `docker compose ps`, codes HTTP et dates de démarrage
  des conteneurs, horodatés, sans relance manuelle (journal de `./demarrer-app.sh` inchangé ; noyau WSL redémarré) ;
- ce fichier : statut, commit testé, tableau des critères, résultat de gitleaks sur le dossier.

La story #218 (MongoDB 4.4 du poste WSL2) est validée par cette preuve : la version du serveur MongoDB n'y est relevée
qu'une fois, dans le relevé initial.
