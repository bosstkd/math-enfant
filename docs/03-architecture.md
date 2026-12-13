# Architecture

## Vue d'ensemble

| Composant | Technologie | Rôle |
| --- | --- | --- |
| Interface (`client/`) | React 19, Vite, React Router | Application monopage destinée à l'enfant |
| Service web | nginx | Sert l'interface sur le port 8080 et relaie `/api/` vers l'API |
| API (`server/`) | Node.js 22, Express 5 | Points d'accès HTTP sous `/api` |
| Base de données | MongoDB 7 | Stockage (progression, réglages parent : à venir) |

Le navigateur ne parle qu'au service web ; celui-ci transmet les requêtes `/api/...` à l'API, qui seule accède à MongoDB.

## Interface

- `src/data/operations.js` : liste unique des quatre opérations (identifiant, libellé, symbole, couleur). Toutes les pages s'appuient sur cette liste.
- `src/pages/Accueil.jsx` : page d'accueil, grille 2 × 2 de boutons et mascotte.
- `src/pages/EspaceOperation.jsx` : espace d'une opération, à l'adresse `/operation/<identifiant>` (`addition`, `soustraction`, `multiplication`, `division`), qui affiche le composant `Exercice`. Un identifiant inconnu renvoie à l'accueil.
- `src/logique/generateur.js` : générateur d'exercices, sans dépendance à React. `genererExercice(operation, niveau, aleatoire)` renvoie `{ operation, a, b, resultat, enonce, propositions }` ; `genererSerie(...)` renvoie 5 exercices (sans doublon quand c'est possible). Les bornes sont décrites par niveau dans `NIVEAUX` (seul le niveau 1 existe). Les 2 mauvaises propositions sont des voisins du résultat (± 1 à 3), distinctes et jamais négatives ; l'ordre des 3 propositions est mélangé. La source de hasard est injectable pour les tests.
- `src/components/Exercice.jsx` : série de 5 calculs ; affiche l'énoncé, 3 boutons de réponse et une progression en 5 points ; toucher une réponse affiche la correction (`Feedback`) ; « Réessayer » revient au même calcul, « Suivant » passe au calcul suivant ; écran de fin avec « Rejouer ». Propriété optionnelle `onReponse({ exercice, reponse, correcte })`, appelée à chaque essai, pour brancher le suivi. Aucun minuteur, aucun compteur d'erreurs.
- `src/components/Feedback.jsx` : correction après une réponse. Bonne réponse : message positif de Pilou et calcul complet. Réponse à revoir : message bienveillant, illustration (`Illustration`) faite de boîtes d'objets à compter, phrase d'explication, calcul complet, boutons « Réessayer » et « Suivant ».
- `src/logique/feedback.js` : banque de messages (`MESSAGES_BRAVO`, `MESSAGES_ENCOURAGEMENT`, tirage par `choisirMessage`) et modèles d'explication. `expliquer(exercice)` renvoie la phrase, le calcul complet, l'objet dessiné et les groupes d'objets : addition = deux groupes réunis par « + » (🍎) ; soustraction = un groupe dont les objets enlevés sont estompés (🍪) ; multiplication = a groupes de b (⭐) ; division = b groupes égaux contenant chacun le quotient (🍬).
- `src/components/Mascotte.jsx` : Pilou le hibou, dessiné en SVG, avec une bulle de message.
- `src/components/IconeOperation.jsx` : icône SVG d'une opération (symbole dans une pastille colorée).
- `src/styles.css` : mise en page « mobile d'abord ». La grille utilise des colonnes fluides (`minmax(0, 1fr)`), sans largeur fixe, ce qui évite tout défilement horizontal dès 360 px de large ; chaque bouton mesure au moins 64 × 64 px.

## Routage et préfixe d'URL

L'argument de build `BASE_HREF` est transmis à Vite (`base`), qui préfixe les ressources ; le routeur utilise la même valeur comme `basename`. nginx renvoie `index.html` pour toute route inconnue afin que les adresses profondes fonctionnent. Les appels d'API se font par chemins relatifs.

## Données

Aucune donnée n'est encore enregistrée : les exercices sont générés dans le navigateur et les réponses ne sont pas conservées. L'API se connecte à MongoDB via `MONGODB_URI` (avec plusieurs tentatives au démarrage) et reste disponible si la base ne l'est pas.

## Choix techniques

- **Pas de texte saisi par l'enfant** : aucune donnée personnelle collectée, pas de compte enfant.
- **Vocabulaire bienveillant** : aucun mot négatif dans les messages ; un test parcourt tous les messages et toutes les explications possibles du niveau 1 pour le vérifier.
- **Objets à compter en emoji** : aucune image à télécharger, rendu correct sur téléphone et tablette.
- **Illustrations en SVG intégré** : légères, nettes sur tous les écrans, aucune ressource externe.
- **Tests** : Vitest partout. Côté interface, Testing Library vérifie le contenu, l'absence de liens externes ou de champs de saisie, et la navigation. jsdom ne calculant pas la mise en page, les tailles minimales sont vérifiées sur les règles CSS.
- **Intégration continue** : GitHub Actions lance les tests du client et du serveur et construit l'interface.
