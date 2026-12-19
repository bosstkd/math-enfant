# Guide utilisateur

Ce guide explique comment un enfant (ou un parent qui l'accompagne) utilise l'application.

## Lancer l'application sur l'ordinateur (équipe)

1. Ouvrez un terminal WSL dans le dossier de l'application.
2. Tapez `./demarrer-app.sh` puis Entrée.
3. Le script vérifie l'ordinateur et affiche chaque contrôle en français. S'il s'arrête, lisez le message : il dit quoi faire (par exemple changer `APP_PORT` dans le fichier `.env` si le port est déjà pris). Il n'efface jamais vos données.
4. Quand il affiche « Application prête : http://localhost:8080/ (port 8080) », ouvrez cette adresse dans le navigateur de Windows (Edge, Chrome ou Firefox) : WSL2 la relaie sans réglage.
5. Le port 8080 est déjà pris ? Écrivez par exemple `APP_PORT=8081` à la fin du fichier `.env`, relancez `./demarrer-app.sh`, puis ouvrez `http://localhost:8081`.
6. Pour que l'application revienne seule après un redémarrage de l'ordinateur, Docker doit redémarrer avec WSL (Docker Desktop lancé à l'ouverture de session, ou systemd activé dans WSL). La marche à suivre et chaque message possible du script sont expliqués dans la section « Lancer l'application » du `README.md` à la racine du projet.

## Ouvrir l'application

1. Ouvrez l'adresse de l'application dans le navigateur du téléphone, de la tablette ou de l'ordinateur.
2. Aucun compte parent sur cet appareil : la carte d'aventure s'ouvre directement, avec ou sans réseau. L'enfant peut jouer ; ses progrès et son album restent sur cet appareil seulement (rien n'est envoyé). Pour les sauvegarder et suivre plusieurs enfants, ouvrez l'espace parent (bouton « Parents », question de contrôle) et créez un compte : à la première liste de profils, ces données sont rattachées au premier profil d'enfant.
3. Parent connecté : l'**écran des avatars** s'affiche d'emblée, sans montrer d'abord un autre écran (voir ci-dessous). Rien n'est demandé à l'enfant : ni nom, ni mot de passe, ni code.
4. La session du parent a expiré (après 30 jours) : l'application ouvre l'**espace parent** (question de contrôle, puis « Reconnexion nécessaire »). Une fois reconnecté, touchez « Accueil ».
5. Sans connexion au serveur (application installée, réseau coupé), l'écran des avatars reprend les profils déjà connus de l'appareil ; si l'appareil n'en connaît aucun, la carte d'aventure s'ouvre directement.

## Choisir son avatar (enfant)

1. Au lancement, l'écran montre un gros bouton par enfant : son avatar (un animal dessiné) et, en dessous, son surnom. L'enfant n'a rien à lire : il touche son avatar.
2. La carte d'aventure s'ouvre aussitôt. En haut à gauche, un bouton rond montre l'avatar choisi.
3. Pour **changer de joueur**, touchez ce bouton rond (dans n'importe quel écran de jeu) : l'écran des avatars revient.
4. Le dernier avatar choisi est gardé sur l'appareil (il est entouré sur l'écran des avatars), mais chaque nouveau lancement de l'application repasse par l'écran des avatars : un enfant n'entre jamais dans le profil d'un autre sans le choisir. Recharger la page pendant une partie, en revanche, laisse l'enfant là où il était.
5. Aucun profil encore créé : Pilou et un seul bouton « Parents » s'affichent ; il ouvre l'espace parent, toujours protégé par sa question. Les profils se créent, se renomment et se suppriment **uniquement** dans « Mes enfants » de l'espace parent, jamais depuis l'écran des avatars.
6. L'écran des avatars n'a ni lien vers l'extérieur, ni publicité, ni champ à remplir.

Chaque enfant a **ses propres** progrès, étoiles, notions, autocollants, opérations proposées et réglage du son : quand Lou puis Sam jouent l'un après l'autre sur le même appareil, rien de Lou n'apparaît chez Sam. Ses données le suivent sur tout appareil où le parent est connecté. Seule une partie interrompue en cours de série reste commune à l'appareil.

## Jouer sans connexion

Après une première ouverture avec Internet, l'application garde tout ce qu'il faut pour jouer (écrans, dessins, police, sons, Pilou, icônes) :

1. Sans connexion (avion, voiture, zone sans réseau), ouvrez l'application comme d'habitude, ou l'icône installée : la carte d'aventure s'affiche, jamais une page d'erreur du navigateur.
2. Tous les jeux se jouent normalement : réponses, indices, solutions, niveaux et autocollants.
3. Dans « Mes progrès » et « Mon album », si les données sauvegardées ne peuvent pas être lues, Pilou dit : « Pas de connexion pour l'instant, tes jeux sont toujours là ! ». Les progrès et autocollants déjà connus de l'appareil restent affichés.
4. Au retour de la connexion, les séries jouées entre-temps partent seules vers la sauvegarde et apparaissent dans « Mes progrès » et dans l'espace parent, sans rien faire.

**Plusieurs enfants sans connexion** : une fois le parent connecté une première fois sur l'appareil, la liste des profils et leurs avatars y est gardée. Sans réseau, l'écran des avatars s'affiche donc quand même, et « Changer de joueur » fonctionne : chaque enfant joue sur son profil. Chaque série attend sur l'appareil avec le profil et le compte parent qui l'ont jouée, puis part, au retour du réseau, sur le bon profil et une seule fois.

- **Connexion du parent expirée** : rien n'est perdu. Dans l'espace parent, un encadré « Reconnexion nécessaire » s'affiche au-dessus de l'écran de connexion ; reconnectez-vous et les séries en attente partent aussitôt.
- **Un autre parent se connecte sur le même appareil** avec un autre compte : les séries du premier compte ne partent jamais sous ce compte ; elles attendent que le premier compte se reconnecte.
- **Profil supprimé entre-temps** depuis un autre appareil : ses séries en attente sont abandonnées (comme le reste de ses données) ; celles des autres enfants partent normalement.

Quand une nouvelle version de l'application est publiée, elle se télécharge discrètement et ne s'applique qu'à la prochaine ouverture : aucune partie en cours n'est interrompue, aucune fenêtre ne s'ouvre dans l'espace enfant. Un parent peut l'appliquer tout de suite depuis l'espace parent (« Mettre à jour », voir plus bas).

## Installer l'application sur l'écran d'accueil (parent)

L'application peut être installée comme une application ordinaire : son icône (Pilou, la mascotte) apparaît alors sur l'écran d'accueil, et l'enfant l'ouvre d'un geste, en plein écran, sans navigateur ni barre d'adresse.

L'installation se fait **uniquement depuis l'espace parent** : l'application retient l'invite d'installation du navigateur, si bien que l'enfant ne voit jamais de bandeau ni de bouton « Installer » dans ses écrans.

1. Ouvrez l'adresse de l'application dans le navigateur de l'appareil, puis entrez dans l'espace parent (voir « Entrer dans l'espace parent » plus bas).
2. En bas de l'espace parent, selon l'appareil :
   - **Chrome ou Edge (ordinateur, Android)** : touchez le gros bouton **« Installer l'application »**, puis confirmez dans la fenêtre du navigateur. Si vous refusez, le bouton reste là pour plus tard ;
   - **iPhone ou iPad** : un mode d'emploi illustré remplace le bouton : touchez **« Partager »**, puis **« Sur l'écran d'accueil »** ;
   - **autre navigateur (Firefox par exemple)** : une phrase vous invite à ouvrir l'application avec Chrome ou Edge.
3. L'icône « Maths en Jouant » apparaît sur l'écran d'accueil (ou dans le menu Démarrer sous Windows).
4. Touchez l'icône : l'application s'ouvre en plein écran, aux couleurs de la charte. Une fois installée, le bouton et le mode d'emploi ne sont plus affichés.

Sur un vrai téléphone ou une vraie tablette, l'installation exige une adresse sécurisée (HTTPS) : elle sera possible une fois l'application mise en ligne en HTTPS. Sur l'ordinateur, l'adresse locale `http://localhost:8080` suffit.

Après une première ouverture, les écrans de l'application (images, sons, police) sont gardés sur l'appareil ; les progrès sont envoyés au serveur dès que le réseau revient. Une nouvelle version de l'application est prise en compte quand toutes ses fenêtres ont été fermées puis rouvertes, ou tout de suite par le bouton « Mettre à jour » de l'espace parent.

## La page d'accueil : la carte d'aventure

La page d'accueil est une **carte d'aventure** dessinée (mer, terre et chemin en pointillés). Elle présente :

- **Pilou le hibou**, la mascotte, qui dit bonjour avec une petite phrase : « Coucou, choisis ton monde ! ».
- **Un monde par opération**, posé sur la carte. Chaque monde est un gros bouton de la couleur de l'opération, avec son dessin, son nom de monde et le nom de l'opération :

| Monde | Opération | Dessin | Couleur |
| --- | --- | --- | --- |
| Île Plus | Addition | une île avec un palmier | framboise |
| Forêt Moins | Soustraction | des sapins et un écureuil | bleu |
| Mont Fois | Multiplication | des montagnes et des rangées de cristaux | vert |
| Château Partage | Division | un château aux tours pareilles | orange foncé |

Toucher un monde ouvre l'espace de son opération, avec ses exercices et ses jeux. Les mondes apparaissent avec une courte animation, qui disparaît si l'appareil est réglé pour réduire les animations. La carte n'affiche ni score, ni classement, ni compte à rebours. Les lecteurs d'écran annoncent chaque monde par le nom de son opération (« Addition »…).

Sous les mondes, un bouton violet **« ⭐ Mes progrès »** ouvre le tableau de progression (voir plus bas), et un petit bouton discret **« 🔒 Parents »** ouvre l'espace parent (voir « L'espace parent »).

Sous les opérations, une carte violette **« 🧱 Dizaines et unités »** ouvre le jeu des dizaines (voir plus bas). Elle est visible dès que l'addition ou la soustraction est proposée à l'enfant.

Un bouton rose **« 📒 Mon album »** ouvre l'album d'autocollants (voir plus bas).

Si le parent a retiré certaines opérations, seuls les mondes des opérations choisies apparaissent sur la carte (au prochain affichage de la page d'accueil).

**Le décor du monde** : dans l'espace d'une opération et dans ses jeux (petite boutique, marché, panier, grenouille, balance), l'écran reprend le décor du monde — un liseré de sa couleur en haut et son paysage en bas de l'écran (vagues de l'île, collines de la forêt, montagnes, remparts du château).

Les boutons sont grands pour être faciles à toucher avec le doigt, même sur un petit téléphone. Il n'est pas nécessaire de faire défiler l'écran sur le côté. L'application est vérifiée automatiquement avec les moteurs des trois familles de navigateurs : celui de Safari (iPhone, iPad), celui de Chrome (Android) et Firefox. Ces vérifications se font sur ordinateur : un essai sur un vrai iPhone ou iPad reste conseillé.

## Choisir une opération

1. Touchez le bouton de l'opération souhaitée (par exemple le bouton rose « Addition »).
2. L'espace de cette opération s'ouvre : son symbole et son nom s'affichent en grand, et une série de calculs commence aussitôt.

## Jouer une série de calculs

1. Pilou dit : « Trouve la bonne réponse ! ». Un calcul s'affiche en grand, par exemple `7 + 5 = ?`.
2. En dessous, **trois gros boutons** proposent chacun un nombre : un seul est le bon résultat.
3. Touchez le bouton de votre choix : Pilou réagit aussitôt (voir ci-dessous).
4. Une rangée de **cinq petits ronds** montre où l'on en est dans la série : un rond se colore à chaque calcul fait.
5. Après le cinquième calcul, Pilou fait le bilan de la série (voir « Les niveaux » ci-dessous) et propose une nouvelle série de 5 calculs.
6. Une série quittée avant la fin (bouton « Accueil », page fermée ou rechargée) est gardée sur l'appareil : en revenant dans la même opération, l'enfant la reprend au même calcul ; elle compte une fois terminée. Si le niveau a changé entre-temps, une nouvelle série commence.

## La petite boutique

Dans chacun des quatre espaces (**Addition**, **Soustraction**, **Multiplication**, **Division**), une carte « 🏪 Petite boutique » ouvre un jeu de marchande. Elle n'apparaît que si le parent a laissé l'opération proposée à l'enfant.

1. Un bandeau « **Argent pour jouer** » (avec une pièce souriante marquée « JEU ») rappelle que l'argent est pour de faux : il n'y a rien à acheter pour de vrai, ni publicité, ni lien vers un autre site.
2. Des articles illustrés s'affichent avec leur prix en euros entiers (par exemple 🧸 Peluche 12 €). Le catalogue compte 12 articles.
3. **Addition** — Pilou dit « Compose le total ! » : 2 ou 3 articles sont dans le panier ; l'enfant pose sur le plateau des pièces (1 €, 2 €) et des billets (5 €, 10 €, 20 €, 50 €) pour faire le prix total.
4. **Soustraction** — Pilou dit « Rends la monnaie ! » : un article et la somme donnée (« Tu donnes 20 € ») s'affichent ; l'enfant pose la monnaie à rendre. La somme donnée est toujours plus grande que le prix.
5. **Multiplication** — Pilou dit « Compose le total ! » : le panier contient plusieurs fois le même article (par exemple 4 × 📒 Cahier 5 €) ; l'enfant compose le prix total avec les pièces et billets. En cas d'aide, Pilou explique l'addition répétée (« 5 + 5 + 5 + 5 = 20 € »).
6. **Division** — Pilou dit « Partage en parts égales ! » : des articles (au niveau 1) ou de l'argent pour jouer sont à partager entre 2 à 5 enfants dessinés. L'enfant touche une part (elle se soulève), puis touche un enfant pour la lui donner ; toucher à nouveau la part la repose. Pour corriger son partage à tout moment, il touche les parts reçues par un enfant (« Reprendre une part ») : une part retourne dans le tas. Si un enfant a reçu des parts de valeurs différentes (par exemple des billets de 5 € et des pièces de 2 €), elles sont rangées par valeur et l'enfant touche celle qu'il veut reprendre. Quand il a fini (ou dès qu'il le souhaite), il choisit parmi 3 réponses « Chacun reçoit ? ». Le partage tombe toujours juste : il n'y a jamais de reste. En cas d'aide, Pilou montre les parts égales (« On partage 12 € entre 3 enfants : 4 € chacun. »).
7. Toucher une pièce ou un billet de la réserve le pose sur le plateau ; toucher une pièce posée la retire. Le total du plateau n'est pas affiché : c'est à l'enfant de compter.
8. Le gros bouton **Valider** (ou la réponse choisie, pour le partage) vérifie la réponse : Pilou encourage et explique le calcul, exactement comme pour les autres calculs (indice, « Réessayer », « Solution », « Suivant »). Avec « Réessayer », l'argent posé (ou le partage commencé) est retrouvé tel quel : il suffit de le corriger.
9. Une partie compte 5 achats ou partages. Le bilan compte pour le **niveau** et le tableau **Mes progrès** de l'opération, comme une série de calculs. Une partie quittée avant la fin est gardée sur l'appareil : en revenant dans la boutique de la même opération, l'enfant la reprend là où il l'avait laissée (même achat, même argent posé) ; elle compte une fois terminée. Si le niveau a changé entre-temps, une nouvelle partie commence.

Au niveau 1, tous les montants (prix, totaux, sommes données, sommes ou articles à partager) restent inférieurs ou égaux à 20 ; aux niveaux 2 et 3, ils vont jusqu'à 100 € (addition : 2 articles au niveau 2, 3 au niveau 3 ; multiplication : 2 à 5 articles identiques aux niveaux 1 et 2, 6 à 9 au niveau 3 ; division : 21 à 50 € au niveau 2, 51 à 100 € au niveau 3, en pièces ou billets de même valeur, 20 parts au plus). Le bouton en haut ramène à l'espace de l'opération.

## Le marché (addition)

Dans l'espace **Addition**, une carte « Le marché » ouvre un jeu de courses. Elle n'apparaît que si le parent a laissé l'addition proposée à l'enfant (sinon la page renvoie à l'accueil).

1. Le bandeau « **Argent pour jouer** » reste affiché pendant tout le jeu : l'argent est pour de faux, il n'y a ni achat réel, ni publicité, ni lien vers un autre site.
2. Pilou dit « Choisis un étal ! » : trois gros boutons proposent **Fruits et légumes**, **Boulangerie** et **Jouets**. Chaque étal a ses objets dessinés avec leur prix (par exemple Carotte 2 €, Baguette 2 €, Robot 20 €). Le bouton de l'étal choisi, en haut du jeu, permet d'en changer.
3. Pilou dit « Paie le panier ! » : 2 ou 3 objets de l'étal sont dans le panier, chacun avec son prix.
4. L'enfant touche les pièces (1 €, 2 €) et les billets (5 €, 10 €, 20 €, 50 €) pour les poser sur le plateau ; toucher une pièce ou un billet posé le retire. Sous le plateau, « **Tu donnes … €** » affiche en permanence le montant posé. Aucun glisser-déposer : tout se fait en touchant.
5. **Valider** : si le montant posé est égal au total du panier, Pilou félicite. Sinon, Pilou encourage et montre l'addition des prix avec les objets dessinés (« 2 € + 4 € + 5 € = ? ») et un indice ; « Réessayer » retrouve l'argent posé pour le corriger, « Solution » affiche le total (« = 11 € »).
6. Une partie compte 5 paniers. Elle compte pour le **niveau** de l'addition et pour la ligne **Addition** de « Mes progrès » (pas de ligne à part pour le marché). Une partie terminée donne un **autocollant** pour l'album. Une partie quittée est reprise au même panier en revenant dans le même étal.

Au niveau 1, le total du panier est d'au plus 20 € ; aux niveaux 2 et 3, il va de 21 à 100 € (2 objets au niveau 2, 3 au niveau 3). Aucun chronomètre, aucun score affiché.

## Rendre la monnaie (soustraction)

Dans l'espace **Soustraction**, une carte « Rendre la monnaie » ouvre le même marché, mais c'est l'enfant qui tient l'étal. Elle n'apparaît que si le parent a laissé la soustraction proposée à l'enfant (sinon la page renvoie à l'accueil).

1. Le bandeau « **Argent pour jouer** » reste affiché, comme au marché.
2. Pilou dit « Choisis un étal ! » : **Fruits et légumes**, **Boulangerie** ou **Jouets** (mêmes objets et mêmes prix qu'au marché).
3. Pilou dit « Rends la monnaie ! » : un client (un enfant dessiné) achète 1 à 3 objets. L'écran montre chaque objet avec son prix, le **prix** total de l'achat et le **billet** donné par le client (5 €, 10 €, 20 € ou 50 €, toujours plus que le prix).
4. L'enfant touche les pièces et billets du porte-monnaie pour composer la monnaie sur le plateau ; toucher l'argent posé le retire. « **Tu rends … €** » affiche en permanence la somme posée.
5. **Valider** : toute combinaison est juste si sa somme est égale au billet moins le prix (par exemple pour 7 € : 5 € + 2 €, ou 2 € + 2 € + 2 € + 1 €). Sinon, Pilou encourage et montre le billet, moins les objets achetés et leur prix, égale « ? », avec un indice (« Pars de 13 € et compte jusqu'à 20 € ! ») ; « Réessayer » retrouve l'argent posé, « Solution » montre la monnaie attendue et un exemple de pièces et billets justes.
6. Une partie compte 5 clients. Elle compte pour le **niveau** de la soustraction et pour la ligne **Soustraction** de « Mes progrès ». Une partie terminée donne un **autocollant**. Une partie quittée est reprise au même client en revenant dans le même étal.

Au niveau 1, le billet est de 5, 10 ou 20 € (1 ou 2 objets) ; aux niveaux 2 et 3, il va jusqu'à 50 € (montants jusqu'à 100 €, 1 à 3 objets). Aucun chronomètre, aucune pénalité.

## Le panier (multiplication et division)

Dans l'espace **Multiplication** et dans l'espace **Division**, une carte « **Le panier** » ouvre un jeu d'objets à manipuler au toucher (pommes, fraises, bonbons, biscuits, étoiles, billes, carottes, bananes, croissants, poires). Chaque carte n'apparaît que si le parent a laissé l'opération proposée à l'enfant (sinon la page renvoie à l'accueil) ; désactiver la multiplication masque les sachets sans toucher au partage, et inversement.

**Sachets (multiplication)** :

1. Pilou dit « Remplis des sachets pareils ! ». L'écran indique combien d'objets mettre dans chaque sachet (par exemple « 4 [pomme] dans chaque sachet »), montre la réserve d'objets et les sachets vides.
2. L'enfant touche des objets de la réserve (ils se soulèvent ; toucher à nouveau un objet le repose), puis touche un **sachet** : les objets pris y tombent. Toucher les objets d'un sachet en reprend un, qui retourne dans la réserve.
3. Il choisit ensuite « **Combien en tout ?** » parmi 3 gros boutons. La réponse est juste si tous les sachets contiennent le nombre demandé (sachets identiques) et si le total choisi est le bon.

**Partage (division)** :

1. Pilou dit « Partage pour que chacun en ait autant ! ». Des objets et 2 à 5 enfants dessinés s'affichent.
2. L'enfant touche des objets puis un **enfant** pour les lui donner ; toucher les objets reçus par un enfant en reprend un.
3. Il choisit « **Chacun reçoit ?** ». La réponse est juste si tout a été donné, chacun en ayant autant, et si le nombre choisi est le bon. Le partage tombe toujours juste (jamais de reste).

**Correction** : si la réponse est à revoir, Pilou encourage et montre les sachets remplis avec l'addition « 4 + 4 + 4 = ? » (sachets), ou le tas d'objets à partager et les enfants « 12 ÷ 3 = ? » (partage), avec un indice. « Réessayer » retrouve les objets là où l'enfant les avait mis ; « Solution » montre les sachets remplis ou chaque enfant avec sa part, et le calcul écrit complet.

Une partie compte 5 situations ; elle compte pour le **niveau** et la ligne **Multiplication** ou **Division** de « Mes progrès » (pas de ligne à part pour le panier) et donne un **autocollant** une fois terminée. Une partie quittée est reprise au même endroit. Au niveau 1 : 2 ou 3 sachets de 1 à 5 objets, 2 ou 3 enfants recevant 1 à 5 objets ; niveau 2 : jusqu'à 4 sachets de 2 à 7 objets, 2 à 4 enfants ; niveau 3 : sachets de 6 à 10 objets, enfants recevant 6 à 10 objets (toute la table), avec 3 à 5 sachets ou enfants, moins quand chacun en reçoit beaucoup, pour ne jamais dépasser 40 objets à déplacer. Aucun chronomètre, aucune pénalité.

## La grenouille (addition et soustraction)

Dans l'espace **Addition** et dans l'espace **Soustraction**, une carte « **La grenouille** » ouvre un jeu sur une ligne de nombres : additionner, c'est avancer ; soustraire, c'est reculer. Chaque carte n'apparaît que si le parent a laissé l'opération proposée à l'enfant (sinon la page renvoie à l'accueil).

1. Pilou dit « Touche le nombre où elle arrive ! ». L'énoncé, court et illustré, dit où est la grenouille et combien de sauts elle fait, par exemple « La grenouille est sur 7. Elle fait 5 sauts en avant. » (en arrière dans l'espace Soustraction).
2. Sous l'énoncé, la **ligne des nombres** : la grenouille est assise sur sa graduation. Sur téléphone, la ligne défile de gauche à droite avec le doigt (au plus 21 graduations, chacune large de 64 pixels).
3. L'enfant **touche la graduation** où il pense qu'elle arrive.
4. **Réponse juste** : Pilou félicite et la grenouille fait chaque saut, l'un après l'autre, vers la droite (addition) ou vers la gauche (soustraction), avec un petit son « boing » et un arc pointillé à chaque saut, jusqu'au bon nombre, coloré en vert. « Revoir » rejoue les sauts.
5. **Réponse à revoir** : Pilou encourage ; la graduation touchée par l'enfant est colorée en violet, et la grenouille fait déjà ses sauts depuis le départ pour l'aider à compter, mais les nombres de la ligne sont effacés sauf le départ et la graduation touchée : celle où elle arrive porte « ? ». Un indice dit quoi faire (« Pars de 7 et fais 5 sauts vers la droite ! »). « Réessayer » revient à la ligne ; « Solution » refait les sauts avec tous les nombres, colore le bon résultat en vert à côté de la graduation touchée et écrit le calcul (« 7 + 5 = 12 »).

Niveaux : au niveau 1, la ligne va de 0 à 10 avec des sauts de 1 (1 à 5 sauts) ; au niveau 2, de 0 à 20 (3 à 10 sauts) ; au niveau 3, la ligne va jusqu'à 100 et la grenouille fait d'abord des **bonds de 10** puis des sauts de 1 (par exemple « Elle fait 1 bond de 10 et 3 sauts en avant. ») ; la partie de ligne affichée (21 graduations) contient toujours le départ et l'arrivée.

Si l'appareil demande de **réduire les animations**, la grenouille ne vole pas d'une graduation à l'autre : l'enfant touche « **Un saut** » pour la faire avancer d'un saut à la fois (pendant l'indice comme avec la solution).

Une partie compte 5 sauts à deviner ; elle compte pour le **niveau** et la ligne **Addition** ou **Soustraction** de « Mes progrès » (pas de ligne à part pour la grenouille) et donne un **autocollant** une fois terminée. Une partie quittée est reprise au même endroit. Aucun chronomètre, aucune limite d'essais, aucun classement.

## La balance (addition et soustraction)

Dans l'espace **Addition** et dans l'espace **Soustraction**, une carte « **La balance** » ouvre un jeu de calcul à trou avec une balance à deux plateaux. Chaque carte n'apparaît que si le parent a laissé l'opération proposée à l'enfant (sinon la page renvoie à l'accueil).

1. Pilou dit « Mets la balance en équilibre ! ». Au-dessus de la balance, le calcul à trou : « 5 + ? = 8 » (addition) ou « 9 − ? = 4 » (soustraction).
2. Le **plateau de gauche** porte un nombre fixe d'objets (8 pommes, ou 4 biscuits). Le **plateau de droite** commence avec 5 pommes (addition : il en manque) ou 9 biscuits (soustraction : il y en a trop).
3. Avec les gros boutons **« + »** et **« − »**, l'enfant ajoute ou retire **un objet à la fois** sur le plateau de droite (le nombre posé est écrit entre les deux boutons ; les pommes ajoutées sont surlignées). La balance **penche du côté le plus lourd** et redevient droite quand les deux plateaux portent autant d'objets.
4. L'enfant touche **« Vérifier »**. Balance en équilibre : Pilou félicite. Sinon, Pilou encourage et donne un indice (« Compte de 5 jusqu'à 8 ! ») avec les objets à compter, sans le résultat ; « Réessayer » retrouve la balance telle qu'il l'avait laissée, « Solution » écrit le calcul complet (« 5 + 3 = 8 »).

Niveaux : au niveau 1, le plateau le plus chargé porte 2 à 10 objets ; au niveau 2, 6 à 15 ; au niveau 3, 11 à 20 (jamais plus de 20 objets sur un plateau).

Si l'appareil demande de **réduire les animations**, la balance change d'inclinaison d'un coup, sans mouvement.

Une partie compte 5 balances ; elle compte pour le **niveau** et la ligne **Addition** ou **Soustraction** de « Mes progrès » (pas de ligne à part pour la balance) et donne un **autocollant** une fois terminée. Une partie quittée est reprise au même endroit, objets posés compris. Aucun chronomètre, aucune limite d'essais, aucun classement.

## Le jeu « Dizaines et unités »

Ce jeu apprend à construire et à lire les nombres de 10 à 99 avec des **barres de dix** (dix petits cubes collés, violettes) et des **cubes** (une unité, jaunes).

1. Sur la page d'accueil, touchez la carte **« 🧱 Dizaines et unités »**. Si le parent a retiré à la fois l'addition et la soustraction, la carte n'apparaît pas.
2. Trois gros boutons choisissent le mode de jeu (le mode choisi est coloré ; au retour, le jeu s'ouvre sur le dernier mode choisi) :
   - **Composer** — Pilou dit « Construis ce nombre ! » : un nombre s'affiche en grand. Touchez « Barre » ou « Cube » dans la réserve pour les poser sur le plateau ; touchez une barre ou un cube posé pour le retirer. Le plateau contient au plus 9 barres et 9 cubes (le bouton de la réserve devient pâle une fois la limite atteinte). Le nombre construit n'est pas affiché : c'est à l'enfant de compter. Touchez **Valider**.
   - **Lire** — Pilou dit « Quel est ce nombre ? » : des barres et des cubes s'affichent ; touchez le bon nombre parmi 3 gros boutons.
   - **Décomposer** — Pilou dit « Combien de dizaines et d'unités ? » : un nombre s'affiche ; avec les boutons **−** et **+**, indiquez le nombre de dizaines puis le nombre d'unités (de 0 à 9), puis touchez **Valider**.
3. Après chaque réponse, Pilou encourage. Si la réponse est juste, le bon assemblage de barres et de cubes s'affiche avec le calcul (« 47 = 4 dizaines + 7 unités »). Sinon, un indice est donné d'abord (par exemple « Une barre vaut 10, un cube vaut 1 : regarde chaque chiffre ! »), avec « Réessayer » ou « Solution » ; la solution montre le bon assemblage.
4. Une série compte 5 nombres. Chaque mode a sa propre série : une série quittée (changement de mode, « Accueil », page fermée) est reprise au même nombre, plateau ou compteurs compris, quand l'enfant revient dans ce mode — directement au retour dans le jeu, puisqu'il s'ouvre sur le dernier mode choisi ; elle compte une fois terminée.

Le jeu a ses propres **niveaux** (3 étoiles) : au niveau 1, les nombres vont de 10 à 50 ; aux niveaux 2 et 3, de 10 à 99. Comme pour les opérations, 4 réussites du premier coup sur 5 débloquent le niveau suivant. Aucun chronomètre, aucune pénalité. Le bouton « Accueil » ramène à la page d'accueil.

## Pilou présente les jeux

La première fois que l'enfant ouvre la **Petite boutique**, **Le marché**, **Rendre la monnaie**, **Le panier** (sachets ou partage), **La grenouille**, **La balance** ou le jeu **Dizaines et unités**, Pilou, l'air curieux, présente le jeu en une phrase en saluant de l'aile (par exemple « Une barre vaut dix cubes : construis et lis les nombres ! »). Le jeu est déjà visible en dessous.

1. Touchez **« C'est parti ! »** pour fermer la présentation.
2. Pour la revoir plus tard, touchez le bouton **« 🦉 Présentation »** en haut du jeu.

## Les niveaux

Chaque opération a **trois niveaux**, affichés sous le titre par **trois étoiles** : les étoiles jaunes montrent le niveau atteint. On commence au niveau 1.

À la fin d'une série, seuls les calculs **réussis du premier coup** comptent (réessayer reste toujours possible, sans pénalité) :

| Calculs réussis du premier coup | Ce que dit Pilou | Bouton | Niveau |
| --- | --- | --- | --- |
| 4 ou 5 sur 5 | « Bravo, nouveau niveau débloqué ! » (avec un trophée 🏆) | « Continuer » | niveau suivant |
| 4 ou 5 sur 5, déjà au niveau 3 | « Champion, tu es tout en haut ! » | « Rejouer » | reste au niveau 3 |
| 3 sur 5 | « Bien joué, encore une série ? » | « Rejouer » | même niveau |
| 2 sur 5 ou moins | « On rejoue ce niveau ensemble ? » | « Rejouer » | même niveau |

Le niveau **ne redescend jamais**. Aucun score n'est affiché à l'enfant.

Le niveau de chaque opération est **retenu automatiquement** pour l'enfant qui joue (son avatar) : en revenant plus tard dans l'application, il retrouve ses étoiles, gardées dans le navigateur et sur le serveur avec le compte parent. Si les données du navigateur sont effacées, elles reviennent du serveur dès que le parent est connecté.

## Les encouragements de Pilou

Pilou, le même hibou dans tous les exercices et tous les jeux, change d'expression selon ce que fait l'enfant :

| Moment | Expression de Pilou | Petite fête |
| --- | --- | --- |
| Un calcul, un jeu ou un monde s'ouvre | **curieux** : tête penchée, regard en l'air, sourcil levé, il salue de l'aile | non |
| Bonne réponse | **content** : yeux rieurs, joues roses, ailes levées, il sautille | oui : une pluie de confettis tombe sur Pilou ; le son joyeux de la réponse finit par des clochettes |
| Réponse à revoir | **encourageant** : grands yeux doux, sourire, aile levée comme un pouce, il hoche la tête | non |
| Autocollant gagné (fin de série) | **content** | oui : confettis, et la fanfare de l'autocollant porte les clochettes |

La fête dure moins de 2 secondes et ne bloque rien : l'enfant peut toucher « Suivant » tout de suite. Pilou n'a jamais l'air triste, fâché ni moqueur ; après une erreur, il accompagne la correction expliquée (indice, « Réessayer », « Solution ») sans la cacher. Le son de la fête suit le bouton son : muet si l'enfant a coupé le son ou si le parent a coupé les sons. (Si l'appareil demande de réduire les animations, Pilou ne bouge pas et aucun confetti ne tombe : seule son expression change.)

- **Bonne réponse** : Pilou félicite l'enfant (« Bravo, c'est juste ! », « Super, bien joué ! »…). Le calcul complet s'affiche (par exemple `3 + 4 = 7`). Touchez **« Suivant »** pour passer au calcul suivant.
- **Réponse à revoir** : Pilou encourage (« Presque ! Regardons ensemble. », « Bien essayé ! Voici l'astuce. »…) et montre un **indice** avec des objets à compter. La bonne réponse n'est **pas** encore affichée (le calcul reste sous la forme `3 + 4 = ?`) : l'enfant peut compter lui-même et réessayer pour de vrai.

| Opération | Ce que montre l'image |
| --- | --- |
| Addition | deux boîtes de pommes réunies par « + » : on compte tout |
| Soustraction | une boîte de biscuits dont ceux qu'on enlève sont estompés : on compte ceux qui restent |
| Multiplication | plusieurs boîtes contenant le même nombre d'étoiles |
| Division | indice : tous les bonbons en un seul tas (« Partage 12 en 3 groupes pareils ! ») — l'enfant fait les groupes lui-même ; solution : les bonbons partagés en boîtes égales |

Pour les grands nombres, l'image reste lisible sur téléphone : chaque **dizaine** est dessinée comme un seul paquet (l'objet suivi de « 10 ») au lieu de dix objets. En multiplication et en division, au-delà de 20 objets, chaque boîte de la solution devient un seul paquet portant son nombre (par exemple 5 paquets « bonbon 10 » pour 50 ÷ 5). En division (exercices et petite boutique), l'indice ne montre jamais les boîtes déjà faites : il suffirait de compter une boîte pour lire la réponse.

**Calculs avec retenue** (addition dont les unités dépassent 9, comme 38 + 25 ; soustraction où il y a moins d'unités en haut qu'en bas, comme 52 − 17) : à la place des objets, Pilou montre des **barres de dix et des cubes**, les mêmes que dans le jeu « Dizaines et unités ». La scène s'anime en moins de 5 secondes :

- **Addition** : les deux nombres en barres et cubes, puis **10 cubes se regroupent en une barre** (« Dix cubes font une barre de dix : regroupe-les ! ») ;
- **Soustraction** : une **barre se transforme en 10 cubes**, puis les barres et cubes enlevés pâlissent (« Échange une barre contre dix cubes, puis enlève ! »).

Le bouton **« Revoir »** rejoue l'animation autant de fois que souhaité ; en touchant **« Solution »**, l'animation repart aussi d'elle-même depuis le début. Cela vaut aussi pour la Petite boutique (addition et soustraction). Les calculs sans retenue gardent les objets à compter. Si l'appareil demande de réduire les animations, la scène s'affiche directement dans son état final.

Ensuite, l'enfant choisit :

1. **« Réessayer »** : il refait le même calcul, sans avoir vu la réponse ; ce qu'il avait construit (argent posé, partage, barres et cubes du jeu des dizaines) est retrouvé pour être corrigé ;
2. **« Solution »** : le calcul complet s'affiche (`3 + 4 = 7`) avec la phrase d'explication, puis **« Suivant »** passe au calcul suivant.

Seul le premier essai compte pour le bilan de la série : réessayer ou regarder la solution ne pénalise jamais l'enfant.

Les messages ne contiennent jamais de mot négatif, et aucun nombre d'erreurs n'est affiché.

Il n'y a ni chronomètre ni compte à rebours : l'enfant prend tout le temps qu'il veut.

Les calculs proposés selon le niveau :

| Opération | Niveau 1 | Niveau 2 | Niveau 3 |
| --- | --- | --- | --- |
| Addition | résultat de 0 à 20 | résultat de 10 à 30 | résultat de 20 à 50 |
| Soustraction | nombres jusqu'à 20 | premier nombre de 10 à 30 | premier nombre de 20 à 50 |
| Multiplication | tables de 1 à 5 | tables de 2 à 7 | tables de 6 à 10 |
| Division | exacte, par 1 à 5 | exacte, par 2 à 7 | exacte, par 6 à 10 |

Le résultat d'une soustraction n'est jamais négatif ; les multiplications vont de × 1 à × 10 ; les divisions tombent toujours juste (sans reste), avec un résultat de 1 à 10.

## Gagner des autocollants

1. Jouez une série jusqu'au bout : les 5 calculs ont reçu une réponse (même si certaines sont à revoir).
2. L'écran de fin de série affiche **« Tu as gagné un autocollant ! »** avec le grand autocollant gagné, et Pilou saute de joie sous une pluie de confettis.
3. Chaque série terminée donne **un** autocollant, que la série soit réussie ou non : aucun autocollant n'est réservé aux bonnes réponses.
4. Les autocollants pas encore obtenus sortent en priorité. Quand les 24 sont dans l'album, des autocollants déjà obtenus peuvent ressortir.

Une série quittée avant la fin (bouton « Accueil », retour…) ne donne pas d'autocollant, et rien n'est affiché pour le signaler.

## Mon album

1. Sur la page d'accueil, touchez **« 📒 Mon album »**.
2. L'album montre les 24 emplacements : les autocollants obtenus en couleur, les autres en silhouette grise à trouver.
3. Aucun chiffre n'est affiché (ni total, ni nombre d'exemplaires), et l'album n'est montré nulle part ailleurs : ni dans l'espace parent, ni en partage, ni en classement.
4. Touchez **« Accueil »** pour revenir.

Les autocollants sont gardés dans le navigateur (ils restent après un rechargement de la page) et sauvegardés sur le serveur avec le profil de l'enfant (son avatar), comme la progression ; aucune information personnelle n'est demandée.

## Voir mes progrès

1. Sur la page d'accueil, touchez le bouton **« ⭐ Mes progrès »**.
2. Pilou dit : « Regarde tous tes progrès ! ». En dessous, une carte par opération, plus une carte **« Dizaines et unités »** pour le jeu des dizaines, montre :
   - le **niveau atteint** avec trois étoiles (les étoiles jaunes = niveau atteint) ;
   - l'**état de la notion**, d'après la **dernière série** jouée dans cette opération :

| Étiquette | Signification |
| --- | --- |
| ✅ Acquis | la dernière série a été réussie à 4 sur 5 ou plus (calculs réussis du premier coup) |
| 🔁 À revoir | la dernière série a été réussie à moins de 4 sur 5 : c'est l'opération à travailler |
| 🌱 À découvrir | aucune série n'a encore été jouée dans cette opération |

3. Touchez **« Accueil »** pour revenir à la page d'accueil et choisir une opération.

Sans connexion, Pilou dit « Pas de connexion pour l'instant, tes jeux sont toujours là ! » et le tableau montre les progrès gardés sur l'appareil.

Le tableau ne montre que les progrès de l'enfant : aucun score, aucun classement, aucune comparaison avec d'autres enfants. Il est retenu de la même façon que les niveaux (dans le navigateur et sur le serveur).

## L'espace parent

L'espace parent permet de suivre les progrès de l'enfant et de choisir les opérations qu'il travaille.

### Entrer dans l'espace parent

1. Sur la page d'accueil, touchez le petit bouton **« 🔒 Parents »**, sous « Mes progrès ».
2. Une question de contrôle s'affiche, écrite en toutes lettres, par exemple : « Combien font trente-sept plus vingt-huit ? ».
3. Écrivez le résultat **en chiffres** dans la case « Réponse » (ici `65`), puis touchez **« Valider »**.
4. Si le résultat n'est pas le bon, une autre question est proposée : recommencez, sans limite de temps ni d'essais.

Cette question (lire des nombres écrits en lettres et additionner deux nombres à deux chiffres) est hors de portée d'un jeune enfant. Elle est reposée à chaque fois que l'on revient dans l'espace parent.

### Créer son compte parent et se connecter

Après la question de contrôle, l'espace parent demande le **compte parent** (e-mail et mot de passe), qui protège les données de l'enfant sur le serveur.

**Créer le compte (une seule fois)** :

1. Touchez **« Créer un compte »**.
2. Écrivez votre adresse e-mail et choisissez un mot de passe d'**au moins 8 caractères**, puis touchez **« Créer le compte »**.
3. Le message « Si cette adresse n’avait pas encore de compte, il vient d’être créé… » s'affiche (il est le même si l'adresse avait déjà un compte : il ne dit jamais si une adresse est inscrite). Le formulaire de connexion est déjà rempli : touchez **« Se connecter »**.

**Se connecter** (sur chaque appareil) : écrivez l'e-mail et le mot de passe, puis touchez **« Se connecter »**. La connexion reste ouverte **30 jours** sur cet appareil. En cas d'erreur, le message est toujours « E-mail ou mot de passe incorrect » (il ne précise pas lequel des deux) ; après **5 essais manqués en 15 minutes**, la connexion est refusée un moment (« Trop de tentatives ») : patientez un quart d'heure.

**Se déconnecter** : en haut de l'espace parent, sous votre adresse, touchez **« Se déconnecter »**. La connexion est fermée sur le serveur ; il faudra se reconnecter pour revenir. Le message « Vous êtes déconnecté… » rappelle ce qui se passe ensuite sur cet appareil :

- les jeux restent ouverts, **sans profil d'enfant** et sans écran des avatars : l'enfant n'est pas renvoyé vers l'espace parent ;
- ce qu'il joue alors reste sur l'appareil et n'est **jamais envoyé** au serveur (ni à votre compte, ni à un autre), tant que vous ne l'avez pas ajouté aux progrès d'un enfant (voir « Jeux faits sans profil sur cet appareil » ci-dessous) ;
- les jeux déjà faits par vos enfants avec leur profil et pas encore envoyés restent sur l'appareil et partent à votre prochaine connexion (jamais sous le compte d'un autre parent).

Pour que vos enfants retrouvent leurs avatars, reconnectez-vous dans l'espace parent. À distinguer de la **connexion expirée** (après 30 jours sans déconnexion) : là, l'espace enfant renvoie à l'espace parent avec « Reconnexion nécessaire ».

Bon à savoir :

- Sur un appareil qui n'a encore jamais été connecté à un compte, l'enfant joue normalement : ses progrès et autocollants sont gardés sur l'appareil et ajoutés au premier enfant de votre compte dès que vous vous connectez. Après une déconnexion volontaire, ce qui est joué sans profil reste sur l'appareil jusqu'à ce que vous l'ajoutiez aux progrès d'un enfant (voir « Jeux faits sans profil sur cet appareil »).
- Si le serveur est injoignable (pas de réseau), l'espace parent affiche les progrès enregistrés sur cet appareil, avec la mention « Serveur injoignable : compte non vérifié ».
- Un appareil prêté qui ne revoit plus un compte pendant **90 jours** (ni connexion de ce parent, ni partie d'un de ses enfants) oublie les jeux de ce compte encore en attente d'envoi, ainsi que les progrès et parties gardés pour ses enfants sur cet appareil. Ce que le serveur a déjà reçu reste dans le compte.

**Mot de passe oublié** :

1. Dans l'écran du compte, touchez **« Mot de passe oublié »**, écrivez votre adresse e-mail puis touchez **« Recevoir un lien »**.
2. Le message « Si un compte existe pour cette adresse, un e-mail vient de lui être envoyé… » s'affiche (le même si l'adresse n'a pas de compte). Un seul e-mail par minute au plus ; une nouvelle demande remplace le lien précédent.
3. Ouvrez le lien reçu (valable **30 minutes**, une seule fois) : l'espace parent s'ouvre ; répondez à la question de contrôle.
4. Écrivez le **nouveau mot de passe** (au moins 8 caractères) puis touchez **« Changer le mot de passe »**. « Mot de passe changé » s'affiche : connectez-vous avec le nouveau mot de passe. Tous les appareils déjà connectés devront se reconnecter.
5. Lien expiré ou déjà utilisé : « Lien invalide ou expiré » ; touchez **« Annuler »** puis redemandez un lien.
- Aucun service extérieur n'est utilisé et l'écran de connexion ne contient aucun lien.

### Gérer les profils de vos enfants (« Mes enfants »)

Une fois le compte connecté, la partie **« Mes enfants »** apparaît sous votre adresse. Chaque enfant peut avoir son profil : un **surnom** et un **avatar** (un animal dessiné). Rien d'autre n'est demandé : ni nom réel, ni âge, ni photo.

**Ajouter un enfant** :

1. Touchez **« Ajouter un enfant »**.
2. Écrivez un surnom de **1 à 20 caractères** dans la case « Surnom » (les espaces au début et à la fin sont retirés).
3. Touchez l'animal de votre choix (chat, chien, lapin, panda, renard, tortue, dauphin, licorne) : il s'entoure d'un cadre.
4. Touchez **« Enregistrer »**. Le profil apparaît aussitôt dans la liste. « Annuler » referme le formulaire sans rien créer.

Un surnom vide ou trop long est refusé avec le message « Le surnom doit compter de 1 à 20 caractères. ». Vous pouvez créer **6 profils au plus** : au 6e, le bouton « Ajouter un enfant » devient gris et un message l'explique ; supprimez un profil pour libérer une place. Si un profil a été ajouté entre-temps depuis un autre appareil, l'enregistrement d'un 7e profil affiche aussitôt la liste à jour et ce même message de limite.

**Renommer un profil ou changer son avatar** : touchez **« Modifier »** à côté du surnom, changez le surnom ou l'animal, puis touchez **« Enregistrer »** : la liste se met à jour aussitôt.

**Supprimer un profil** : touchez **« Supprimer »** à côté du surnom. La question « Supprimer [surnom] et toute sa progression ? » s'affiche. Touchez **« Oui, supprimer »** pour confirmer, ou « Annuler ». La suppression est **définitive** : le profil et toutes ses données (niveaux, séries, notions, album, opérations choisies, réglage du son) sont effacés du serveur.

Bon à savoir : les profils et leurs données sont gardés sur le serveur avec votre compte (ils nécessitent une connexion) ; ils ne sont visibles que par votre compte.

**Progrès d'avant les profils** : la première fois que vous voyez « Mes enfants » sur un appareil où un enfant jouait déjà, ses progrès, son album et ses réglages sont rangés automatiquement dans le **premier profil** de la liste (une seule fois, rien n'est effacé). De même, sur le serveur, les données enregistrées avant les comptes sont rangées dans le premier profil créé par le premier compte de l'installation.

**Anciens progrès de cet appareil** : si plusieurs appareils avaient joué avant les comptes, seuls les progrès du plus récent sont rangés automatiquement. Ouvrez alors l'espace parent **sur l'ancien appareil** et connectez-vous : sous « Mes enfants », le bloc « Anciens progrès de cet appareil » apparaît.

1. Touchez l'avatar de l'enfant à qui ajouter ces progrès (« Ajouter à [surnom] »).
2. La question « Ajouter ces anciens progrès à ceux de [surnom] ? » s'affiche : touchez **« Oui, ajouter »** (ou « Annuler »).
3. Le message « Anciens progrès ajoutés à ceux de [surnom]. » confirme ; les progrès affichés plus bas sont relus.

Rien n'est écrasé : le niveau le plus haut est gardé, les calculs joués et les autocollants s'additionnent, les opérations choisies de l'enfant ne changent pas. Le bloc ne réapparaît plus ensuite. « Rien à ajouter » signifie que ces progrès sont déjà dans un profil. Serveur injoignable : réessayez plus tard.

**Ancien appareil sans clé** : sur un appareil d'une très ancienne version, le bloc « Anciens progrès de cet appareil » affiche à la place un **code** (une suite de lettres et de chiffres). Ces progrès ne peuvent pas être ajoutés depuis l'appareil : transmettez ce code à la personne qui gère l'application, avec le surnom de l'enfant ; elle les ajoutera à son profil (même règle : rien n'est écrasé). Touchez ensuite **« Code transmis »** pour retirer le code de l'appareil. Si le stockage du navigateur a été vidé, aucun code n'apparaît : indiquez alors à la personne qui gère l'application à peu près quand et à quels niveaux l'enfant jouait, elle peut retrouver ces progrès sur le serveur.

**Jeux faits sans profil sur cet appareil** : après une déconnexion, les jeux s'ouvrent sans profil et ce qui y est joué reste sur l'appareil. À votre prochaine connexion sur cet appareil, sous « Mes enfants », le bloc « Jeux faits sans profil sur cet appareil » indique combien de calculs et d'autocollants attendent (par exemple « 10 calculs, 1 autocollant. »).

1. Touchez l'avatar de l'enfant qui a joué (« Ajouter les jeux à [surnom] »).
2. La question « Ajouter ces jeux aux progrès de [surnom] ? » s'affiche : touchez **« Oui, ajouter »** (ou « Annuler »).
3. Le message « Jeux de cet appareil ajoutés aux progrès de [surnom]. » confirme ; les progrès affichés plus bas sont relus.

Rien n'est écrasé : le niveau le plus haut est gardé, les calculs et les autocollants s'additionnent ; ces jeux partent ensuite vers le serveur avec ceux de l'enfant (tout de suite, ou au retour du réseau). Les opérations choisies et le réglage du son des jeux sans profil restent ceux de l'appareil. Le bloc disparaît ensuite, jusqu'aux prochains jeux faits sans profil. Si vous ne faites rien, ces jeux restent simplement sur l'appareil.

### Consulter les progrès

Une fois la question résolue et le compte connecté, la rangée **« Enfant suivi »** montre l'avatar de chacun de vos enfants : touchez un avatar pour voir **ses** progrès et régler **ses** jeux (l'avatar choisi s'entoure d'un cadre ; au départ, c'est l'enfant qui joue sur cet appareil). Sans aucun profil, le tableau montre les données de l'appareil. En dessous, une carte par opération, puis une carte « Dizaines et unités », indiquent :

- le **niveau atteint** : « Niveau 2 sur 3 » ;
- le **taux de bonnes réponses** : la part des calculs réussis du premier coup, sur toutes les séries jouées dans cette opération, par exemple « Bonnes réponses : 72 % (18 sur 25) ». Une opération jamais jouée indique « Pas encore pratiquée ».

La carte « Dizaines et unités » se consulte seulement (niveau et taux de bonnes réponses) : elle n'a pas de case à cocher, car ce jeu est proposé automatiquement dès que l'addition ou la soustraction l'est (rappel affiché sur la carte).

### Choisir les opérations à travailler

1. Sur chaque carte d'opération, la case **« Proposée à l'enfant »** est cochée quand l'opération apparaît sur la page d'accueil de l'enfant.
2. Décochez la case pour retirer l'opération : elle disparaît aussitôt de la page d'accueil (et son adresse renvoie à l'accueil). Cochez-la de nouveau pour la remettre.
3. Il reste toujours au moins une opération : la case de la dernière opération proposée ne peut pas être décochée.

Le choix est enregistré automatiquement, dans le navigateur et sur le serveur, **pour l'enfant suivi seulement** : chaque enfant a ses propres opérations. Les progrès de l'opération retirée sont conservés.

### Couper les sons

1. Sous le tableau, la case **« Sons »** est cochée par défaut : les sons sont autorisés.
2. Décochez-la pour couper tous les sons de l'espace enfant (pour l'enfant suivi seulement). Le bouton son de l'enfant reste visible, mais bloqué sur « son coupé », avec un petit cadenas : l'enfant ne peut pas remettre le son.
3. Recochez-la pour autoriser de nouveau les sons : le dernier choix de l'enfant (son actif ou coupé) s'applique aussitôt.

Ce réglage est enregistré automatiquement avec les autres réglages, dans le navigateur et sur le serveur.

### Mettre à jour l'application

Quand une nouvelle version a été téléchargée, l'espace parent affiche « Une nouvelle version de l'application est prête. » et un bouton **« Mettre à jour »** (rien n'apparaît sinon, et jamais dans l'espace enfant).

1. Touchez **« Mettre à jour »** : la page se recharge avec la nouvelle version.
2. La question de contrôle est reposée ; la partie en cours de l'enfant est gardée et reprend au même calcul.

Les autres fenêtres de l'application déjà ouvertes ne sont pas rechargées : elles prennent la nouvelle version à leur prochaine ouverture.

### Installer l'application

Tout en bas de l'espace parent : bouton « Installer l'application », mode d'emploi iPhone/iPad ou phrase pour les autres navigateurs (voir « Installer l'application sur l'écran d'accueil (parent) »).

