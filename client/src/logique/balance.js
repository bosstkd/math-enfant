// Jeu « La balance » : deux plateaux. Le plateau de gauche porte un nombre fixe d'objets (`fixe`) ; l'enfant ajoute
// ou retire des objets sur le plateau de droite (un à la fois) jusqu'à l'équilibre, puis touche « Vérifier ».
// Calcul à trou : addition `depart + ? = fixe` (on ajoute), soustraction `depart − ? = fixe` (on retire).
// Logique pure, sans React ; `aleatoire` injectable. La progression est celle de la notion de l'opération
// (aucune règle de niveau ni de notion ici).
//
// Extensible : une opération = une entrée de JEUX_BALANCE avec son générateur `genererPlateaux(niveau, aleatoire)`
// → { fixe, depart } et ses bornes du plateau manipulé ; l'équilibre, la réponse, l'inclinaison et le composant
// ne dépendent que de `fixe`, `depart` et `bornes` (multiplication / division : nouvelle entrée + modèle de correction).

import { TAILLE_SERIE } from './generateur.js';
import { niveauValide } from './progression.js';
import { entier, serieSansDoublon } from './hasard.js';

// Au plus 20 objets par plateau (niveau le plus élevé).
export const OBJETS_MAX = 20;

// Nombre d'objets du plus gros plateau, par niveau : 2–10, 6–15, 11–20.
export const NIVEAUX_BALANCE = {
  1: { total: [2, 10] },
  2: { total: [6, 15] },
  3: { total: [11, 20] },
};

// Inclinaison : 3 degrés par objet d'écart, au plus 15 degrés.
export const ANGLE_PAR_OBJET = 3;
export const ANGLE_MAX = 15;

// Addition : le plateau fixe porte le total ; l'autre en porte une partie, l'enfant complète.
function plateauxAddition(niveau, aleatoire) {
  const fixe = entier(...NIVEAUX_BALANCE[niveau].total, aleatoire);
  return { fixe, depart: entier(1, fixe - 1, aleatoire) };
}

// Soustraction : l'autre plateau porte trop d'objets, l'enfant en retire jusqu'à en garder `fixe` (au moins 1).
function plateauxSoustraction(niveau, aleatoire) {
  const depart = entier(...NIVEAUX_BALANCE[niveau].total, aleatoire);
  return { fixe: entier(1, depart - 1, aleatoire), depart };
}

// `action` : ce que fait l'enfant ; `signe` : symbole du calcul à trou ; `objet` : dessin (components/Dessin.jsx) ;
// `bornes(depart)` : quantités possibles sur le plateau manipulé ; `cle` : partie mémorisée et présentation.
export const JEUX_BALANCE = {
  addition: {
    titre: 'La balance',
    cle: 'balance-addition',
    action: 'ajouter',
    signe: '+',
    objet: 'pomme',
    genererPlateaux: plateauxAddition,
    bornes: (depart) => [depart, OBJETS_MAX],
  },
  soustraction: {
    titre: 'La balance',
    cle: 'balance-soustraction',
    action: 'retirer',
    signe: '−',
    objet: 'biscuit',
    genererPlateaux: plateauxSoustraction,
    bornes: (depart) => [0, depart],
  },
};
export const proposeBalance = (operationId) => Object.hasOwn(JEUX_BALANCE, operationId);
export const jeuBalance = (operationId) => JEUX_BALANCE[operationId] ?? null;
export const clePartieBalance = (operationId) => JEUX_BALANCE[operationId].cle;

// Énoncé : `fixe` (plateau de gauche), `depart` (plateau de droite au début), `resultat` = objets à ajouter / retirer.
// `a` = depart, `b` = resultat : « a + b = fixe » ou « a − b = fixe ».
export function genererEnonceBalance(operationId, niveau = 1, aleatoire = Math.random) {
  const jeu = jeuBalance(operationId);
  if (!jeu) throw new Error(`Balance indisponible pour : ${operationId}`);
  const { fixe, depart } = jeu.genererPlateaux(niveauValide(niveau), aleatoire);
  const resultat = Math.abs(fixe - depart);
  return {
    operation: operationId,
    contexte: 'balance',
    action: jeu.action,
    objet: jeu.objet,
    fixe,
    depart,
    a: depart,
    b: resultat,
    resultat,
    enonce: `balance:${depart}${jeu.signe}?=${fixe}`,
  };
}

// Série de la balance (signature de `generer` de <Exercice> : (operationId, niveau, aleatoire)).
export function genererSerieBalance(operationId, niveau = 1, aleatoire = Math.random, taille = TAILLE_SERIE) {
  return serieSansDoublon(() => genererEnonceBalance(operationId, niveau, aleatoire), taille);
}

// Calcul à trou affiché : « 5 + ? = 8 », « 9 − ? = 4 ».
export const calculATrou = (exercice) => `${exercice.depart} ${jeuBalance(exercice.operation).signe} ? = ${exercice.fixe}`;

// Bornes [min, max] du plateau manipulé.
export const bornesPlateau = (exercice) => jeuBalance(exercice.operation).bornes(exercice.depart);

// Quantité sur le plateau manipulé (brouillon) : entier dans les bornes, sinon la quantité de départ.
export function quantiteValide(quantite, exercice) {
  const [min, max] = bornesPlateau(exercice);
  return Number.isInteger(quantite) && quantite >= min && quantite <= max ? quantite : exercice.depart;
}

// Un objet de plus / de moins (bouton « + » / « − »), sans sortir des bornes.
export const peutAjouter = (exercice, quantite) => quantite < bornesPlateau(exercice)[1];
export const peutRetirer = (exercice, quantite) => quantite > bornesPlateau(exercice)[0];
export const ajouterObjet = (exercice, quantite) => (peutAjouter(exercice, quantite) ? quantite + 1 : quantite);
export const retirerObjet = (exercice, quantite) => (peutRetirer(exercice, quantite) ? quantite - 1 : quantite);

// Équilibre : autant d'objets sur les deux plateaux.
export const enEquilibre = (exercice, quantite) => quantite === exercice.fixe;

// Côté qui penche (le plus lourd) et angle en degrés (positif : la droite descend).
export function inclinaison(gauche, droite) {
  const ecart = droite - gauche;
  const angle = Math.sign(ecart) * Math.min(ANGLE_MAX, Math.abs(ecart) * ANGLE_PAR_OBJET);
  return { penche: ecart > 0 ? 'droite' : ecart < 0 ? 'gauche' : 'equilibre', angle };
}

// Réponse validée : objets ajoutés (addition) ou retirés (soustraction) depuis le départ.
// Juste (= `resultat`) exactement quand la balance est en équilibre.
export function reponseBalance(exercice, quantite) {
  const q = quantiteValide(quantite, exercice);
  return jeuBalance(exercice.operation).action === 'ajouter' ? q - exercice.depart : exercice.depart - q;
}
