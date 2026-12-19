# Recette des sons sur téléphone et tablette

Statut : EN ATTENTE

Vérification manuelle des stories #231 (effets sonores de l'espace enfant), #232 (bouton son de l'enfant, réglage « Sons » du parent), #238 (expressions de Pilou, confettis) et #239 (son `saut` de la grenouille). Chaque son de l'application (`SONS` de `client/src/logique/sons.js`) est cité par son nom dans au moins un contrôle (vérifié par `server/test/recettes.test.js`). Aucun résultat n'est inscrit tant que la recette n'a pas été faite sur de vrais appareils : ce document ne contient aucune observation inventée.

## Contrôles automatiques (ne remplacent pas cette recette)

Les tests Playwright `client/e2e/appareils.e2e.js` rejouent les contrôles visuels de cette fiche aux gabarits d'un iPhone 13, d'un iPad, d'un Pixel 7 et d'une Galaxy Tab S4 (taille d'écran, densité de pixels, écran tactile), dans les moteurs Chromium, Firefox et WebKit : expressions de Pilou, confettis tenus dans la scène de Pilou et finis en moins de 2 s, « Suivant » touché aussitôt à travers eux, aucun confetti ni animation avec « Réduire les animations ». `client/test/sons.test.jsx` et `client/e2e/sons.e2e.js` vérifient qu'un événement fêté ne joue qu'un seul son. Ce sont des émulations : seul un vrai appareil dit si le son est agréable et si l'animation est fluide. Aucune case ci-dessous n'est remplie par ces tests.

## Préparation

1. Démarrer l'application (`./demarrer-app.sh`) et l'ouvrir depuis l'appareil sur le réseau local, ou utiliser l'environnement de test sous `/test/les-maths-en-jouant/`.
2. Effacer les données du site sur l'appareil (pour revoir le premier toucher).
3. Volume à mi-hauteur, mode silencieux désactivé.

## Appareils utilisés

Remplis par la personne qui fait la recette (modèle exact, version du système et du navigateur, date de l'essai, prénom ou initiales).

| Information | iPhone (Safari) | iPad (Safari) | Téléphone Android (Chrome) | Tablette Android (Chrome) |
| --- | --- | --- | --- | --- |
| Modèle | EN ATTENTE | EN ATTENTE | EN ATTENTE | EN ATTENTE |
| Système | EN ATTENTE | EN ATTENTE | EN ATTENTE | EN ATTENTE |
| Navigateur | EN ATTENTE | EN ATTENTE | EN ATTENTE | EN ATTENTE |
| Date | EN ATTENTE | EN ATTENTE | EN ATTENTE | EN ATTENTE |
| Testeur | EN ATTENTE | EN ATTENTE | EN ATTENTE | EN ATTENTE |

## Contrôles

Pour chaque appareil, noter OK ou le problème observé.

| Contrôle | iPhone (Safari) | iPad (Safari) | Téléphone Android (Chrome) | Tablette Android (Chrome) |
| --- | --- | --- | --- | --- |
| Aucun son à l'ouverture, avant le premier toucher | EN ATTENTE | EN ATTENTE | EN ATTENTE | EN ATTENTE |
| Premier toucher : sons ensuite audibles, aucune erreur dans la console (inspecteur distant) | EN ATTENTE | EN ATTENTE | EN ATTENTE | EN ATTENTE |
| Bonne réponse (son `bravo`) : un seul son joyeux qui finit par des clochettes (jamais deux sons à la fois) + Pilou content sous les confettis (< 2 s, « Suivant » touchable tout de suite) | EN ATTENTE | EN ATTENTE | EN ATTENTE | EN ATTENTE |
| Réponse à revoir (son `encourage`) : son doux + encouragement | EN ATTENTE | EN ATTENTE | EN ATTENTE | EN ATTENTE |
| Toucher d'un bouton (son `clic`) : petit « toc » | EN ATTENTE | EN ATTENTE | EN ATTENTE | EN ATTENTE |
| Boutique : pièce posée (son `piece` : tintement + pièce qui tombe) | EN ATTENTE | EN ATTENTE | EN ATTENTE | EN ATTENTE |
| Boutique ou marché : paiement juste (son `caisse`, un seul son : tiroir-caisse puis clochettes + « Payé ! ») | EN ATTENTE | EN ATTENTE | EN ATTENTE | EN ATTENTE |
| Fin de série (son `fanfare`) : un seul son (fanfare qui finit par des clochettes) + autocollant + confettis | EN ATTENTE | EN ATTENTE | EN ATTENTE | EN ATTENTE |
| Pilou : expression curieuse au début d'un calcul, encourageante après une réponse à revoir, contente après une bonne réponse ; jamais triste | EN ATTENTE | EN ATTENTE | EN ATTENTE | EN ATTENTE |
| Confettis tenus sur Pilou, fluides, finis en moins de 2 s, sans cacher ni bloquer aucun bouton | EN ATTENTE | EN ATTENTE | EN ATTENTE | EN ATTENTE |
| Réduire les animations activé : Pilou change d'expression sans bouger, aucun confetti | EN ATTENTE | EN ATTENTE | EN ATTENTE | EN ATTENTE |
| Grenouille (son `saut`) : un « boing » à chaque saut (pendant l'indice comme avec la solution), jamais deux à la fois pour un même saut | EN ATTENTE | EN ATTENTE | EN ATTENTE | EN ATTENTE |
| Grenouille avec « Réduire les animations » (son `saut`) : un « boing » à chaque toucher de « Un saut », la grenouille posée sans bouger | EN ATTENTE | EN ATTENTE | EN ATTENTE | EN ATTENTE |
| Toucher Pilou (son `mascotte`) : « hou-hou » + salut | EN ATTENTE | EN ATTENTE | EN ATTENTE | EN ATTENTE |
| Aucune musique de fond | EN ATTENTE | EN ATTENTE | EN ATTENTE | EN ATTENTE |
| Mode silencieux (iOS) / volume coupé (Android) : aucun son, jeu inchangé | EN ATTENTE | EN ATTENTE | EN ATTENTE | EN ATTENTE |

## Contrôles du bouton son

Bouton rond en haut à droite de chaque écran de l'enfant (haut-parleur ; haut-parleur barré quand le son est coupé), dans une bande qui ne défile jamais : seul le contenu de l'écran défile en dessous.

| Contrôle | iPhone (Safari) | iPad (Safari) | Téléphone Android (Chrome) | Tablette Android (Chrome) |
| --- | --- | --- | --- | --- |
| Bouton visible sur chaque écran de l'enfant, facile à toucher du doigt | EN ATTENTE | EN ATTENTE | EN ATTENTE | EN ATTENTE |
| Toucher le bouton : haut-parleur barré, plus aucun son (toucher, bonne réponse, pièce) | EN ATTENTE | EN ATTENTE | EN ATTENTE | EN ATTENTE |
| Toucher de nouveau : sons revenus dès le geste suivant | EN ATTENTE | EN ATTENTE | EN ATTENTE | EN ATTENTE |
| Choix gardé après fermeture et réouverture de l'onglet | EN ATTENTE | EN ATTENTE | EN ATTENTE | EN ATTENTE |
| Page défilée (album, panier niveau 3) : le bouton reste en haut à droite, à portée du doigt, et ne cache aucun bouton | EN ATTENTE | EN ATTENTE | EN ATTENTE | EN ATTENTE |
| Jeu long défilé jusqu'en bas : le son se coupe sans remonter en haut de l'écran | EN ATTENTE | EN ATTENTE | EN ATTENTE | EN ATTENTE |
| Défilement du contenu au doigt fluide (élan), sans tirer toute la page ni la barre d'adresse | EN ATTENTE | EN ATTENTE | EN ATTENTE | EN ATTENTE |
| Appareil tourné (portrait / paysage) : bouton toujours en haut à droite, rien de caché | EN ATTENTE | EN ATTENTE | EN ATTENTE | EN ATTENTE |
| Case « Sons » décochée par le parent : bouton bloqué avec cadenas, aucun son ; recochée : choix de l'enfant réappliqué | EN ATTENTE | EN ATTENTE | EN ATTENTE | EN ATTENTE |
| Page « Parents » : aucun bouton son | EN ATTENTE | EN ATTENTE | EN ATTENTE | EN ATTENTE |

## Écoute du son « à revoir » par l'équipe

Fichier `client/src/assets/sons/encourage.wav` (deux petites notes douces qui montent). Validation attendue : il ne ressemble ni à un buzzer ni à un son punitif.

- Décision de l'équipe : EN ATTENTE
- Date et participants : EN ATTENTE

## Consigner la recette

Les résultats ne s'écrivent pas à la main dans les tableaux : `scripts/consigner-recette.mjs` les recopie et déduit le statut, sans rien observer lui-même.

1. `node scripts/consigner-recette.mjs modele docs/preuves/sons-recette.md saisie.json` : saisie à remplir pendant la recette, reprise des valeurs déjà consignées.
   Un testeur qui n'a qu'un appareil : `node scripts/consigner-recette.mjs modele docs/preuves/sons-recette.md saisie.json --colonne "iPhone (Safari)"` (nom exact de la colonne) ; sa saisie ne contient que cet appareil, et `consigner` garde les autres colonnes et la décision telles quelles.
2. Pour chaque appareil, noter Modèle, Système, Navigateur, Date, Testeur ; pour chaque contrôle, `OK` ou `PROBLÈME : ` suivi du problème observé ; la décision de l'équipe vaut `VALIDÉE` ou `REFUSÉE : ` suivi de la raison.
3. `node scripts/consigner-recette.mjs consigner docs/preuves/sons-recette.md saisie.json` : fiche mise à jour. Statut : EN COURS tant qu'une case reste EN ATTENTE, NON CONFORME dès un problème ou un refus, CONFORME quand toutes les cases sont OK, chaque appareil décrit et la décision VALIDÉE.
4. `node scripts/consigner-recette.mjs verifier docs/preuves/sons-recette.md` : contrôle de cohérence (aussi rejoué par les tests).
5. `node scripts/consigner-recette.mjs bilan` : statut de toutes les fiches et cases restantes par appareil (ce qu'il reste à faire).
6. Un appareil essayé pour les trois recettes d'un coup : `node scripts/consigner-recette.mjs campagne "iPhone (Safari)" campagne.json` (appareil décrit une seule fois, puis les contrôles de chaque fiche), puis `node scripts/consigner-recette.mjs consigner-campagne campagne.json` : les trois fiches sont mises à jour, ou aucune si une case est illisible.
7. Les quatre appareils préparés d'un coup : `node scripts/consigner-recette.mjs campagnes recette/` écrit `campagne-iphone-safari.json`, `campagne-ipad-safari.json`, `campagne-telephone-android-chrome.json` et `campagne-tablette-android-chrome.json` ; chaque testeur remplit le sien pendant l'essai, puis `node scripts/consigner-recette.mjs consigner-campagne recette/<fichier>` le consigne.
7. `node scripts/consigner-recette.mjs dettes` : dettes du registre (`docs/05-dette-technique.md`) résorbées par les cases consignées ; une dette se ferme au registre seulement quand ses contrôles sont tous OK (code 1 si le registre ne suit pas les fiches).

## Conclusion

Passer le statut à CONFORME seulement quand toutes les cases des deux tableaux sont OK et l'écoute validée ; sinon NON CONFORME avec le problème observé. Un son refusé se corrige dans `scripts/generer-sons.mjs` (puis `node scripts/generer-sons.mjs`).