Touchez **« Accueil »** pour quitter l'espace parent.

## Revenir à l'accueil

1. Dans l'espace d'une opération, touchez le bouton blanc **« Accueil »** (avec une petite maison), en haut à gauche.
2. La carte d'aventure réapparaît avec les mondes proposés.

Si une adresse inconnue est saisie dans le navigateur, l'application revient automatiquement à la page d'accueil.

## Les sons

L'application fait entendre de petits sons joyeux pendant le jeu, jamais de musique de fond :

| Moment | Son | Ce que l'on voit en même temps |
| --- | --- | --- |
| Bonne réponse | petit air joyeux qui monte, puis des clochettes (un seul son : jamais deux à la fois) | Pilou, content, saute de joie sous les confettis et félicite l'enfant |
| Réponse à revoir | deux petites notes douces (jamais un buzzer) | Pilou encourage et montre un indice |
| Toucher un bouton | petit « toc » | le bouton s'enfonce |
| Poser une pièce ou un billet | tintement de pièce | l'argent tombe sur le plateau |
| Payer juste ou rendre la bonne monnaie (boutique, marché) | tiroir-caisse, puis des clochettes (un seul son) | « Payé ! » ou « Monnaie rendue ! » avec une caisse dessinée |
| Autocollant gagné | petite fanfare qui finit par des clochettes (un seul son) | l'autocollant apparaît en grand, des confettis tombent sur Pilou |
| Toucher Pilou | « hou-hou » du hibou | Pilou salue de l'aile et saute |

