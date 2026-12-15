// Petite boutique (4 opérations) : catalogue, porte-monnaie et générateur d'énoncés.
// Addition : payer un panier ; soustraction : rendre la monnaie ; multiplication : payer N fois le même article ;
// division : partager des articles ou de l'argent entre 2 à 5 enfants (toujours sans reste).
// Logique pure, sans React ; `aleatoire` (nombre dans [0, 1[) est injectable pour les tests.
// Argent pour jouer uniquement : euros entiers, aucun centime.

import { TAILLE_SERIE, propositions } from './generateur.js';
import { niveauValide } from './progression.js';
import { IDS_OPERATIONS } from '../../../partage/referentiel.js';

// La boutique est proposée pour les quatre opérations (référentiel commun partage/referentiel.js).
export const OPERATIONS_BOUTIQUE = IDS_OPERATIONS;
export const proposeBoutique = (operationId) => OPERATIONS_BOUTIQUE.includes(operationId);

// Catalogue unique : nom court, dessin SVG (nom dans components/Dessin.jsx), prix en euros entiers.
// Prix choisis pour que l'illustration de la correction reste lisible (≤ MORCEAUX_MAX éléments, testé).
export const ARTICLES = [
  { id: 'pomme', nom: 'Pomme', dessin: 'pomme', prix: 1 },
  { id: 'crayon', nom: 'Crayon', dessin: 'crayon', prix: 2 },
  { id: 'jus', nom: 'Jus', dessin: 'jus', prix: 3 },
  { id: 'yoyo', nom: 'Yoyo', dessin: 'yoyo', prix: 4 },
  { id: 'cahier', nom: 'Cahier', dessin: 'cahier', prix: 5 },
  { id: 'gateau', nom: 'Gâteau', dessin: 'part-de-gateau', prix: 6 },
  { id: 'livre', nom: 'Livre', dessin: 'livre', prix: 10 },
  { id: 'peluche', nom: 'Peluche', dessin: 'peluche', prix: 12 },
  { id: 'ballon', nom: 'Ballon', dessin: 'ballon-de-foot', prix: 15 },
  { id: 'robot', nom: 'Robot', dessin: 'robot', prix: 20 },
  { id: 'trottinette', nom: 'Trottinette', dessin: 'trottinette', prix: 30 },
  { id: 'guitare', nom: 'Guitare', dessin: 'guitare', prix: 50 },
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

// Objet dessiné dans l'illustration de la correction (nom de dessin SVG).
export const OBJET_ARGENT = 'piece';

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
// Règles de montant communes à la petite boutique et au marché (logique/marche.js).
export const NOMBRE_ARTICLES = { 1: [2, 3], 2: [2], 3: [3] };
export const TOTAL_MIN = { 1: 2, 2: 21, 3: 21 };

// Panier d'addition tiré dans `catalogue` (défaut : articles de la boutique) : 2 ou 3 articles distincts,
// total entre TOTAL_MIN et le plafond du niveau.
export function panierAddition(niveau, al = Math.random, catalogue = ARTICLES) {
  const n = niveauValide(niveau);
  const max = PLAFONDS[n];
  const nombre = choisir(NOMBRE_ARTICLES[n], al);
  const possibles = catalogue.filter((a) => a.prix <= max);
  for (let essai = 0; essai < 50; essai += 1) {
    const panier = tirer(possibles, nombre, al);
    const total = somme(panier.map((a) => a.prix));
    if (total <= max && total >= TOTAL_MIN[n]) return panier;
  }
  // Repli : le panier valable le plus proche (recherche exhaustive), sinon les articles les moins chers.
  return panierValablePremier(possibles, nombre, TOTAL_MIN[n], max) ?? [...possibles].sort((x, y) => x.prix - y.prix).slice(0, nombre);
}

function panierValablePremier(liste, nombre, min, max, depart = 0, pris = []) {
  if (pris.length === nombre) {
    const total = somme(pris.map((a) => a.prix));
    return total >= min && total <= max ? pris : null;
  }
  for (let i = depart; i < liste.length; i += 1) {
    const trouve = panierValablePremier(liste, nombre, min, max, i + 1, [...pris, liste[i]]);
    if (trouve) return trouve;
  }
  return null;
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

// Multiplication : N fois le même article (a = quantité, b = prix, résultat = total à composer).
// Niveau 1 : 2 à 5 articles, total ≤ 20 € ; niveau 2 : 2 à 5, total 21–100 € ; niveau 3 : 6 à 9, total 21–100 €.
export const QUANTITES = { 1: [2, 5], 2: [2, 5], 3: [6, 9] };

// Toutes les combinaisons { article, quantite } valables pour un niveau (liste finie, tirée au hasard).
export function achatsMultiplication(niveau) {
  const n = niveauValide(niveau);
  const [min, max] = QUANTITES[n];
  const achats = [];
  for (const article of ARTICLES) {
    for (let quantite = min; quantite <= max; quantite += 1) {
      const total = article.prix * quantite;
      if (total <= PLAFONDS[n] && total >= TOTAL_MIN[n]) achats.push({ article, quantite });
    }
  }
  return achats;
}

function enonceMultiplication(niveau, al) {
  const { article, quantite } = choisir(achatsMultiplication(niveau), al);
  return {
    operation: 'multiplication',
    contexte: 'boutique',
    articles: Array.from({ length: quantite }, () => article),
    a: quantite,
    b: article.prix,
    resultat: quantite * article.prix,
    enonce: `${article.id}x${quantite}`,
    objet: OBJET_ARGENT,
  };
}

// Division : partage exact entre 2 à 5 enfants. Le nombre à partager est construit comme
// enfants × part de chacun (jamais de reste). Niveau 1 : 4 à 20 articles ou euros ;
// niveau 2 : 21 à 50 € ; niveau 3 : 51 à 100 €. L'argent est donné en parts de même valeur (pièces ou billets).
export const ENFANTS = [2, 5];
export const PARTS_MAX = 20; // nombre maximal de parts à distribuer au toucher
const A_PARTAGER = { 1: [4, 20], 2: [21, 50], 3: [51, 100] };

// Valeurs possibles d'une part (pièce ou billet) : elle divise la part de chaque enfant, chaque enfant reçoit
// au moins 2 parts (il faut compter ou ajouter) et il y a au plus PARTS_MAX parts à distribuer.
export function valeursPart(total, enfants) {
  const chacun = total / enfants;
  return VALEURS_ARGENT.filter((v) => chacun % v === 0 && v * 2 <= chacun && total / v <= PARTS_MAX);
}

// Toutes les combinaisons { enfants, chacun, valeur } valables pour un niveau (chacun ≥ 2).
export function partagesDivision(niveau) {
  const n = niveauValide(niveau);
  const [min, max] = A_PARTAGER[n];
  const partages = [];
  for (let enfants = ENFANTS[0]; enfants <= ENFANTS[1]; enfants += 1) {
    for (let chacun = 2; enfants * chacun <= max; chacun += 1) {
      const total = enfants * chacun;
      if (total < min) continue;
      for (const valeur of valeursPart(total, enfants)) partages.push({ enfants, chacun, valeur });
    }
  }
  return partages;
}

// Articles à partager au niveau 1 (objets du quotidien, sans leur prix).
const ARTICLES_PARTAGE = ARTICLES.filter((a) => ['pomme', 'crayon', 'jus', 'yoyo', 'cahier', 'gateau', 'ballon'].includes(a.id));

function enonceDivision(niveau, al) {
  const partage = choisir(partagesDivision(niveau), al);
  const { enfants, chacun } = partage;
  const total = enfants * chacun;
  // Niveau 1 : articles une fois sur deux (un article par part, total ≤ 20) ; sinon argent pour jouer.
  const article = niveau === 1 && al() < 0.5 ? choisir(ARTICLES_PARTAGE, al) : null;
  const valeur = article ? 1 : partage.valeur;
  return {
    operation: 'division',
    contexte: 'boutique',
    nature: article ? 'articles' : 'argent',
    article,
    unite: article ? '' : '€',
    parts: Array.from({ length: total / valeur }, () => valeur),
    enfants,
    a: total,
    b: enfants,
    resultat: chacun,
    propositions: propositions(chacun, al),
    enonce: `${article?.id ?? 'argent'}:${total}/${enfants}`,
    objet: article?.dessin ?? OBJET_ARGENT,
  };
}

export function genererEnonceBoutique(operation, niveau = 1, aleatoire = Math.random) {
  const n = niveauValide(niveau);
  if (operation === 'addition') return enonceAddition(n, aleatoire);
  if (operation === 'soustraction') return enonceSoustraction(n, aleatoire);
  if (operation === 'multiplication') return enonceMultiplication(n, aleatoire);
  if (operation === 'division') return enonceDivision(n, aleatoire);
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

// — Brouillons (état de l'énoncé conservé par <Exercice> après « Réessayer » et dans une partie reprise) —

// Argent posé sur le plateau : liste de valeurs connues ; illisible → plateau vide.
export const plateauValide = (valeurs) =>
  Array.isArray(valeurs) && valeurs.every((v) => VALEURS_ARGENT.includes(v)) ? valeurs : [];

// Partage : pour chaque part (ordre de `exercice.parts`), index de l'enfant qui l'a reçue ou null.
export const PARTAGE_VIDE = (exercice) => exercice.parts.map(() => null);
export function destinatairesValides(destinataires, exercice) {
  const ok =
    Array.isArray(destinataires) &&
    destinataires.length === exercice.parts.length &&
    destinataires.every((d) => d === null || (Number.isInteger(d) && d >= 0 && d < exercice.enfants));
  return ok ? destinataires : PARTAGE_VIDE(exercice);
}

// Donne la part `part` (encore dans le tas) à l'enfant `enfant`.
export function donnerPart(destinataires, part, enfant) {
  if (destinataires[part] !== null) return destinataires;
  return destinataires.map((d, i) => (i === part ? enfant : d));
}

// Reprend une part donnée à l'enfant `enfant` (la dernière de la liste) : elle retourne dans le tas.
// `valeur` (avec `parts`, valeurs des parts de l'énoncé) : l'enfant choisit laquelle reprendre (ex. un billet de 5 €
// plutôt qu'une pièce de 2 €) ; seule une part de cette valeur est reprise.
export function reprendrePart(destinataires, enfant, { valeur, parts } = {}) {
  let part = -1;
  destinataires.forEach((d, i) => {
    if (d === enfant && (valeur === undefined || parts?.[i] === valeur)) part = i;
  });
  if (part < 0) return destinataires;
  return destinataires.map((d, i) => (i === part ? null : d));
}

// Parts reçues par l'enfant `enfant`, regroupées par valeur (ordre de première réception) : [{ valeur, indices }].
export function recusParValeur(destinataires, parts, enfant) {
  const groupes = [];
  destinataires.forEach((d, i) => {
    if (d !== enfant) return;
    const groupe = groupes.find((g) => g.valeur === parts[i]);
    if (groupe) groupe.indices.push(i);
    else groupes.push({ valeur: parts[i], indices: [i] });
  });
  return groupes;
}
