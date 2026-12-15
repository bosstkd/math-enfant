# Les Maths en Jouant

Les Maths en Jouant est une application web éducative qui aide les enfants de 6 à 10 ans à apprendre les quatre opérations : addition, soustraction, multiplication et division. Elle fonctionne sur téléphone, tablette et ordinateur.

L'application est pensée pour être utilisée seul par un jeune enfant : gros boutons illustrés, très peu de texte, une mascotte (Pilou le hibou) qui l'accompagne, aucune publicité, aucun lien externe et aucune information personnelle demandée.

## État actuel

- Page d'accueil avec les quatre opérations et la mascotte.
- Un espace par opération avec une série de 5 calculs à choix de réponse (3 propositions).
- Trois niveaux de difficulté par opération : 4 bonnes réponses sur 5 débloquent le niveau suivant ; le niveau ne redescend jamais.
- Le niveau atteint est retrouvé au retour dans l'application, grâce à un profil anonyme (identifiant aléatoire, sans nom) enregistré dans le navigateur et sur le serveur.
- Un tableau « Mes progrès » : pour chaque opération, le niveau atteint en étoiles et l'état de la notion (« Acquis » si la dernière série est réussie à 4 sur 5 ou plus, « À revoir » sinon, « À découvrir » si elle n'a jamais été jouée), sans classement ni comparaison.
- Un espace parent, protégé par une question de contrôle (une addition écrite en toutes lettres) : niveau atteint et taux de bonnes réponses par opération et pour le jeu « Dizaines et unités » (en lecture seule), choix des opérations proposées à l'enfant (au moins une reste toujours proposée) et réglage « Sons ».
- Une « Petite boutique » dans chaque espace : payer le panier (addition), rendre la monnaie (soustraction), payer plusieurs fois le même article (multiplication) avec des pièces et billets pour jouer, ou partager des articles ou de l'argent entre 2 à 5 enfants au toucher (division, toujours sans reste) ; montants ≤ 20 au niveau 1, ≤ 100 € ensuite ; comptée dans la progression de l'opération.
- Un jeu « Dizaines et unités » (carte de l'accueil, visible si l'addition ou la soustraction est proposée) : composer un nombre avec des barres de dix et des cubes (9 de chaque au plus), lire un assemblage parmi 3 nombres, ou décomposer un nombre en dizaines et unités ; nombres de 10 à 50 au niveau 1, de 10 à 99 ensuite ; suivi comme une notion à part dans « Mes progrès ».
- Un autocollant gagné à chaque série terminée, réussie ou non (24 autocollants dessinés en SVG, identiques sur tous les appareils, les manquants d'abord), rangé dans l'album « Mon album » de l'accueil : autocollants obtenus en couleur, emplacements vides en silhouette, sans chiffre ni partage ; conservé dans le navigateur et sur le serveur avec le même profil anonyme.
- « Le marché » dans l'espace Addition : choisir un étal (fruits et légumes, boulangerie, jouets), puis payer un panier de 2 ou 3 objets illustrés avec les pièces et billets pour jouer (montant posé toujours affiché) ; correction avec l'addition des prix dessinée ; comptée dans la progression de l'addition, autocollant en fin de partie.
- « Rendre la monnaie » dans l'espace Soustraction : un client achète 1 à 3 objets d'un étal et paie avec un billet ; l'enfant compose la monnaie au toucher (toute combinaison de la bonne somme est juste) ; correction avec le billet, le prix et un exemple de monnaie dessinés ; comptée dans la progression de la soustraction, autocollant en fin de partie.
- « Le panier » dans les espaces Multiplication (remplir des sachets identiques puis dire le total) et Division (partager des objets équitablement entre 2 à 5 enfants, sans reste), au toucher, avec 10 sortes d'objets illustrés ; correction avec les sachets remplis ou le partage fait et le calcul écrit ; comptée dans la progression de l'opération, autocollant en fin de partie.
- « La grenouille » dans les espaces Addition (sauts en avant) et Soustraction (sauts en arrière) : une ligne numérique (0 à 10 au niveau 1, 0 à 20 au niveau 2, jusqu'à 100 au niveau 3 avec des bonds de 10 puis des sauts de 1, au plus 21 graduations affichées) ; l'enfant touche la graduation où la grenouille arrive, puis la voit faire chaque saut avec un petit son (dès l’indice, arrivée écrite « ? » ; sa graduation touchée marquée à côté de la bonne avec la solution) ; comptée dans la progression de l'opération, autocollant en fin de partie.
- « La balance » dans les espaces Addition et Soustraction : calcul à trou (« 5 + ? = 8 », « 9 − ? = 4 ») ; l'enfant ajoute ou retire un objet à la fois (boutons « + » / « − ») sur un plateau jusqu'à l'équilibre (la balance penche du côté le plus lourd), puis touche « Vérifier » ; au plus 20 objets par plateau ; comptée dans la progression de l'opération, autocollant en fin de partie.
- Pilou présente la petite boutique, le marché, la monnaie, le panier, la grenouille, la balance et le jeu des dizaines à leur première ouverture (bouton « Présentation » pour revoir), et réagit à chaque réponse : joie pour une bonne réponse, encouragement sinon, jamais de tristesse.
- Des sons courts et doux (bonne réponse, réponse à revoir, toucher, pièce, tiroir-caisse, fanfare de l'autocollant, Pilou, saut de la grenouille ; les clochettes de la petite fête sont fondues dans le son de la réponse : jamais deux sons à la fois), joués seulement après le premier toucher, sans musique de fond, chacun accompagné de son équivalent visuel ; un gros bouton son sur chaque écran de l'enfant (actif par défaut, choix gardé sur l'appareil) et un réglage « Sons » dans l'espace parent qui coupe tout et bloque ce bouton (cadenas).
- Après chaque réponse, un encouragement de Pilou ; si la réponse est à revoir, un indice illustré avec des objets à compter (dizaines regroupées pour les grands nombres), sans donner la réponse, et le choix de réessayer ou de voir la solution.
- Une charte graphique unique pour tous les écrans de l'enfant : mêmes couleurs, police très lisible (Andika, fournie avec l'application), textes contrastés, zones à toucher d'au moins 56 × 56 pixels, aucun débordement sur téléphone ou tablette, animations coupées quand l'appareil demande moins de mouvement.
- Application installable sur l'écran d'accueil du téléphone, de la tablette ou de l'ordinateur, avec l'icône de Pilou : elle s'ouvre alors en plein écran, sans barre d'adresse, et se joue sans connexion après une première ouverture (service worker : écrans, dessins, police, sons en cache ; l'API n'est jamais mise en cache ; Pilou rassure l'enfant quand les progrès ou l'album ne peuvent pas être lus ; une nouvelle version s'applique à l'ouverture suivante). L'installation se fait depuis l'espace parent seulement (bouton « Installer l'application », ou mode d'emploi sur iPhone et iPad) : l'enfant ne voit jamais d'invite d'installation.
- Code publiable sans exposer d'information sensible : configuration par variables d'environnement (modèle `.env.example`), aucun secret dans le dépôt (contrôle gitleaks).

## Sommaire

Le fichier `README.md` à la racine du dépôt résume le projet, son lancement rapide avec Docker Compose et le lancement des tests en conteneurs (`./scripts/tests-conteneurs.sh`, même commande que la CI) et ses prérequis Docker/WSL.


- [Guide utilisateur](01-guide-utilisateur.md) : utilisation de l'application pas à pas.
- [Installation](02-installation.md) : prérequis, configuration, démarrage, dépôt GitHub de référence, déploiement et sauvegarde.
- [Architecture](03-architecture.md) : composants, données, choix techniques et limites connues.
- [API](04-api.md) : description des points d'accès du serveur.
- [Recette des sons](preuves/sons-recette.md) : vérification manuelle des sons sur téléphone et tablette (iOS et Android), avec les expressions de Pilou et les confettis, et écoute du son « à revoir » par l'équipe.
- [Recette des illustrations](preuves/illustrations-recette.md) : rendu des dessins sur téléphone et tablette (iOS et Android) et relecture graphique par l'équipe.
- [Recette de l'installation](preuves/installation-recette.md) : ajout à l'écran d'accueil (Safari iOS), installation (Chrome Android), icône sur le lanceur, plein écran, hors connexion et mise à jour, sur de vrais appareils.
  Les trois recettes se consignent avec `node scripts/consigner-recette.mjs` (saisie à remplir, fiche mise à jour, statut déduit des cases).
- [Dette technique](05-dette-technique.md) : registre des dettes ouvertes (dont MongoDB 4.4 en fin de vie).
- [Diagnostic WSL2](diagnostic-wsl2.md) : erreur d'origine du démarrage DevPilot sous WSL2, versions de Docker et correction.
- [Preuve WSL2](preuves/wsl2-redeploiement.md) : exécution réelle de « Tester l'application » sur le poste du décideur (statut, sorties brutes).
- [Preuve MongoDB 4.4](preuves/mongodb-44-wsl2.md) : MongoDB 4.4.29 en bonne santé et suite de tests au vert sur le poste WSL2 (pièce jointe de la preuve WSL2).
- [Preuve du démarrage WSL2](preuves/demarrage-wsl2-mongo44.md) : démarrage en une commande avec MongoDB 4.4.29 sur le poste du décideur, échec initial et sa cause, exercice joué et progression relue en base (reprend la preuve MongoDB 4.4).
- [Preuve de mise en service](preuves/mise-en-service/README.md) : application complète en service sur le poste WSL2 (commit testé, versions, santé, HTTP 200, capture, Playwright sur l'accueil réel, mongo non exposé), puis revenue seule après redémarrage de Docker et après `wsl --shutdown` ; valide aussi la story #218.
- [Preuve du démarrage contrôlé](preuves/demarrer-app/README.md) : `./demarrer-app.sh` et les commandes du README « Lancer l'application » exécutés tels quels avec le vrai Docker (port occupé, port publié, volume de la version 8 et libellé réel du journal de mongo, redémarrage automatique après `wsl --shutdown`).
- [Constat du bouton DevPilot](preuves/bouton-devpilot.md) : commande Compose réellement lancée par le bouton « Tester l'application » (statut, étiquettes relevées).
