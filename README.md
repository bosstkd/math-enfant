# Les Maths en Jouant

Application web éducative de mathématiques, en français, pour les enfants de 6 à 10 ans.
Elle fait découvrir pas à pas l'addition, la soustraction, la multiplication et la division
avec des exercices en forme de jeux, des explications illustrées et un espace parent.

## Technologies

- React (interface)
- Node.js (API Express)
- MongoDB (sauvegarde des progrès)
- Vitest (tests)
- Docker Compose (lancement)
- GitHub Actions (intégration continue)

## Pré-requis

- Docker
- Docker Compose

## Lancement

```bash
git clone https://github.com/bosstkd/math-enfant.git
cd math-enfant
cp .env.example .env   # facultatif : sans .env, chaque réglage a sa valeur par défaut
docker compose up --build
```

Ouvrir ensuite l'application dans le navigateur : <http://localhost:8080>

Ports de l'hôte réglables dans `.env` : `APP_PORT` (application, 8080 ; vide = ancien `PORT_FRONT`) et `PORT_SERVEUR` (API, 3000). MongoDB n'est jamais publié : un MongoDB déjà lancé sur le port 27017 du poste ne gêne pas. Relancer `docker compose up --build` sans `down` préalable fonctionne.

Projet Compose fixe `maths-en-jouant-app` (volumes `maths-en-jouant-app_donnees-mongo` et `maths-en-jouant-app_secrets-mongo`), distinct des projets de test (`lmej-test`, `lmej-e2e`) : lancer les tests ne touche jamais l'application ni ses données. Les trois services (`mongo`, `api`, `web`) ont `restart: unless-stopped` : ils repartent seuls après un redémarrage de Docker ou du poste, sauf s'ils ont été arrêtés volontairement.

Arrêt : `Ctrl+C`, puis `docker compose down` (les données restent dans le volume `maths-en-jouant-app_donnees-mongo`).

## Lancer l'application

Sur le poste Windows, dans un terminal WSL2 ouvert à la racine du clone (dépôt cloné sous `~/`, pas sous
`/mnt/c`), une seule commande vérifie le poste puis construit et démarre `mongo`, `api` et `web` (nginx) avec
`docker-compose.yml` (jamais le Compose des tests) :

```bash
./demarrer-app.sh
```

Code de retour `0` et dernière ligne utile : « Application prête : http://localhost:8080/ (port 8080) ». Le script
n'efface jamais rien : les commandes d'effacement sont seulement affichées. Chaque message est aussi écrit, horodaté,
dans `journaux/demarrage-app.log`.

### Accès depuis le navigateur Windows

Ouvrir dans le navigateur Windows (Edge, Chrome, Firefox) l'adresse affichée par le script :
<http://localhost:8080>. WSL2 relaie `localhost` de Windows vers Linux : rien d'autre à configurer. Port par défaut :
`8080`. Pour en changer, écrire `APP_PORT` dans le fichier `.env` à la racine du clone (créé depuis `.env.example`),
puis relancer :

```bash
[ -f .env ] || cp .env.example .env
echo "APP_PORT=8081" >> .env
./demarrer-app.sh
```

L'application est alors sur <http://localhost:8081> (« Application prête : http://localhost:8081/ (port 8081) »).
La dernière ligne `APP_PORT=` du fichier `.env` l'emporte ; une variable `APP_PORT` de l'environnement prime sur
`.env`.

Arrêt, données gardées : `docker compose -p maths-en-jouant-app -f docker-compose.yml down`.

### Messages possibles et que faire

