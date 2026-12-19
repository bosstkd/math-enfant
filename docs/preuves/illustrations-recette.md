# Recette des illustrations sur téléphone et tablette

Statut : EN ATTENTE

Vérification manuelle du rendu des illustrations de l'espace enfant (dessins SVG faits à la main : carte d'aventure et ses quatre mondes, Pilou et ses expressions, autocollants, objets, pièces et billets, barres de dix et cubes, icônes des boutons) sur de vrais appareils, puis relecture graphique par une personne de l'équipe. Aucun résultat n'est inscrit tant que la recette n'a pas été faite : ce document ne contient aucune observation inventée.

## Contrôles automatiques (ne remplacent pas cette recette)

Les tests Playwright `client/e2e/appareils.e2e.js` ouvrent la carte d'aventure, l'album (autocollants obtenus et silhouettes), le jeu des dizaines, un exercice et la petite boutique aux gabarits d'un iPhone 13, d'un iPad, d'un Pixel 7 et d'une Galaxy Tab S4 (taille d'écran, densité de pixels, écran tactile), dans les moteurs Chromium, Firefox et WebKit. Pour chaque illustration différente : image chargée, rendu à la densité de pixels de l'écran (dessin vectoriel net, jamais une image agrandie), dessin réellement visible dans la capture (au moins 2 % de points qui se détachent du fond), aucun débordement sur le côté. Le contraste de chaque dessin est contrôlé par `client/test/theme.test.js`. Ce sont des émulations : les couleurs réelles de l'écran, la netteté perçue et le goût restent à juger sur appareil.

## Préparation

1. Démarrer l'application (`./demarrer-app.sh`) et l'ouvrir depuis l'appareil sur le réseau local, ou utiliser l'environnement de test sous `/test/les-maths-en-jouant/`.
2. Luminosité de l'écran à mi-hauteur, puis au maximum en extérieur pour le dernier contrôle.
3. Tenir l'appareil en portrait, puis en paysage.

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
| Carte d'aventure : fond et quatre mondes nets, sans bord flou ni pixel visible | EN ATTENTE | EN ATTENTE | EN ATTENTE | EN ATTENTE |
| Pilou : quatre expressions reconnaissables (repos, curieuse, contente, encourageante), aucune ne paraît triste | EN ATTENTE | EN ATTENTE | EN ATTENTE | EN ATTENTE |
| Album : chaque autocollant reconnaissable, silhouettes lisibles sans être tristes | EN ATTENTE | EN ATTENTE | EN ATTENTE | EN ATTENTE |
| Boutique et marché : articles, pièces et billets reconnaissables, valeur lisible | EN ATTENTE | EN ATTENTE | EN ATTENTE | EN ATTENTE |
| Dizaines : barre de dix et cube unité bien distincts | EN ATTENTE | EN ATTENTE | EN ATTENTE | EN ATTENTE |
| Icônes des boutons comprises sans lire le texte | EN ATTENTE | EN ATTENTE | EN ATTENTE | EN ATTENTE |
| Portrait et paysage : aucun dessin coupé, déformé ni débordant | EN ATTENTE | EN ATTENTE | EN ATTENTE | EN ATTENTE |
| En plein soleil : dessins encore lisibles | EN ATTENTE | EN ATTENTE | EN ATTENTE | EN ATTENTE |

## Relecture graphique par l'équipe

Ensemble des dessins relus pour leur cohérence (traits, couleurs, style enfantin et rassurant), sur un des appareils ci-dessus.

- Décision de l'équipe : EN ATTENTE
- Date et participants : EN ATTENTE

## Consigner la recette

Les résultats ne s'écrivent pas à la main dans les tableaux : `scripts/consigner-recette.mjs` les recopie et déduit le statut, sans rien observer lui-même.

1. `node scripts/consigner-recette.mjs modele docs/preuves/illustrations-recette.md saisie.json` : saisie à remplir pendant la recette, reprise des valeurs déjà consignées.
   Un testeur qui n'a qu'un appareil : `node scripts/consigner-recette.mjs modele docs/preuves/illustrations-recette.md saisie.json --colonne "iPhone (Safari)"` (nom exact de la colonne) ; sa saisie ne contient que cet appareil, et `consigner` garde les autres colonnes et la décision telles quelles.
2. Pour chaque appareil, noter Modèle, Système, Navigateur, Date, Testeur ; pour chaque contrôle, `OK` ou `PROBLÈME : ` suivi du problème observé ; la décision de l'équipe vaut `VALIDÉE` ou `REFUSÉE : ` suivi de la raison.
3. `node scripts/consigner-recette.mjs consigner docs/preuves/illustrations-recette.md saisie.json` : fiche mise à jour. Statut : EN COURS tant qu'une case reste EN ATTENTE, NON CONFORME dès un problème ou un refus, CONFORME quand toutes les cases sont OK, chaque appareil décrit et la décision VALIDÉE.
4. `node scripts/consigner-recette.mjs verifier docs/preuves/illustrations-recette.md` : contrôle de cohérence (aussi rejoué par les tests).
5. `node scripts/consigner-recette.mjs bilan` : statut de toutes les fiches et cases restantes par appareil (ce qu'il reste à faire).
6. Un appareil essayé pour les trois recettes d'un coup : `node scripts/consigner-recette.mjs campagne "iPhone (Safari)" campagne.json` (appareil décrit une seule fois, puis les contrôles de chaque fiche), puis `node scripts/consigner-recette.mjs consigner-campagne campagne.json` : les trois fiches sont mises à jour, ou aucune si une case est illisible.
7. Les quatre appareils préparés d'un coup : `node scripts/consigner-recette.mjs campagnes recette/` écrit `campagne-iphone-safari.json`, `campagne-ipad-safari.json`, `campagne-telephone-android-chrome.json` et `campagne-tablette-android-chrome.json` ; chaque testeur remplit le sien pendant l'essai, puis `node scripts/consigner-recette.mjs consigner-campagne recette/<fichier>` le consigne.
7. `node scripts/consigner-recette.mjs dettes` : dettes du registre (`docs/05-dette-technique.md`) résorbées par les cases consignées ; une dette se ferme au registre seulement quand ses contrôles sont tous OK (code 1 si le registre ne suit pas les fiches).

## Conclusion

Passer le statut à CONFORME seulement quand toutes les cases sont OK et la relecture validée ; sinon NON CONFORME avec le problème observé. Un dessin refusé se corrige dans son fichier (`client/src/components/Dessin.jsx`, `Mascotte.jsx`, `BarreDix.jsx`, `CubeUnite.jsx`, `client/src/assets/mondes/*.svg`), puis relancer les tests (contraste et gabarits d'appareils).
