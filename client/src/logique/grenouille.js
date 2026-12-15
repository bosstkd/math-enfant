// Jeu « La grenouille qui saute » : une ligne numérique ; la grenouille part d'une graduation et fait des sauts
// en avant (addition) ou en arrière (soustraction). L'enfant touche la graduation où elle arrive.
// Logique pure, sans React ; `aleatoire` injectable. La progression est celle de la notion de l'opération
// (aucune règle de niveau ni de notion ici).

import { TAILLE_SERIE } from './generateur.js';
import { niveauValide } from './progression.js';
import { entier, serieSansDoublon } from './hasard.js';

// Jeu proposé dans les espaces Addition (sauts en avant, `sens` 1) et Soustraction (sauts en arrière, `sens` -1),
// seulement si le parent a activé l'opération. `cle` = partie mémorisée (`grenouille-<op>`) et identifiant de présentation.
export const JEUX_GRENOUILLE = {
  addition: { sens: 1, titre: 'La grenouille', cle: 'grenouille-addition' },
  soustraction: { sens: -1, titre: 'La grenouille', cle: 'grenouille-soustraction' },
};
export const proposeGrenouille = (operationId) => Object.hasOwn(JEUX_GRENOUILLE, operationId);
export const jeuGrenouille = (operationId) => JEUX_GRENOUILLE[operationId] ?? null;
export const clePartieGrenouille = (operationId) => JEUX_GRENOUILLE[operationId].cle;

// Au plus 21 graduations affichées à la fois (fenêtre de la ligne).
export const GRADUATIONS_MAX = 21;
export const BOND = 10;

// Règles par niveau :
// - ligne : [min, max] de toute la ligne numérique ;
// - deplacement : [min, max] de la valeur ajoutée / enlevée (nombre de sauts de 1, ou bonds de 10 puis sauts de 1) ;
// - departMin : plus petit nombre de départ (addition) ; arriveeMin : plus petite arrivée (soustraction) ;
// - bonds : true → bonds de 10 d'abord, puis sauts de 1 (niveau 3).
// Niveau 3 : le déplacement reste ≤ 20 pour que départ et arrivée tiennent dans une fenêtre de 21 graduations.
export const NIVEAUX_GRENOUILLE = {
  1: { ligne: [0, 10], deplacement: [1, 5], departMin: 0, arriveeMin: 0, bonds: false },
  2: { ligne: [0, 20], deplacement: [3, 10], departMin: 1, arriveeMin: 0, bonds: false },
  3: { ligne: [0, 100], deplacement: [11, 20], departMin: 10, arriveeMin: 10, bonds: true },
};

// Fenêtre [début, fin] de la ligne affichée : toute la ligne si elle tient en 21 graduations ; sinon 21 graduations
// qui contiennent le départ et l'arrivée, placées au hasard (l'arrivée n'est pas toujours au bord).
export function fenetreLigne([min, max], depart, arrivee, aleatoire = Math.random) {
  if (max - min + 1 <= GRADUATIONS_MAX) return [min, max];
  const etendue = GRADUATIONS_MAX - 1;
  const bas = Math.max(min, Math.max(depart, arrivee) - etendue);
  const haut = Math.min(Math.min(depart, arrivee), max - etendue);
  const debut = entier(bas, haut, aleatoire);
  return [debut, debut + etendue];
}

// Découpe d'un déplacement : bonds de 10 puis sauts de 1 (niveau 3), sinon sauts de 1 seulement.
export const decouper = (deplacement, bonds) =>
  bonds ? { bonds: Math.floor(deplacement / BOND), sauts: deplacement % BOND } : { bonds: 0, sauts: deplacement };

const pluriel = (n, mot) => `${n} ${mot}${n > 1 ? 's' : ''}`;

// « 5 sauts », « 1 bond de 10 et 3 sauts », « 2 bonds de 10 ».
export function texteSauts({ bonds, sauts }) {
  const parties = [];
  if (bonds > 0) parties.push(`${pluriel(bonds, 'bond')} de ${BOND}`);
  if (sauts > 0) parties.push(pluriel(sauts, 'saut'));
  return parties.join(' et ');
}
export const texteSens = (sens) => (sens > 0 ? 'en avant' : 'en arrière');