| Message (début) | Code | Que faire |
| --- | --- | --- |
| `AVX absent` | 0 (information) | Rien : MongoDB 4.4.29, seule version utilisée, démarre sans AVX. Le démarrage continue. |
| `AVERTISSEMENT : Docker risque de ne pas redémarrer avec WSL` | 0 (information) | Configurer le redémarrage automatique (section suivante). Le démarrage continue. |
| `ÉCHEC : Docker inutilisable` | 3 | Démarrer Docker Desktop (ou `sudo systemctl start docker`), puis relancer `./demarrer-app.sh`. |
| `ÉCHEC : image MongoDB de version 5 ou plus référencée dans <fichier> (ligne n)` | 4 | Retirer cette ligne du fichier nommé (un override ou `.env` ancien) : l'application construit sa propre image MongoDB 4.4.29. |
| `ÉCHEC : image MongoDB de version 5 ou plus présente dans le cache Docker` | 4 | Copier et lancer la commande `docker image rm …` affichée juste en dessous (elle ne retire qu'une image téléchargée, aucune donnée). |
| `ÉCHEC : le port 8080 est déjà occupé` | 5 | Aucun conteneur n'a été créé. Choisir le port libre proposé par le message dans `.env` (`APP_PORT`, voir ci-dessus), puis relancer. |
| `ÉCHEC : MongoDB 4.4.29 refuse d'ouvrir le volume de données` | 62 | Données créées par la version 8 de MongoDB : voir ci-dessous. |
| `ÉCHEC : Le service <nom> n'est pas en bonne santé` | 1 | Lire les journaux du service affichés juste en dessous, corriger, relancer. |
| `ÉCHEC : la construction des images a échoué` | 1 | Lire la sortie affichée (réseau, place disque), relancer. |

Données créées par la version 8 de MongoDB (journal `featureCompatibilityVersion` ou fichiers WiredTiger refusés, code 62) : MongoDB 4.4.29 ne sait
pas lire ce volume. **Attention : ces commandes effacent définitivement les progressions enregistrées sur ce poste**
(le navigateur de l'enfant garde sa propre copie ; le mot de passe MongoDB, dans `secrets-mongo`, est gardé). À faire
une seule fois :

```bash
docker compose -p maths-en-jouant-app -f docker-compose.yml down
docker volume rm maths-en-jouant-app_donnees-mongo
./demarrer-app.sh
```

### Redémarrage automatique avec Windows et WSL

Les services ont `restart: unless-stopped` : ils repartent seuls dès que Docker redémarre. Il faut donc que Docker
redémarre avec WSL, au choix :

- **Docker Desktop** : Paramètres > General > « Start Docker Desktop when you sign in to your computer », et
  Paramètres > Resources > WSL integration : activer cette distribution.
- **Docker installé dans WSL** : activer systemd dans `/etc/wsl.conf`, puis le service docker. Si `/etc/wsl.conf`
  n'a pas encore de section `[boot]` :

```bash
printf '[boot]\nsystemd=true\n' | sudo tee -a /etc/wsl.conf
```

  (sinon, ajouter la ligne `systemd=true` sous la section `[boot]` existante). Puis, dans PowerShell sous Windows :
  `wsl --shutdown`. Rouvrir le terminal WSL et lancer :

```bash
sudo systemctl enable --now docker
./demarrer-app.sh
```

Le script confirme alors « systemd=true dans /etc/wsl.conf et service docker activé : Docker redémarrera avec WSL. »
(ou « Docker Desktop détecté »).

## Installer l'application depuis Windows

L'application s'installe comme un programme (icône de Pilou, fenêtre à elle) **depuis le mode parent seulement** :
l'enfant ne voit jamais d'invite d'installation. Sur le poste Windows, l'application démarrée (section précédente) :

1. Ouvrir **Chrome** ou **Edge** à l'adresse locale <http://localhost:8080> (ou le port choisi par `APP_PORT`).
2. Toucher le bouton **« Parents »** en bas de l'accueil, puis répondre à la question de contrôle.
3. En bas de l'espace parent, toucher le bouton **« Installer l'application »**, puis confirmer **« Installer »**
   dans la fenêtre du navigateur. Si vous refusez, le bouton reste disponible pour plus tard.
4. L'application s'ouvre dans sa propre fenêtre ; elle est ensuite lancée depuis le menu Démarrer ou le bureau.
   Une fois installée, le bouton n'est plus affiché.

Firefox ne propose pas l'installation : l'espace parent affiche alors « Pour installer l'application, ouvrez-la
avec Chrome ou Edge. ». Sur iPhone et iPad, l'espace parent montre à la place un mode d'emploi en 2 étapes
(« Partager » puis « Sur l'écran d'accueil »).

**Vrai téléphone ou tablette** : l'installation exige une adresse sécurisée (HTTPS) ; seule l'adresse locale
`localhost` du poste en est dispensée. L'installation sur un vrai mobile attend donc la mise en ligne de
l'application en HTTPS.

## Compte parent

L'espace parent (bouton « Parents » de l'accueil) est protégé deux fois : la question de contrôle (une addition
écrite en lettres, contre les clics de l'enfant), puis le **compte parent**.

Créer le compte, une seule fois :

1. Accueil → « Parents » → répondre à la question de contrôle.
2. Toucher « Créer un compte », saisir son e-mail et un mot de passe d'au moins 8 caractères, puis « Créer le compte ».
3. Le message reste le même que l'adresse ait déjà un compte ou non ; toucher « Se connecter » (e-mail et mot de
   passe déjà remplis).

La connexion dure 30 jours sur l'appareil (cookie de session httpOnly). « Se déconnecter » ferme la session sur le
serveur. Sans compte connecté sur l'appareil, l'enfant joue normalement : ses progrès sont gardés sur l'appareil et
envoyés au serveur dès que le parent s'est connecté. Après 5 essais manqués en 15 minutes, la connexion est
refusée un moment (« Trop de tentatives »). Aucun service tiers : l'e-mail et le mot de passe restent sur le
serveur de l'application (mot de passe haché par bcrypt, jamais conservé en clair).

Variable `SESSION_SECRET` : secret de signature des cookies de session, **obligatoire** (l'API refuse de démarrer
sans lui). Avec Docker Compose, rien à faire : un secret aléatoire est généré au premier démarrage dans le volume
`secrets-mongo` (il remplace aussi la valeur fictive de `.env.example`). Pour fournir le sien, remplacer la ligne
`SESSION_SECRET=` de `.env` par une valeur aléatoire d'au moins 32 caractères, par exemple la sortie de :

```bash
openssl rand -hex 32
```

Mot de passe oublié : bouton « Mot de passe oublié » de l'espace parent ; un lien valable 30 minutes est envoyé
par e-mail. Renseigner dans `.env` le serveur d'envoi `SMTP_URL` (et `EMAIL_EXPEDITEUR`), ainsi que l'adresse publique
de l'interface `URL_APPLICATION` (base du lien). Sans `SMTP_URL`, aucun e-mail ne part : le message et son lien sont
écrits dans le journal de l'API (`docker compose logs api`), utile en développement seulement : avec
`MISE_EN_PRODUCTION=1`, l'API refuse de démarrer sans `SMTP_URL`. Essai du serveur d'envoi :
`docker compose exec api node src/essaiCourrier.js <adresse>` (e-mail d'essai, sans lien).

## Jouer hors connexion avec plusieurs profils

Il faut une première ouverture en ligne, parent connecté : l'appareil garde alors la liste des profils d'enfants et
leurs avatars. Ensuite, sans réseau :

1. L'application s'ouvre (application installée ou onglet déjà ouvert) et l'écran des avatars s'affiche avec les
   profils gardés ; chaque enfant touche son avatar et joue normalement.
2. Chaque série jouée est mise en attente sur l'appareil avec le profil de l'enfant et le compte parent qui l'ont
   produite. « Changer de joueur » fonctionne aussi hors ligne : chaque enfant garde ses propres séries.
3. Au retour du réseau, chaque série en attente part sur son profil, une seule fois (numéro de série : un renvoi
   n'est jamais compté deux fois), puis « Mes progrès » et l'espace parent relisent le serveur.

Cas particuliers :

- **Session expirée** (30 jours, ou déconnexion depuis le serveur) : les séries restent sur l'appareil. L'espace
  parent affiche « Reconnexion nécessaire » au-dessus de l'écran de connexion ; dès que le parent s'est reconnecté,
  l'envoi reprend tout seul.
- **Autre compte parent connecté sur le même appareil** : les séries du premier compte ne sont jamais envoyées sous
  ce compte ; elles attendent que leur compte se reconnecte.
- **Profil supprimé entre-temps** (depuis un autre appareil) : ses séries en attente sont abandonnées, comme ses
  progrès sur le serveur ; celles des autres profils partent normalement.
- **Déconnexion volontaire** (« Se déconnecter ») : la liste des avatars est oubliée ; les jeux s'ouvrent ensuite sans
  profil, sur les données de l'appareil (jamais envoyées), sans renvoi au mode parent. Les séries en attente des
  profils restent sur l'appareil, sans aucune requête, et partent au retour du même compte. Une fois reconnecté, le
  parent peut ajouter les jeux faits sans profil aux progrès d'un enfant (« Jeux faits sans profil sur cet
  appareil », espace parent) : ils partent alors vers le serveur avec ceux de l'enfant.

## Démarrer en développement

Une seule commande construit les images, vérifie le volume de données MongoDB, démarre `mongo`, `api` et `web`,
attend qu'ils soient sains (« healthy ») et interroge `/api/sante` :

```bash
./scripts/demarrer-dev.sh
```

L'application est alors ouverte sur <http://localhost:8080> (code de retour `0`). Les services restent démarrés ;
arrêt sans perdre les données : `docker compose -p maths-en-jouant-app -f docker-compose.yml down` (nom de
projet fixé par `name:` dans `docker-compose.yml`, affiché par le script).

Remise à zéro unique du volume. Quand : seulement si le script s'arrête avec le message « le volume … a été créé
par une version plus récente de MongoDB » (code 62, journal `featureCompatibilityVersion`) : ce volume vient d'une
ancienne installation (la version 8 de MongoDB) que MongoDB 4.4.29 ne sait pas ouvrir. Avant de démarrer, le script
lance MongoDB 4.4.29 en lecture seule sur le volume : il n'efface jamais rien lui-même et affiche la commande exacte
pour ce poste :

```bash
docker compose -p maths-en-jouant-app -f docker-compose.yml down
docker volume rm maths-en-jouant-app_donnees-mongo
./scripts/demarrer-dev.sh
```

`docker volume rm` efface les progressions enregistrées localement sur ce poste (le navigateur de l'enfant garde sa
propre copie). C'est à faire une seule fois : le volume recréé est en 4.4 et les démarrages suivants passent sans
alerte. Le volume `secrets-mongo` (mot de passe généré) est gardé. Sur un poste neuf (aucun volume), le premier
démarrage crée le volume normalement. Message « Illegal instruction » (code 132) : le processeur ne sait pas
exécuter ce MongoDB ; rien n'est effacé, voir le message affiché.

Preuve sur le poste WSL2 du décideur : `./scripts/preuve-demarrage-wsl2.sh` écrit
[docs/preuves/demarrage-wsl2-mongo44.md](docs/preuves/demarrage-wsl2-mongo44.md).

## Version de MongoDB

MongoDB 4.4.29 est la seule version utilisée, partout : application (`mongo/Dockerfile`), tests en conteneurs et
CI (image `mongo:4.4.29`, figée par son digest `sha256`), base temporaire des tests locaux. Le shell d'administration est le client `mongo` fourni
avec cette version.

Contrainte AVX : les versions 5 et suivantes de MongoDB exigent un processeur exposant les instructions AVX ; sur
certains postes Windows (WSL2), l'hyperviseur ne les expose pas et la base s'arrête dès son lancement. MongoDB
4.4.29 démarre sans AVX : c'est la raison de ce choix.

Données créées par une version plus récente (par exemple la version 8 de MongoDB, utilisée auparavant) : MongoDB
4.4.29 refuse de les ouvrir et le service `mongo` ne démarre pas (il s'arrête ou reste « unhealthy », journal :
`docker compose logs mongo`). `./scripts/demarrer-dev.sh` le détecte avant tout démarrage et indique la remise à
zéro du seul volume de données (section précédente). Autre possibilité, purger tous les volumes, puis relancer :

```bash
docker compose down -v
docker compose up --build
```

`down -v` supprime les volumes du projet (`donnees-mongo`, `secrets-mongo`) : les progrès enregistrés sur ce poste
sont effacés (le navigateur de l'enfant garde sa propre copie locale), et un nouveau mot de passe MongoDB est
généré. Même commande pour l'environnement DevPilot :
`docker compose -p les-maths-en-jouant -f docker-compose.devpilot.yml down -v`.

Fin de vie : MongoDB 4.4 n'est plus maintenu par son éditeur (aucun correctif de sécurité). Une montée de version
est obligatoire avant toute mise en production : dette ouverte dans
[docs/05-dette-technique.md](docs/05-dette-technique.md#mongodb-44-en-fin-de-vie).

En CI : le job `tests` démarre le service `mongo` (`mongo:4.4.29`) de `docker-compose.test.yml` par la commande
unique ci-dessous et attend qu'il soit sain (« healthy ») ; le job `e2e` démarre ce même service, publié sur
127.0.0.1 (`scripts/mongo-e2e.sh`, `docker-compose.e2e.yml`), et y branche l'API des tests Playwright
(`MONGODB_URI_E2E`, `E2E_MONGO_OBLIGATOIRE=1`). Les journaux des deux jobs affichent la version du serveur (4.4.x),
exigée par les tests.

## Tests

Les tests Vitest se lancent avec Node.js 22 et npm :

```bash
(cd server && npm ci && npm test)
(cd client && npm ci && npm test)
```

Tests Playwright (vrais navigateurs, Chromium, Firefox et WebKit) : `(cd client && npm run test:e2e)`. En CI, ils
tournent dans le job séparé `e2e` (un par navigateur), distinct du job `tests` (Vitest en conteneurs).

Ou tout vérifier d'un coup (tests + build) : `./devpilot-verify.sh`.

## Lancer les tests en conteneurs

Toute la suite Vitest (serveur et client) tourne dans des conteneurs, contre une vraie base MongoDB 4.4.29
(image `mongo:4.4.29`, seule version du dépôt, démarre sans AVX), sans rien installer d'autre que Docker. La CI GitHub Actions (job `tests`) lance la même
commande, `./scripts/tests-conteneurs.sh`, et aucune autre commande Vitest. Les tests Playwright (vrais navigateurs)
tournent à part, dans le job CI séparé `e2e` (hors conteneurs, voir « Tests » ci-dessus).

Prérequis :

- Docker (sous Windows : Docker Desktop avec l'intégration WSL activée pour la distribution utilisée,
  réglage « Resources > WSL integration »)
- Docker Compose v2 (commande `docker compose`, pas `docker-compose`)
- Dépôt cloné dans le système de fichiers Linux (par exemple `~/`), pas sous `/mnt/c`
- Aucun fichier `.env` requis

Depuis la racine d'un clone neuf, sans fichier `.env` (chaque variable a une valeur de test par défaut ;
un `.env` copié de `.env.example` donne les mêmes valeurs) :

```bash
./scripts/tests-conteneurs.sh
```

Code de retour attendu : `0` si tous les tests passent (`echo $?` affiche `0`) ; différent de `0` si un test
échoue ou si un service ne démarre pas. Équivalent : `npm run test:docker`. La commande se relance autant de fois
que voulu, sans nettoyage manuel : elle supprime d'abord les restes d'un lancement précédent, puis, à la fin (même
en cas d'échec), les conteneurs et volumes du projet Compose `lmej-test`. Aucun port n'est publié (réseau
interne) : un MongoDB local déjà démarré sur le port 27017 ne gêne pas. Le démarrage des conteneurs est limité à
300 secondes (`DELAI_DEMARRAGE=600 ./scripts/tests-conteneurs.sh` pour une machine lente). Cette procédure est
exécutée telle quelle par la CI et par `./devpilot-verify.sh` si Docker est disponible
(`scripts/verifier-readme-tests-docker.sh`).

Lire un message d'échec : chercher la ligne qui commence par `ÉCHEC :` (sortie d'erreur) ; en CI, elle apparaît
aussi en annotation `::error::` du job `tests`.

- `ÉCHEC : service <nom> (état, code, santé)` : le service nommé (`mongo`, `api`, `front`, `tests`)
  ne démarre pas ou s'est arrêté ; suivent l'état des conteneurs (`docker compose -p lmej-test ps`) et les 50
  dernières lignes de logs de ce service, affichés avant tout nettoyage.
- `ÉCHEC : service <nom> (construction de l'image…)` : l'image de ce service ne se construit pas.
- `Délai de démarrage dépassé (n s)` (code 124) : relancer avec un `DELAI_DEMARRAGE` plus grand.
- `Docker inutilisable (<état>) : conseil` : Docker absent, arrêté ou sans droits, signalé avant toute construction.
- Sinon, un test Vitest a échoué : son nom et l'assertion en échec figurent dans la sortie `=== Tests Vitest`.

Pour relire l'erreur à loisir, lancer les étapes une à une puis lire les logs du service (`mongo`, `api`, `front`) :

```bash
./scripts/tests-conteneurs.sh construire
./scripts/tests-conteneurs.sh demarrer
docker compose -p lmej-test -f docker-compose.test.yml logs <service>
```

Tout arrêter et supprimer (conteneurs, réseau, volumes de test) :

```bash
docker compose -p lmej-test -f docker-compose.test.yml down -v
```

Toujours garder `-p lmej-test -f docker-compose.test.yml` : sans eux, `docker compose down -v` viserait l'application
(`docker-compose.yml`) et effacerait ses données.

Sous Windows (WSL2) : les scripts `.sh` gardent des fins de ligne LF et leur droit d'exécution (`.gitattributes`),
à condition de cloner depuis le terminal WSL. MongoDB 4.4.29 démarre aussi sur un processeur sans AVX.

Preuves à joindre (poste WSL2 ou Linux dont Docker est utilisable) : `./scripts/preuves-docker.sh` clone le dépôt
sous `~`, lance la commande deux fois de suite puis une troisième fois avec un MongoDB local sur 27017, et range
dans un dossier les sorties, les codes et les restes `docker ps -a` / `docker volume ls` (vides attendus). La CI
produit le même dossier à chaque envoi (artefact `preuves-docker`).

## Sécurité

Ne jamais publier le fichier `.env` : il est ignoré par Git et peut contenir des mots de passe.
Seul le modèle `.env.example`, sans valeur sensible, est versionné.
MongoDB est protégé par mot de passe dès le premier lancement : il est généré automatiquement dans le volume
Docker `secrets-mongo`, sans rien renseigner. Le secret de session (`SESSION_SECRET`) y est généré de la même façon.
Toutes les routes de l'API, sauf la santé, la création de compte et la connexion, exigent la session du compte parent.

## Documentation

Voir le dossier [docs](docs/README.md) : guide utilisateur, installation, architecture et API.
