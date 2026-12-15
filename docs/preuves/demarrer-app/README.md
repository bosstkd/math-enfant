# Preuve : démarrage avec contrôles préalables et commandes du README

Statut : EN ATTENTE

Commit testé : aucun (aucun relevé)

Cette preuve n'a pas encore été produite : elle exige le vrai Docker du poste WSL2 et un redémarrage de WSL,
impossibles dans l'environnement de développement automatisé. Aucune sortie n'est inventée ici : tout le contenu
de ce dossier vient du script. Le job CI « demarrer-app » rejoue le relevé avec le vrai Docker d'un runner Linux
(artefact « preuve-demarrer-app ») ; seuls Docker Desktop et « wsl --shutdown » restent propres au poste.

## Produire la preuve

Sur le poste WSL2, à la racine du clone (sans modification locale), aucune donnée de l'application sur ce poste
(volume maths-en-jouant-app_donnees-mongo absent : la preuve n'efface jamais des données qu'elle n'a pas créées), ports 8080 et 8081 libres :

```bash
./scripts/preuve-demarrer-app.sh releve
```

Puis, dans PowerShell : `wsl --shutdown`, rouvrir le terminal WSL **sans rien relancer** et :

```bash
./scripts/preuve-demarrer-app.sh apres-wsl
```

Versionner ensuite le dossier `docs/preuves/demarrer-app/`.