1. Les sons commencent seulement après le premier toucher de l'enfant sur l'écran : rien ne sonne à l'ouverture de l'application.
2. **Bouton son** : sur chaque écran de l'enfant, un gros bouton rond en haut à droite de l'écran montre un haut-parleur (il reste toujours à sa place, dans une bande en haut de l'écran : quand l'enfant fait défiler un jeu long, seul le jeu défile en dessous ; le bouton reste à portée du doigt et ne cache jamais un autre bouton). Le toucher coupe le son (haut-parleur barré) ; le toucher de nouveau le remet. Les sons sont actifs au premier lancement. Ce choix est gardé sur l'appareil (rien d'autre n'est enregistré, aucune information personnelle) et retrouvé à la prochaine ouverture.
3. Si le parent a coupé les sons (espace parent, case « Sons »), le bouton reste sur « son coupé » avec un cadenas et ne réagit pas : aucun son n'est joué.
4. On peut aussi baisser le volume de l'appareil ; sur iPhone et iPad, le mode silencieux coupe aussi les sons de l'application.
5. Toutes les informations restent visibles à l'écran : un enfant qui joue sans le son ne manque rien.
6. L'espace parent ne fait aucun son.

## Lisibilité et confort

Tous les écrans de l'enfant suivent la même présentation, pour qu'il s'y retrouve facilement :

