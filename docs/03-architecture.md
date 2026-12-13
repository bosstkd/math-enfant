# Architecture

## Vue d'ensemble

| Composant | Technologie | Rôle |
| --- | --- | --- |
| Interface (`client/`) | React 19, Vite, React Router | Application monopage destinée à l'enfant |
| Service web | nginx | Sert l'interface sur le port 8080 et relaie `/api/` vers l'API (`API_HOTE`:`API_PORT`, substitués au démarrage) |
| API (`server/`) | Node.js 22, Express 5 | Points d'accès HTTP sous `/api` |
| Base de données | MongoDB 7 | Progression et réglages parent par profil anonyme |

Le navigateur ne parle qu'au service web ; celui-ci transmet les requêtes `/api/...` à l'API, qui seule accède à MongoDB.

## Interface

- `src/data/operations.js` : liste unique des quatre opérations (identifiant, libellé, symbole, couleur). Toutes les pages s'appuient sur cette liste.
- `src/pages/Accueil.jsx` : page d'accueil, grille 2 × 2 des opérations **actives** (réglages locaux, puis serveur), mascotte, bouton « Mes progrès » et bouton discret « Parents » (`/parent`).
- `src/pages/ModeParent.jsx` : espace parent (`/parent`). Affiche `ControleParental` tant que la question n'est pas résolue (état en mémoire seulement : reposée à chaque visite), puis la consultation : `TableauParent` alimenté par `synchroniserProgression()` et `synchroniserReglages()` ; chaque case cochée/décochée passe par `basculerOperation` puis `enregistrerOperationsActives`.
- `src/components/ControleParental.jsx` : formulaire de la question de contrôle (champ numérique, « Valider ») ; réponse inexacte → nouvelle question. Aucune minuterie, aucune limite d'essais.
- `src/components/TableauParent.jsx` : une carte par opération : niveau « n sur 3 », taux de bonnes réponses (`tauxReussite`) avec le détail « x sur y », case « Proposée à l'enfant » (désactivée pour la dernière opération active).
- `src/logique/controleParental.js` : `nombreEnLettres(n)` (0–99, orthographe traditionnelle), `genererQuestion(aleatoire)` (a ∈ 21–69, b ∈ 12–29, énoncé sans chiffre), `reponseCorrecte(question, saisie)`.
- `src/logique/reglages.js` : `operationsActivesValides` (liste illisible ou vide → toutes), `basculerOperation`, `peutDesactiver` (au moins une opération active), `choixSynchronisation(local, versionServeur)` → `envoyer` (changement local en attente, ou serveur en retard) / `serveur` (version serveur plus grande) / `local`.
- `src/services/reglages.js` : réglages locaux (clé `maths-en-jouant.reglages` : `{ operationsActives, version, enAttente }`), clé parent (`obtenirCleParent()`, clé `maths-en-jouant.cle-parent`, 64 hex aléatoires, envoyée en en-tête `X-Cle-Parent`), `synchroniserReglages()` (renvoie le changement en attente puis GET ; fusion par **version du serveur**, jamais par date), `enregistrerOperationsActives(liste)` (local `enAttente` puis PUT ; accepté → version du serveur retenue ; refus 4xx → plus renvoyé, le serveur fera foi ; hors ligne/5xx → reste en attente).
- `src/pages/Progression.jsx` : page « Mes progrès » (`/progression`) : progression locale affichée tout de suite, puis complétée par l'API (`synchroniserProgression`) ; affiche `TableauProgression`.
- `src/components/TableauProgression.jsx` : une carte par opération (icône, nom, `Etoiles`, étiquette d'état de la notion). Propriétés `niveaux` et `series`. Aucun classement ni score.
- `src/components/Etoiles.jsx` : niveau en 3 étoiles (`role=img`, « Niveau n sur 3 »), partagé par l'espace d'une opération et le tableau.
- `src/pages/EspaceOperation.jsx` : espace d'une opération, à l'adresse `/operation/<identifiant>` (`addition`, `soustraction`, `multiplication`, `division`), qui affiche le niveau (3 étoiles) et le composant `Exercice` au niveau atteint. Le niveau est lu dans le navigateur à l'ouverture, puis complété par l'API (le plus haut est retenu). En fin de série, il est mis à jour et enregistré. Un identifiant inconnu, ou une opération désactivée par le parent, renvoie à l'accueil.
- `src/logique/progression.js` : règle de passage de niveau. `bilanSerie(niveau, bonnes)` renvoie `{ niveau, issue }` : ≥ 4 bonnes → niveau suivant (`monte`, ou `sommet` au niveau 3) ; 3 → `continue` ; ≤ 2 → `rejouer` ; jamais de rétrogradation. Messages et boutons de fin de série (`MESSAGES_FIN`, `BOUTONS_FIN`). `etatNotion(serie)` : `acquise` si la dernière série compte ≥ 4 bonnes sur 5, `a-revoir` sinon, `a-decouvrir` si aucune série ; libellés `LIBELLES_NOTION` ; `serieValide`, `serieLaPlusRecente` (fusion par date). Mode parent : `totauxValides`, `tauxReussite(totaux)` (pourcentage entier ou `null`), `additionnerTotaux`, `fusionnerTotaux(local, serveur, enAttente)` (cumul du serveur + séries pas encore reçues ; le cumul du navigateur ne l'emporte que s'il compte plus de calculs, cas d'une sauvegarde serveur perdue).
- `src/services/progression.js` : profil anonyme (UUID v4 créé par `crypto.randomUUID`, clé `maths-en-jouant.profil` du `localStorage`) et niveaux (clé `maths-en-jouant.niveaux`). dernière série par opération (clé `maths-en-jouant.series`, `{ niveau, bonnes, le }`), cumul des réponses par opération (clé `maths-en-jouant.totaux`, `{ bonnes, exercices }`, +5 calculs par série). File d'envois (clé `maths-en-jouant.envois`, 100 au plus) : `enregistrerNiveau(operation, niveau, serie?)` écrit localement, ajoute un envoi identifié (UUID) à la file puis la vide (`envoyerEnAttente()` : `PUT` dans l'ordre, arrêt au premier échec réseau ou 5xx, envoi retiré si accepté ou refusé en 4xx). `synchroniserProgression()` vide la file, lit l'API et fusionne (niveau : le plus haut ; série : la plus récente ; cumul : `fusionnerTotaux`) ; `synchroniserNiveaux()` en renvoie les niveaux. Hors ligne, tout fonctionne avec le stockage local. Les URL sont construites à partir du préfixe de l'application (`import.meta.env.BASE_URL + 'api/...'`).
- `src/logique/generateur.js` : générateur d'exercices, sans dépendance à React. `genererExercice(operation, niveau, aleatoire)` renvoie `{ operation, a, b, resultat, enonce, propositions }` ; `genererSerie(...)` renvoie 5 exercices (sans doublon quand c'est possible). Les bornes sont décrites par niveau (1 à 3) dans `NIVEAUX` : addition résultat 0–20 / 10–30 / 20–50 ; soustraction premier nombre 0–20 / 10–30 / 20–50 ; multiplication tables 1–5 / 2–7 / 6–10 ; division diviseur 1–5 / 2–7 / 6–10 (quotient 1–10). Les 2 mauvaises propositions sont des voisins du résultat (± 1 à 3), distinctes et jamais négatives ; l'ordre des 3 propositions est mélangé. La source de hasard est injectable pour les tests.
- `src/components/Exercice.jsx` : série de 5 calculs ; affiche l'énoncé, 3 boutons de réponse et une progression en 5 points ; toucher une réponse affiche la correction (`Feedback`) ; « Réessayer » revient au même calcul, « Suivant » passe au calcul suivant ; écran de fin avec le bilan de la série (message de Pilou et bouton « Continuer » ou « Rejouer »). Le bilan compte les calculs réussis du premier essai. Propriétés optionnelles `onReponse({ exercice, reponse, correcte })`, appelée à chaque essai, et `onFinSerie({ niveau, issue, bonnes, niveauSerie })`, appelée en fin de série (`niveauSerie` = niveau auquel la série a été jouée). La série suivante est générée au niveau en vigueur. Aucun minuteur, aucun compteur d'erreurs.
- `src/components/Feedback.jsx` : correction après une réponse. Bonne réponse : message positif de Pilou et calcul complet. Réponse à revoir : message bienveillant, illustration (`Illustration`) faite de boîtes d'objets à compter, phrase d'explication, calcul complet, boutons « Réessayer » et « Suivant ».
- `src/logique/feedback.js` : banque de messages (`MESSAGES_BRAVO`, `MESSAGES_ENCOURAGEMENT`, tirage par `choisirMessage`) et modèles d'explication. `expliquer(exercice)` renvoie la phrase, le calcul complet, l'objet dessiné et les groupes d'objets : addition = deux groupes réunis par « + » (🍎) ; soustraction = un groupe dont les objets enlevés sont estompés (🍪) ; multiplication = a groupes de b (⭐) ; division = b groupes égaux contenant chacun le quotient (🍬).
- `src/components/Mascotte.jsx` : Pilou le hibou, dessiné en SVG, avec une bulle de message.
- `src/components/IconeOperation.jsx` : icône SVG d'une opération (symbole dans une pastille colorée).
- `src/styles.css` : mise en page « mobile d'abord ». La grille utilise des colonnes fluides (`minmax(0, 1fr)`), sans largeur fixe, ce qui évite tout défilement horizontal dès 360 px de large ; chaque bouton mesure au moins 64 × 64 px.

