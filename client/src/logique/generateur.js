import { trouverOperation } from '../data/operations.js';

// Générateur d'exercices : un calcul + 3 propositions (une seule correcte).
// `aleatoire` (fonction renvoyant un nombre dans [0, 1[) est injectable pour les tests.

export const TAILLE_SERIE = 5;
export const NOMBRE_PROPOSITIONS = 3;

function entier(min, max, aleatoire) {
  return min + Math.floor(aleatoire() * (max - min + 1));
}

// Fabriques paramétrées : chaque fabrique renvoie { a, b, resultat }.
// Addition : résultat entre min et max.
const addition = (min, max) => (al) => {
  const resultat = entier(min, max, al);
  const a = entier(0, resultat, al);
  return { a, b: resultat - a, resultat };
};
// Soustraction : premier nombre entre min et max, résultat jamais négatif (b ≤ a).
const soustraction = (min, max) => (al) => {
  const a = entier(min, max, al);
  const b = entier(0, a, al);
  return { a, b, resultat: a - b };
};
// Multiplication : tables de min à max, multipliées par 1 à 10.
const multiplication = (min, max) => (al) => {
  const a = entier(min, max, al);
  const b = entier(1, 10, al);
  return { a, b, resultat: a * b };
};
// Division exacte : diviseur de min à max, quotient de 1 à 10.
const division = (min, max) => (al) => {
  const b = entier(min, max, al);
  const resultat = entier(1, 10, al);
  return { a: b * resultat, b, resultat };
};

// Bornes par niveau (1 à 3) puis par opération.
export const NIVEAUX = {
  1: {
    addition: addition(0, 20),
    soustraction: soustraction(0, 20),
    multiplication: multiplication(1, 5),
    division: division(1, 5),
  },
  2: {
    addition: addition(10, 30),
    soustraction: soustraction(10, 30),
    multiplication: multiplication(2, 7),
    division: division(2, 7),
  },
  3: {
    addition: addition(20, 50),
    soustraction: soustraction(20, 50),
    multiplication: multiplication(6, 10),
    division: division(6, 10),
  },
};

function melanger(liste, aleatoire) {
  const copie = [...liste];
  for (let i = copie.length - 1; i > 0; i -= 1) {
    const j = entier(0, i, aleatoire);
    [copie[i], copie[j]] = [copie[j], copie[i]];
  }
  return copie;
}

// Deux mauvaises réponses proches de la bonne, distinctes et jamais négatives (réutilisé par la petite boutique).
export function propositions(resultat, aleatoire) {
  const voisins = [-3, -2, -1, 1, 2, 3].map((d) => resultat + d).filter((v) => v >= 0);
  const fausses = melanger(voisins, aleatoire).slice(0, NOMBRE_PROPOSITIONS - 1);
  return melanger([resultat, ...fausses], aleatoire);
}

export function genererExercice(operation, niveau = 1, aleatoire = Math.random) {
  const fabrique = NIVEAUX[niveau]?.[operation];
  if (!fabrique) throw new Error(`Exercice inconnu : ${operation}, niveau ${niveau}`);
  const { a, b, resultat } = fabrique(aleatoire);
  return {
    operation,
    a,
    b,
    resultat,
    enonce: `${a} ${trouverOperation(operation).symbole} ${b} = ?`,
    propositions: propositions(resultat, aleatoire),
  };
}

// Série d'exercices ; évite deux calculs identiques dans la même série quand c'est possible.
export function genererSerie(operation, niveau = 1, aleatoire = Math.random, taille = TAILLE_SERIE) {
  const serie = [];
  const vus = new Set();
  let essais = 0;
  while (serie.length < taille) {
    const exercice = genererExercice(operation, niveau, aleatoire);
    essais += 1;
    if (vus.has(exercice.enonce) && essais < taille * 20) continue;
    vus.add(exercice.enonce);
    serie.push(exercice);
  }
  return serie;
}
