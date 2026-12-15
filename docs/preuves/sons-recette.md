# Recette des sons sur téléphone et tablette

Statut : EN ATTENTE

Vérification manuelle des stories #231 (effets sonores de l'espace enfant) et #232 (bouton son de l'enfant, réglage « Sons » du parent). Aucun résultat n'est inscrit tant que la recette n'a pas été faite sur de vrais appareils : ce document ne contient aucune observation inventée.

## Préparation

1. Démarrer l'application (`./demarrer-app.sh`) et l'ouvrir depuis l'appareil sur le réseau local, ou utiliser l'environnement de test sous `/test/les-maths-en-jouant/`.
2. Effacer les données du site sur l'appareil (pour revoir le premier toucher).
3. Volume à mi-hauteur, mode silencieux désactivé.

## Contrôles

Pour chaque appareil, noter OK ou le problème observé.

| Contrôle | iPhone (Safari) | iPad (Safari) | Téléphone Android (Chrome) | Tablette Android (Chrome) |
| --- | --- | --- | --- | --- |
| Aucun son à l'ouverture, avant le premier toucher | EN ATTENTE | EN ATTENTE | EN ATTENTE | EN ATTENTE |
| Premier toucher : sons ensuite audibles, aucune erreur dans la console (inspecteur distant) | EN ATTENTE | EN ATTENTE | EN ATTENTE | EN ATTENTE |
| Bonne réponse : son joyeux + clochettes + Pilou content sous les confettis (< 2 s, « Suivant » touchable tout de suite) | EN ATTENTE | EN ATTENTE | EN ATTENTE | EN ATTENTE |
| Réponse à revoir : son doux + encouragement | EN ATTENTE | EN ATTENTE | EN ATTENTE | EN ATTENTE |
| Toucher d'un bouton : petit « toc » | EN ATTENTE | EN ATTENTE | EN ATTENTE | EN ATTENTE |
| Boutique : pièce posée (tintement + pièce qui tombe) | EN ATTENTE | EN ATTENTE | EN ATTENTE | EN ATTENTE |
| Boutique ou marché : paiement juste (tiroir-caisse + « Payé ! ») | EN ATTENTE | EN ATTENTE | EN ATTENTE | EN ATTENTE |
| Fin de série : fanfare + clochettes + autocollant + confettis | EN ATTENTE | EN ATTENTE | EN ATTENTE | EN ATTENTE |
| Réduire les animations activé : Pilou change d'expression sans bouger, aucun confetti | EN ATTENTE | EN ATTENTE | EN ATTENTE | EN ATTENTE |
| Grenouille : un « boing » à chaque saut (pendant l'indice comme avec la solution), jamais deux à la fois pour un même saut | EN ATTENTE | EN ATTENTE | EN ATTENTE | EN ATTENTE |
| Toucher Pilou : « hou-hou » + salut | EN ATTENTE | EN ATTENTE | EN ATTENTE | EN ATTENTE |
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

## Conclusion

Passer le statut à CONFORME seulement quand toutes les cases des deux tableaux sont OK et l'écoute validée ; sinon NON CONFORME avec le problème observé. Un son refusé se corrige dans `scripts/generer-sons.mjs` (puis `node scripts/generer-sons.mjs`).