## Routage et préfixe d'URL

L'argument de build `BASE_HREF` est transmis à Vite (`base`), qui préfixe les ressources ; le routeur utilise la même valeur comme `basename`. nginx renvoie `index.html` pour toute route inconnue afin que les adresses profondes fonctionnent. Les appels d'API se font par chemins relatifs.

## Données

Sont enregistrés, par **profil anonyme** : par opération, le niveau atteint, le bilan de la dernière série et le cumul des réponses ; et les opérations actives choisies par le parent. Le profil est un identifiant aléatoire (UUID v4) créé par le navigateur : aucun nom, aucune donnée personnelle.

- Navigateur (`localStorage`) : `maths-en-jouant.profil` (identifiant) , `maths-en-jouant.niveaux` (niveau par opération), `maths-en-jouant.series` (dernière série par opération, datée), `maths-en-jouant.totaux` (cumul des réponses), `maths-en-jouant.envois` (envois pas encore reçus par le serveur), `maths-en-jouant.reglages` (opérations actives, version du serveur, changement en attente) et `maths-en-jouant.cle-parent` (clé parent). Permet l'affichage immédiat et le fonctionnement hors ligne.
- MongoDB, collection `progressions` : un document par profil et par opération.

| Champ | Type | Description |
| --- | --- | --- |
| `profilId` | texte | identifiant anonyme (UUID v4) |
| `operation` | texte | `addition`, `soustraction`, `multiplication` ou `division` |
| `niveau` | entier | niveau atteint, de 1 à 3 |
| `derniereSerie` | objet | dernière série jouée : `niveau` (1–3), `bonnes` (0–5, réussis du premier coup), `le` (date de réception) ; absent si aucune série |
| `totaux` | objet | cumul de toutes les séries : `bonnes` (réussis du premier coup) et `exercices` (5 par série), incrémenté par `$inc` |
| `idsSeries` | liste | identifiants des 100 dernières séries reçues (anti-doublon en cas de renvoi) ; jamais renvoyé par l'API |
| `creeLe` | date | création du document |
| `misAJourLe` | date | dernier enregistrement |

