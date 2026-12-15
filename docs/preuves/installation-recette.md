# Recette de l'installation sur téléphone et tablette

Statut : EN ATTENTE

Vérification manuelle des stories #244 (application installable), #245 (installation proposée dans le mode parent seulement), #246 (ouverture et jeu hors connexion) et #247 (mise à jour proposée au parent) sur de vrais appareils. Aucun résultat n'est inscrit tant que la recette n'a pas été faite : ce document ne contient aucune observation inventée.

## Contrôles automatiques (ne remplacent pas cette recette)

`client/e2e/application.pwa.js` vérifie dans Chromium de bureau (sans écran) le manifeste, les icônes, l'absence d'erreur d'installabilité (protocole DevTools) et l'ouverture en fenêtre d'application (`display-mode: standalone`). `client/e2e/horsConnexion.pwa.js` vérifie dans Chromium, Firefox et WebKit de bureau l'ouverture et le jeu hors connexion, la nouvelle version jamais imposée pendant une partie et le bouton « Mettre à jour » du mode parent. `client/e2e/installation.e2e.js` vérifie le bouton « Installer l'application » et le mode d'emploi iPhone/iPad du mode parent. Ce sont des navigateurs de bureau : ni l'écran d'accueil de Safari iOS, ni l'installation par Chrome Android, ni la forme de l'icône sur un lanceur Android ne sont observés.

## Préparation

1. Démarrer l'application sur une adresse HTTPS joignable par l'appareil (l'installation exige HTTPS ; l'environnement de test sous `/test/les-maths-en-jouant/` convient).
2. Effacer les données du site sur l'appareil et retirer toute icône déjà installée.
3. Ouvrir l'application dans le navigateur indiqué en tête de colonne.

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
| Espace enfant : aucune invite, bandeau ni mini-barre d'installation | EN ATTENTE | EN ATTENTE | EN ATTENTE | EN ATTENTE |
| Mode parent : bouton « Installer l'application » (Android) ou mode d'emploi en deux étapes (iPhone, iPad) | EN ATTENTE | EN ATTENTE | EN ATTENTE | EN ATTENTE |
| Installation faite : Chrome Android par le bouton, Safari par « Partager » puis « Sur l'écran d'accueil » | EN ATTENTE | EN ATTENTE | EN ATTENTE | EN ATTENTE |
| Icône sur l'écran d'accueil : Pilou entier, net, nom « Maths en Jouant » lisible | EN ATTENTE | EN ATTENTE | EN ATTENTE | EN ATTENTE |
| Icône « maskable » dans la forme du lanceur Android (rond, goutte, carré arrondi) : Pilou jamais rogné | EN ATTENTE | EN ATTENTE | EN ATTENTE | EN ATTENTE |
| Ouverture depuis l'icône : plein écran, sans barre d'adresse, carte d'aventure affichée | EN ATTENTE | EN ATTENTE | EN ATTENTE | EN ATTENTE |
| Mode avion après une première ouverture : carte, exercice et correction toujours disponibles | EN ATTENTE | EN ATTENTE | EN ATTENTE | EN ATTENTE |
| Série jouée en mode avion puis réseau rétabli : visible dans « Mes progrès » | EN ATTENTE | EN ATTENTE | EN ATTENTE | EN ATTENTE |
| Nouvelle version publiée : aucun message ni rechargement dans l'espace enfant ; « Mettre à jour » proposé dans le mode parent, partie gardée | EN ATTENTE | EN ATTENTE | EN ATTENTE | EN ATTENTE |
| Mode parent après installation : bouton d'installation masqué | EN ATTENTE | EN ATTENTE | EN ATTENTE | EN ATTENTE |

## Relecture de l'icône par l'équipe

Icône installée relue sur l'écran d'accueil d'un des appareils ci-dessus (lisible, reconnaissable, rassurante).

- Décision de l'équipe : EN ATTENTE
- Date et participants : EN ATTENTE

## Consigner la recette

Les résultats ne s'écrivent pas à la main dans les tableaux : `scripts/consigner-recette.mjs` les recopie et déduit le statut, sans rien observer lui-même.

1. `node scripts/consigner-recette.mjs modele docs/preuves/installation-recette.md saisie.json` : saisie à remplir pendant la recette, tout à EN ATTENTE.
2. Pour chaque appareil, noter Modèle, Système, Navigateur, Date, Testeur ; pour chaque contrôle, `OK` ou `PROBLÈME : ` suivi du problème observé ; la décision de l'équipe vaut `VALIDÉE` ou `REFUSÉE : ` suivi de la raison.
3. `node scripts/consigner-recette.mjs consigner docs/preuves/installation-recette.md saisie.json` : fiche mise à jour. Statut : EN COURS tant qu'une case reste EN ATTENTE, NON CONFORME dès un problème ou un refus, CONFORME quand toutes les cases sont OK, chaque appareil décrit et la décision VALIDÉE.
4. `node scripts/consigner-recette.mjs verifier docs/preuves/installation-recette.md` : contrôle de cohérence (aussi rejoué par les tests).

## Conclusion

Passer le statut à CONFORME seulement quand toutes les cases sont OK et la relecture validée ; sinon NON CONFORME avec le problème observé. Une icône rognée se corrige dans `scripts/generer-icones.mjs` (puis relancer le script depuis `client/`) ; un manifeste ou un service worker dans `client/pwa.js`.
