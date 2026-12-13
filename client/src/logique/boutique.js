// Petite boutique (addition et soustraction) : catalogue, porte-monnaie et générateur d'énoncés.
// Logique pure, sans React ; `aleatoire` (nombre dans [0, 1[) est injectable pour les tests.
// Argent pour jouer uniquement : euros entiers, aucun centime.

import { TAILLE_SERIE } from './generateur.js';
import { niveauValide } from './progression.js';

export const OPERATIONS_BOUTIQUE = ['addition', 'soustraction'];
export const proposeBoutique = (operationId) => OPERATIONS_BOUTIQUE.includes(operationId);

// Catalogue unique : nom court, illustration (emoji), prix en euros entiers.
// Prix choisis pour que l'illustration de la correction reste lisible (≤ MORCEAUX_MAX éléments, testé).
export const ARTICLES = [
  { id: 'pomme', nom: 'Pomme', illustration: '🍎', prix: 1 },
  { id: 'crayon', nom: 'Crayon', illustration: '✏️', prix: 2 },
  { id: 'jus', nom: 'Jus', illustration: '🧃', prix: 3 },
  { id: 'yoyo', nom: 'Yoyo', illustration: '🪀', prix: 4 },
  { id: 'cahier', nom: 'Cahier', illustration: '📒', prix: 5 },
  { id: 'gateau', nom: 'Gâteau', illustration: '🍰', prix: 6 },
  { id: 'livre', nom: 'Livre', illustration: '📕', prix: 10 },
  { id: 'peluche', nom: 'Peluche', illustration: '🧸', prix: 12 },
  { id: 'ballon', nom: 'Ballon', illustration: '⚽', prix: 15 },
  { id: 'robot', nom: 'Robot', illustration: '🤖', prix: 20 },
  { id: 'trottinette', nom: 'Trottinette', illustration: '🛴', prix: 30 },
  { id: 'guitare', nom: 'Guitare', illustration: '🎸', prix: 50 },
];

// Pièces et billets du porte-monnaie (euros).
export const PIECES = [1, 2];
export const BILLETS = [5, 10, 20, 50];
export const VALEURS_ARGENT = [...PIECES, ...BILLETS];
export const estPiece = (valeur) => PIECES.includes(valeur);

// Plafond de tous les montants (prix, totaux, sommes payées) : 20 € au niveau 1, 100 € au-delà.
export const PLAFONDS = { 1: 20, 2: 100, 3: 100 };
export const plafond = (niveau) => PLAFONDS[niveauValide(niveau)];

// Sommes données par l'enfant pour payer (soustraction), par niveau, toutes ≤ plafond.
export const SOMMES_PAYEES = { 1: [5, 10, 20], 2: [20, 50], 3: [50, 100] };

// Objet dessiné dans l'illustration de la correction.
export const OBJET_ARGENT = '🪙';

const entier = (min, max, al) => min + Math.floor(al() * (max - min + 1));
const choisir = (liste, al) => liste[Math.min(liste.length - 1, Math.floor(al() * liste.length))];
const somme = (valeurs) => valeurs.reduce((s, v) => s + v, 0);

// Montant composé sur le plateau du porte-monnaie.
export const totalPlateau = (valeurs) => somme(valeurs);

// Tire `nombre` articles distincts parmi `liste`.
function tirer(liste, nombre, al) {
  const reste = [...liste];
  const choix = [];
  while (choix.length < nombre && reste.length > 0) choix.push(reste.splice(entier(0, reste.length - 1, al), 1)[0]);
  return choix;
}

// Addition : 2 ou 3 articles dans le panier (niveau 1 : 2 ou 3 ; niveau 2 : 2 ; niveau 3 : 3).
// Niveau 1 : total ≤ 20 € ; niveaux 2 et 3 : total entre 21 et 100 €.
const NOMBRE_ARTICLES = { 1: [2, 3], 2: [2], 3: [3] };
const TOTAL_MIN = { 1: 2, 2: 21, 3: 21 };

function panierAddition(niveau, al) {
  const max = PLAFONDS[niveau];
  const nombre = choisir(NOMBRE_ARTICLES[niveau], al);
  const possibles = ARTICLES.filter((a) => a.prix <= max);
  for (let essai = 0; essai < 50; essai += 1) {
    const panier = tirer(possibles, nombre, al);
    const total = somme(panier.map((a) => a.prix));
    if (total <= max && total >= TOTAL_MIN[niveau]) return panier;
  }
  // Repli toujours valable : les articles les moins chers (1 + 2 + 3 = 6 €).
  return [...possibles].sort((x, y) => x.prix - y.prix).slice(0, nombre);
}

function enonceAddition(niveau, al) {
  const articles = panierAddition(niveau, al);
  const termes = articles.map((a) => a.prix);
  const resultat = somme(termes);
  return {
    operation: 'addition',
    articles,
    termes,
    a: termes[0],
    b: termes[1],
    resultat,
    enonce: `${articles.map((a) => a.id).join('+')}`,
    objet: OBJET_ARGENT,
  };
}

// Soustraction : un article ; l'enfant donne une somme (toujours ≥ prix, ≤ plafond) et rend la monnaie.
function enonceSoustraction(niveau, al) {
  const sommes = SOMMES_PAYEES[niveau];
  const article = choisir(
    ARTICLES.filter((a) => a.prix < Math.max(...sommes)),
    al,
  );
  const paye = choisir(
    sommes.filter((s) => s > article.prix),
    al,
  );
  return {
    operation: 'soustraction',
    articles: [article],
    paye,
    a: paye,
    b: article.prix,
    resultat: paye - article.prix,
    enonce: `${article.id}-${paye}`,
    objet: OBJET_ARGENT,
  };
}

export function genererEnonceBoutique(operation, niveau = 1, aleatoire = Math.random) {
  const n = niveauValide(niveau);
  if (operation === 'addition') return enonceAddition(n, aleatoire);
  if (operation === 'soustraction') return enonceSoustraction(n, aleatoire);
  throw new Error(`Petite boutique indisponible pour : ${operation}`);
}

// Série d'énoncés ; évite deux énoncés identiques quand c'est possible.
export function genererSerieBoutique(operation, niveau = 1, aleatoire = Math.random, taille = TAILLE_SERIE) {
  const serie = [];
  const vus = new Set();
  let essais = 0;
  while (serie.length < taille) {
    const enonce = genererEnonceBoutique(operation, niveau, aleatoire);
    essais += 1;
    if (vus.has(enonce.enonce) && essais < taille * 20) continue;
    vus.add(enonce.enonce);
    serie.push(enonce);
  }
  return serie;
}