Index unique sur (`profilId`, `operation`), créé au démarrage. L'enregistrement utilise `$max` : un niveau ne peut jamais redescendre, même si une requête plus ancienne arrive en retard. La dernière série est remplacée à chaque enregistrement qui en contient une. L'état des notions (`acquise` / `a-revoir` / `a-decouvrir`) est calculé à la lecture (`progressionParOperation`), jamais stocké.

Une série identifiée déjà reçue n'est pas recomptée : le filtre `idsSeries: { $ne: id }` ne trouve pas le document, l'upsert tente une insertion refusée par l'index unique (code 11000) et seul le niveau est alors enregistré.

MongoDB, collection `reglages` : un document par profil, `{ profilId, operationsActives, version, misAJourLe, empreinteCleParent }`, index unique sur `profilId`. Sans document, toutes les opérations sont actives. L'enregistrement est atomique : filtre « pas encore de clé ou même empreinte », `$set` de l'empreinte, `$inc` de `version` ; une autre clé provoque une insertion en double (11000) → `403`.

Côté serveur (`server/src/`) : `reglages.js` (validation des opérations actives, mise en forme `reglagesDepuis`), `progression.js` (validation, dépôt MongoDB `creerDepotMongo`, dépôt mémoire `creerDepotMemoire` pour les tests), `app.js` (routes, dépôt injecté par `obtenirDepot`), `configuration.js` (chaîne de connexion : identifiants `MONGO_INITDB_ROOT_*` ajoutés à `MONGODB_URI` s'ils sont fournis), `index.js` (connexion avec plusieurs tentatives ; tant que la base n'est pas connectée, les routes de progression répondent `503` et l'interface continue avec le stockage local).

## Choix techniques

- **Pas de texte saisi par l'enfant** : aucune donnée personnelle collectée, pas de compte enfant.
- **Vocabulaire bienveillant** : aucun mot négatif dans les messages ; un test parcourt tous les messages et toutes les explications possibles du niveau 1 (et un large échantillon des niveaux 2 et 3) pour le vérifier.
- **Objets à compter en emoji** : aucune image à télécharger, rendu correct sur téléphone et tablette.
- **Illustrations en SVG intégré** : légères, nettes sur tous les écrans, aucune ressource externe.
- **Contrôle parental et clé parent** : la question en toutes lettres protège l'accès de l'enfant aux réglages dans l'interface ; côté API, la modification des réglages exige la clé parent du navigateur (première clé reçue = clé du profil, empreinte SHA-256 stockée). Les lectures et la progression restent accessibles avec le seul identifiant du profil (données anonymes).
- **Synchronisation sans comparaison d'horloges** : réglages fusionnés d'après un compteur `version` tenu par le serveur ; cumul des réponses = cumul du serveur + séries en attente, les séries étant renvoyées avec un identifiant pour n'être jamais comptées deux fois.
- **Au moins une opération active** : garanti par l'interface (case désactivée) et par l'API (liste vide refusée).
- **Règle de niveau côté interface** : la règle est appliquée dans le navigateur (logique pure testée) ; le serveur valide le niveau (entier 1–3) et ne le laisse jamais baisser.
- **Tests** : Vitest partout. Côté interface, Testing Library vérifie le contenu, l'absence de liens externes ou de champs de saisie dans l'espace enfant, la navigation et le parcours parent complet. jsdom ne calculant pas la mise en page, les tailles minimales sont vérifiées sur les règles CSS, puis **mesurées** dans Chromium par Playwright (`client/e2e/`, 360 et 768 px : boutons ≥ 64 px, pas de défilement horizontal, parcours complet sous le préfixe de test). Côté déploiement, les fichiers Compose sont analysés (YAML) : healthchecks, ordre de démarrage, volume nommé, aucun port publié pour DevPilot.
- **Configuration par l'environnement** : aucune valeur sensible dans le code ni dans les fichiers Compose (variables `${VAR}`, modèle `.env.example`) ; données MongoDB dans le volume nommé `donnees-mongo`.
- **Relais nginx paramétré** : `client/nginx.conf` est un modèle installé dans `/etc/nginx/templates/` ; l'image nginx y remplace `${API_HOTE}` et `${API_PORT}` au démarrage (filtre `NGINX_ENVSUBST_FILTER=^API_`, les variables nginx comme `$host` restent intactes). Compose transmet `PORT` à l'API et, sous le nom `API_PORT`, au service web.
- **Authentification MongoDB** : désactivée par défaut (base isolée dans le réseau Compose) ; activée en renseignant `MONGO_INITDB_ROOT_*`, partagées par `mongo` et `api`. `scripts/activer-auth-mongo.sh` l'active sur une base existante.
- **Démarrage ordonné** : healthchecks Compose (`mongo` : `ping` mongosh ; `api` : `src/verifierSante.js`, base connectée exigée si `MONGODB_URI` est défini ; `web` : `wget` de l'accueil) et `depends_on: condition: service_healthy` (mongo → api → web). Les essais de reconnexion de l'API restent un filet de sécurité.
- **Intégration continue** : GitHub Actions lance les tests du client et du serveur, construit l'interface, lance les tests Playwright, vérifie un clone frais sous Docker (`scripts/verifier-clone-docker.sh`), construit et contrôle l'environnement DevPilot (`scripts/verifier-compose-devpilot.sh`) et recherche les secrets avec gitleaks (fichiers et historique).
- **Protection de `main`** : `scripts/proteger-branche-main.sh` (administrateur, via `gh`) interdit sur GitHub le `push --force` et la suppression ; le hook `.githooks/pre-push` fait de même localement.
- **Dépôt de référence** : code publié sur GitHub (`bosstkd/math-enfant`, branche par défaut `main`) ; le contenu suivi par Git est contrôlé par `server/test/publication.test.js`.
