# Diagnostic du démarrage sous WSL2 (D544, D543)

Ce document consigne l'erreur constatée avec l'ancien script `scripts/verifier-compose-devpilot.sh` (démarrage par `up --build -d` suivi des options d'attente intégrées de Compose, avec une limite de 300 s), **avant** sa correction, ainsi que les versions de Docker du poste.

## Poste de reproduction

- Noyau : `Linux 6.18.58.1-microsoft-standard-WSL2 x86_64` (WSL2).
- Distribution : Debian GNU/Linux 12 (bookworm).
- Utilisateur sans droit sur le socket Docker (`/var/run/docker.sock` appartient à `root:root`, mode `srw-rw----`), sans `sudo`.

## Sortie de `docker version`

```text
Client: Docker Engine - Community
 Version:           29.10.2
 API version:       1.57
 Go version:        go1.27.5
 Git commit:        57d3ebd
 Built:             Thu Dec 10 20:25:58 2026
 OS/Arch:           linux/amd64
 Context:           default
permission denied while trying to connect to the docker API at unix:///var/run/docker.sock
```

Code de sortie : 1 (le client répond, le démon est injoignable pour cet utilisateur).

## Sortie de `docker compose version`

```text
Docker Compose version v5.8.1
```

## Texte exact de l'erreur d'origine

Commande : `bash scripts/verifier-compose-devpilot.sh` (version antérieure à la correction), code de sortie 1 :

```text
1/7 docker compose config
2/7 docker compose up --build --wait (mongo → api → web, healthchecks)
permission denied while trying to connect to the docker API at unix:///var/run/docker.sock
ÉCHEC : services non sains
permission denied while trying to connect to the docker API at unix:///var/run/docker.sock
permission denied while trying to connect to the docker API at unix:///var/run/docker.sock
```

Constats :

- Le message « services non sains » est trompeur : aucun service n'a démarré, et il ne nomme aucun service.
- Les journaux affichés après l'échec n'apportent rien (même erreur de socket répétée).
- Avec une version de Compose qui ne connaît pas l'option de limite d'attente, la commande s'arrête sur `unknown flag: --wait-timeout` (forme d'erreur vérifiée sur ce poste avec une option inconnue : `unknown flag: --wait-timeout-bidon`). Compose v5.8.1 accepte l'option ; l'erreur de version n'a donc pas pu être reproduite ici.
- D543 : l'attente intégrée de Compose ne rend la main qu'à la fin de son propre délai ; un service `unhealthy` ou arrêté n'est pas signalé plus tôt, et un Ctrl+C pendant l'attente laisse les conteneurs du projet (nom de projet variable `maths-devpilot-<pid>`, donc impossible à retrouver).

## Correction

Le script n'emploie plus les options d'attente de Compose. Il démarre le projet fixe `les-maths-en-jouant` par `docker compose -p les-maths-en-jouant -f docker-compose.devpilot.yml up -d --build`, puis interroge `docker inspect` toutes les 2 s pour chaque service (`mongo`, `api`, `web`), avec un délai `DELAI_SANTE` (120 s par défaut). Voir `docs/02-installation.md`, section « Environnement DevPilot ».