// Énoncé court : « La grenouille est sur 7. » + « Elle fait 5 sauts en avant. »
export function consigneGrenouille(exercice) {
  return {
    depart: `La grenouille est sur ${exercice.depart}.`,
    sauts: `Elle fait ${texteSauts(exercice)} ${texteSens(exercice.sens)}.`,
  };
}

export function genererEnonceGrenouille(operationId, niveau = 1, aleatoire = Math.random) {
  const jeu = jeuGrenouille(operationId);
  if (!jeu) throw new Error(`Grenouille indisponible pour : ${operationId}`);
  const regle = NIVEAUX_GRENOUILLE[niveauValide(niveau)];
  const [min, max] = regle.ligne;
  const deplacement = entier(...regle.deplacement, aleatoire);
  const avant = jeu.sens > 0;
  const depart = avant
    ? entier(Math.max(min, regle.departMin), max - deplacement, aleatoire)
    : entier(Math.max(min, regle.arriveeMin) + deplacement, max, aleatoire);
  const resultat = avant ? depart + deplacement : depart - deplacement;
  const { bonds, sauts } = decouper(deplacement, regle.bonds);
  return {
    operation: operationId,
    contexte: 'grenouille',
    sens: jeu.sens,
    depart,
    deplacement,
    bonds,
    sauts,
    a: depart,
    b: deplacement,
    resultat,
    fenetre: fenetreLigne(regle.ligne, depart, resultat, aleatoire),
    enonce: `grenouille:${depart}${avant ? '+' : '-'}${deplacement}`,
  };
}

// Série de la grenouille (signature de `generer` de <Exercice> : (operationId, niveau, aleatoire)).
export function genererSerieGrenouille(operationId, niveau = 1, aleatoire = Math.random, taille = TAILLE_SERIE) {
  return serieSansDoublon(() => genererEnonceGrenouille(operationId, niveau, aleatoire), taille);
}

// Positions successives de la grenouille après chaque saut (bonds de 10 d'abord, puis sauts de 1),
// vers la droite pour l'addition, vers la gauche pour la soustraction. La dernière = le résultat.
export function etapesSauts(exercice) {
  const signe = exercice.sens > 0 ? 1 : -1;
  const pas = [...Array(exercice.bonds).fill(BOND), ...Array(exercice.sauts).fill(1)];
  const positions = [];
  let position = exercice.depart;
  for (const p of pas) {
    position += signe * p;
    positions.push(position);
  }
  return positions;
}

// Graduations de la fenêtre affichée.
export const graduations = ([debut, fin]) => Array.from({ length: fin - debut + 1 }, (_, i) => debut + i);

// Réponse touchée : la graduation choisie (un nombre de la fenêtre), sinon null. Juste si c'est l'arrivée.
export function reponseGrenouille(exercice, graduation) {
  const [debut, fin] = exercice.fenetre;
  return Number.isInteger(graduation) && graduation >= debut && graduation <= fin ? graduation : null;
}
export const arriveeJuste = (exercice, graduation) => reponseGrenouille(exercice, graduation) === exercice.resultat;

// Correction (indice comme solution) : texte et marque d'une graduation de la ligne.
// `choix` = { choisie (réponse de l'enfant ou null), depart, resultat, solution (true après « Solution » ou si juste) }.
// Pendant l'indice, l'arrivée n'est jamais écrite : « ? » sur elle, nombre seulement sur le départ et la réponse
// de l'enfant, repère vide ailleurs. Avec la solution, toutes les graduations portent leur nombre.
export const ARRIVEE_CACHEE = '?';
export function etiquetteGraduation(valeur, { choisie = null, depart, resultat, solution }) {
  if (solution || valeur === depart || valeur === choisie) return String(valeur);
  return valeur === resultat ? ARRIVEE_CACHEE : '';
}
// Marque : 'juste' (bonne arrivée, seulement avec la solution), 'choisie' (graduation touchée par l'enfant), sinon null.
export function marqueGraduation(valeur, { choisie = null, resultat, solution }) {
  if (solution && valeur === resultat) return 'juste';
  return valeur === choisie ? 'choisie' : null;
}
