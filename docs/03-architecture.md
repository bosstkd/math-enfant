# Architecture

## Vue d'ensemble

| Composant | Technologie | Rôle |
| --- | --- | --- |
| Interface (`client/`) | React 19, Vite, React Router | Application monopage destinée à l'enfant |
| Service web | nginx | Sert l'interface sur le port 8080 et relaie `/api/` vers l'API |
| API (`server/`) | Node.js 22, Express 5 | Points d'accès HTTP sous `/api` |
| Base de données | MongoDB 7 | Progression par profil anonyme (réglages parent : à venir) |

Le navigateur ne parle qu'au service web ; celui-ci transmet les requêtes `/api/...` à l'API, qui seule accède à MongoDB.

## Interface

- `src/data/operations.js` : liste unique des quatre opérations (identifiant, libellé, symbole, couleur). Toutes les pages s'appuient sur cette liste.
- `src/pages/Accueil.jsx` : page d'accueil, grille 2 × 2 de boutons, mascotte et bouton « Mes progrès ».
- `src/pages/Progression.jsx` : page « Mes progrès » (`/progression`) : progression locale affichée tout de suite, puis complétée par l'API (`synchroniserProgression`) ; affiche `TableauProgression`.
- `src/components/TableauProgression.jsx` : une carte par opération (icône, nom, `Etoiles`, étiquette d'état de la notion). Propriétés `niveaux` et `series`. Aucun classement ni score.
- `src/components/Etoiles.jsx` : niveau en 3 étoiles (`role=img`, « Niveau n sur 3 »), partagé par l'espace d'une opération et le tableau.
- `src/pages/EspaceOperation.jsx` : espace d'une opération, à l'adresse `/operation/<identifiant>` (`addition`, `soustraction`, `multiplication`, `division`), qui affiche le niveau (3 étoiles) et le composant `Exercice` au niveau atteint. Le niveau est lu dans le navigateur à l'ouverture, puis complété par l'API (le plus haut est retenu). En fin de série, il est mis à jour et enregistré. Un identifiant inconnu renvoie à l'accueil.
- `src/logique/progression.js` : règle de passage de niveau. `bilanSerie(niveau, bonnes)` renvoie `{ niveau, issue }` : ≥ 4 bonnes → niveau suivant (`monte`, ou `sommet` au niveau 3) ; 3 → `continue` ; ≤ 2 → `rejouer` ; jamais de rétrogradation. Messages et boutons de fin de série (`MESSAGES_FIN`, `BOUTONS_FIN`). `etatNotion(serie)` : `acquise` si la dernière série compte ≥ 4 bonnes sur 5, `a-revoir` sinon, `a-decouvrir` si aucune série ; libellés `LIBELLES_NOTION` ; `serieValide`, `serieLaPlusRecente` (fusion par date).
- `src/services/progression.js` : profil anonyme (UUID v4 créé par `crypto.randomUUID`, clé `maths-en-jouant.profil` du `localStorage`) et niveaux (clé `maths-en-jouant.niveaux`). dernière série par opération (clé `maths-en-jouant.series`, `{ niveau, bonnes, le }`). `synchroniserProgression()` lit l'API et fusionne (niveau : le plus haut ; série : la plus récente) ; `synchroniserNiveaux()` en renvoie les niveaux ; `enregistrerNiveau(operation, niveau, serie?)` écrit localement puis envoie `PUT` à l'API (avec la série jouée). Hors ligne, tout fonctionne avec le stockage local. Les URL sont construites à partir du préfixe de l'application (`import.meta.env.BASE_URL + 'api/...'`).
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

Seuls le niveau atteint et le bilan de la dernière série sont enregistrés, par **profil anonyme** et par opération. Le profil est un identifiant aléatoire (UUID v4) créé par le navigateur : aucun nom, aucune donnée personnelle.

- Navigateur (`localStorage`) : `maths-en-jouant.profil` (identifiant) , `maths-en-jouant.niveaux` (niveau par opération) et `maths-en-jouant.series` (dernière série par opération, datée). Permet l'affichage immédiat et le fonctionnement hors ligne.
- MongoDB, collection `progressions` : un document par profil et par opération.

| Champ | Type | Description |
| --- | --- | --- |
| `profilId` | texte | identifiant anonyme (UUID v4) |
| `operation` | texte | `addition`, `soustraction`, `multiplication` ou `division` |
| `niveau` | entier | niveau atteint, de 1 à 3 |
| `derniereSerie` | objet | dernière série jouée : `niveau` (1–3), `bonnes` (0–5, réussis du premier coup), `le` (date de réception) ; absent si aucune série |
| `creeLe` | date | création du document |
| `misAJourLe` | date | dernier enregistrement |

Index unique sur (`profilId`, `operation`), créé au démarrage. L'enregistrement utilise `$max` : un niveau ne peut jamais redescendre, même si une requête plus ancienne arrive en retard. La dernière série est remplacée à chaque enregistrement qui en contient une. L'état des notions (`acquise` / `a-revoir` / `a-decouvrir`) est calculé à la lecture (`progressionParOperation`), jamais stocké.

Côté serveur (`server/src/`) : `progression.js` (validation, dépôt MongoDB `creerDepotMongo`, dépôt mémoire `creerDepotMemoire` pour les tests), `app.js` (routes, dépôt injecté par `obtenirDepot`), `index.js` (connexion avec plusieurs tentatives ; tant que la base n'est pas connectée, les routes de progression répondent `503` et l'interface continue avec le stockage local).

## Choix techniques

- **Pas de texte saisi par l'enfant** : aucune donnée personnelle collectée, pas de compte enfant.
- **Vocabulaire bienveillant** : aucun mot négatif dans les messages ; un test parcourt tous les messages et toutes les explications possibles du niveau 1 (et un large échantillon des niveaux 2 et 3) pour le vérifier.
- **Objets à compter en emoji** : aucune image à télécharger, rendu correct sur téléphone et tablette.
- **Illustrations en SVG intégré** : légères, nettes sur tous les écrans, aucune ressource externe.
- **Règle de niveau côté interface** : la règle est appliquée dans le navigateur (logique pure testée) ; le serveur valide le niveau (entier 1–3) et ne le laisse jamais baisser.
- **Tests** : Vitest partout. Côté interface, Testing Library vérifie le contenu, l'absence de liens externes ou de champs de saisie, et la navigation. jsdom ne calculant pas la mise en page, les tailles minimales sont vérifiées sur les règles CSS.
- **Intégration continue** : GitHub Actions lance les tests du client et du serveur et construit l'interface.
