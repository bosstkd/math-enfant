# Recette des sons sur téléphone et tablette

Statut : EN ATTENTE

Vérification manuelle de la story #231 (effets sonores de l'espace enfant). Aucun résultat n'est inscrit tant que la recette n'a pas été faite sur de vrais appareils : ce document ne contient aucune observation inventée.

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
| Bonne réponse : son joyeux + Pilou joyeux | EN ATTENTE | EN ATTENTE | EN ATTENTE | EN ATTENTE |
| Réponse à revoir : son doux + encouragement | EN ATTENTE | EN ATTENTE | EN ATTENTE | EN ATTENTE |
| Toucher d'un bouton : petit « toc » | EN ATTENTE | EN ATTENTE | EN ATTENTE | EN ATTENTE |
| Boutique : pièce posée (tintement + pièce qui tombe) | EN ATTENTE | EN ATTENTE | EN ATTENTE | EN ATTENTE |
| Boutique ou marché : paiement juste (tiroir-caisse + « Payé ! ») | EN ATTENTE | EN ATTENTE | EN ATTENTE | EN ATTENTE |
| Fin de série : fanfare + autocollant | EN ATTENTE | EN ATTENTE | EN ATTENTE | EN ATTENTE |
| Toucher Pilou : « hou-hou » + salut | EN ATTENTE | EN ATTENTE | EN ATTENTE | EN ATTENTE |
| Aucune musique de fond | EN ATTENTE | EN ATTENTE | EN ATTENTE | EN ATTENTE |
| Mode silencieux (iOS) / volume coupé (Android) : aucun son, jeu inchangé | EN ATTENTE | EN ATTENTE | EN ATTENTE | EN ATTENTE |

## Écoute du son « à revoir » par l'équipe

Fichier `client/src/assets/sons/encourage.wav` (deux petites notes douces qui montent). Validation attendue : il ne ressemble ni à un buzzer ni à un son punitif.

- Décision de l'équipe : EN ATTENTE
- Date et participants : EN ATTENTE

## Conclusion

Passer le statut à CONFORME seulement quand toutes les cases sont OK et l'écoute validée ; sinon NON CONFORME avec le problème observé. Un son refusé se corrige dans `scripts/generer-sons.mjs` (puis `node scripts/generer-sons.mjs`).
