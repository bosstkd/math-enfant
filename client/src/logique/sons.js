// Sons de l'espace enfant (story #231) : quel son pour quel événement, et son équivalent visuel.
// Logique pure ; la lecture est faite par le service unique `services/sons.js`.

// Les 8 sons (un fichier `src/assets/sons/<nom>.wav` chacun, fabriqué par scripts/generer-sons.mjs) :
// bonne réponse joyeuse, réponse à revoir (son doux, jamais un buzzer), toucher d'un bouton, pièce qui tombe,
// tiroir-caisse au paiement juste, fanfare de l'autocollant, réaction de Pilou, saut de la grenouille (story #243).
// Story #242 : les clochettes de la célébration (confettis de Pilou, story #238) ne sont plus un son à part, joué en
// même temps que celui de la réponse : elles sont fusionnées dans les sons des événements fêtés (`SONS_FETE`).
// Chacun a son équivalent visuel (test/sons.test.jsx) : message et humeur de Pilou, bouton enfoncé, argent qui
// tombe sur le plateau, confirmation du paiement, autocollant qui apparaît, Pilou animé, confettis, grenouille qui saute.
export const SONS = ['bravo', 'encourage', 'clic', 'piece', 'caisse', 'fanfare', 'mascotte', 'saut'];

// Sons des événements fêtés par les confettis (bonne réponse, paiement juste, autocollant gagné) : chacun porte les
// clochettes de la célébration. Un seul son par événement, jamais deux superposés.
export const SONS_FETE = ['bravo', 'caisse', 'fanfare'];

// Son de chaque saut de la grenouille (correction de « La grenouille », un par saut).
export const SON_SAUT = 'saut';

// Réponse payée avec le porte-monnaie (boutique : addition, soustraction, multiplication ; marché : payer
// ou rendre la monnaie) : le partage de la division et le panier n'en sont pas.
export function estPaiement(exercice) {
  return Array.isArray(exercice?.articles) && exercice.operation !== 'division';
}

// Confirmation affichée avec le son du tiroir-caisse.
export const MESSAGES_PAIEMENT = {
  addition: 'Payé !',
  multiplication: 'Payé !',
  soustraction: 'Monnaie rendue !',
};
export const messagePaiement = (exercice) => MESSAGES_PAIEMENT[exercice.operation] ?? MESSAGES_PAIEMENT.addition;

// Son d'une réponse : tiroir-caisse pour un paiement juste, joie pour une autre bonne réponse,
// son doux sinon (jamais de buzzer).
export function sonReponse(exercice, correcte) {
  if (!correcte) return 'encourage';
  return estPaiement(exercice) ? 'caisse' : 'bravo';
}

// Bouton son (story #232) : le réglage du parent prime, puis le choix de l'enfant (mémorisé sur l'appareil).
// - parent : sons autorisés (réglage « Sons » de l'espace parent, oui par défaut) ;
// - enfant : son actif (oui par défaut au premier lancement).
// Sons coupés par le parent : rien n'est joué et le bouton reste sur « son coupé », bloqué (cadenas) ;
// le choix de l'enfant est gardé et s'applique de nouveau quand le parent remet les sons.
export function etatSon({ parent = true, enfant = true } = {}) {
  const bloque = parent === false;
  return { actif: !bloque && enfant !== false, bloque };
}