1. **Les mêmes couleurs partout** : chaque opération garde sa couleur (sur l'accueil, dans son espace, dans ses jeux et dans « Mes progrès ») ; le fond crème et rose reste le même d'un écran à l'autre.
2. **Une écriture très lisible** : la police Andika, dessinée pour les enfants qui apprennent à lire (le « a » et le « g » s'écrivent comme à l'école, le « I » majuscule, le « l » et le « 1 » ne se confondent pas). Elle est rangée dans l'application : rien n'est chargé depuis un autre site.
3. **Des textes bien contrastés** : chaque texte se détache nettement de son fond, même au soleil sur un téléphone.
4. **De gros boutons** : chaque bouton ou zone à toucher mesure au moins 56 × 56 pixels (la plupart 64), sur téléphone comme sur tablette, et rien ne dépasse sur le côté de l'écran.
5. **Moins de mouvement sur demande** : si l'appareil est réglé pour réduire les animations (réglage d'accessibilité « Réduire les animations » sur iPhone et iPad, « Supprimer les animations » sur Android), Pilou, les pièces, les autocollants et les corrections animées ne bougent plus et aucun confetti ne tombe : l'image finale s'affiche directement (Pilou change seulement d'expression).

## Sécurité pour l'enfant

- Aucune publicité, aucun achat, aucun lien vers un autre site (la petite boutique utilise de l'argent pour jouer, signalé par un bandeau).
- Aucun champ où l'enfant pourrait écrire son nom, son adresse ou d'autres informations (la seule case à remplir, dans l'espace parent, attend un nombre).
- Les réglages sont protégés par la question de contrôle de l'espace parent, et le serveur n'accepte leurs modifications que depuis le navigateur qui les a enregistrés la première fois.
- Si l'appareil est hors ligne (ou le serveur momentanément indisponible), les séries jouées et les réglages modifiés sont gardés et renvoyés automatiquement : dès le retour du réseau, quand l'application est rouverte ou revient au premier plan, et à chaque changement d'écran — sans attendre la série suivante et sans être comptés deux fois. Si le serveur reste en panne alors que le réseau est là, l'application réessaie aussi d'elle-même, de plus en plus espacé (15 s, 30 s, 1 min, 2 min, puis toutes les 5 min), sans rien afficher à l'enfant.
- Aucun chronomètre ni classement ; les autocollants ne sont ni comptés ni partagés.
- Les sons sont rangés dans l'application elle-même : aucun son n'est chargé depuis un autre site.
- La progression, l'album et les réglages sont rattachés au profil de l'enfant (surnom et avatar, sans aucune information personnelle) dans le compte parent : seul ce compte peut les lire ou les modifier ; un autre compte est refusé.
- Une série jouée hors ligne garde la date où elle a été jouée, même si elle est envoyée plus tard ; même après de très nombreuses séries hors ligne, aucun calcul n'est perdu dans les totaux de l'espace parent.
