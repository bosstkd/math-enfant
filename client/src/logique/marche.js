// Jeux du marché (mêmes étals, même porte-monnaie) :
// - « Le marché » (espace Addition) : payer un panier de 2 ou 3 objets d'un étal avec l'argent pour jouer ;
//   mêmes règles de montant que la petite boutique (`panierAddition`) ;
// - « Rendre la monnaie » (espace Soustraction) : un client achète 1 à 3 objets, donne un seul billet
//   supérieur au total ; l'enfant compose la monnaie (toute combinaison de la bonne somme est juste).
// Logique pure, sans React ; `aleatoire` injectable. La progression est celle de la notion de l'opération
// (aucune règle de niveau ni de notion ici).

import { TAILLE_SERIE } from './generateur.js';
import { OBJET_ARGENT, PLAFONDS, VALEURS_ARGENT, panierAddition, totalPlateau } from './boutique.js';
import { niveauValide } from './progression.js';
import { achatPremier, choisir, serieSansDoublon, somme, tirer } from './hasard.js';
import { trouverEtal } from '../data/marche.js';

// Jeu du marché proposé dans chaque espace (seulement si le parent a activé l'opération) :
// `jeu` = préfixe de la partie mémorisée (`<jeu>-<étal>`) et identifiant de la présentation.
export const JEUX_MARCHE = {
  addition: { jeu: 'marche', titre: 'Le marché' },
  soustraction: { jeu: 'monnaie', titre: 'Rendre la monnaie' },
};
export const OPERATION_MARCHE = 'addition';
export const OPERATION_MONNAIE = 'soustraction';
export const proposeMarche = (operationId) => Object.hasOwn(JEUX_MARCHE, operationId);
export const jeuMarche = (operationId) => JEUX_MARCHE[operationId] ?? null;

export function genererEnonceMarche(etalId, niveau = 1, aleatoire = Math.random) {
  const etal = trouverEtal(etalId);
  if (!etal) throw new Error(`Étal inconnu : ${etalId}`);
  const articles = panierAddition(niveauValide(niveau), aleatoire, etal.objets);
  const termes = articles.map((a) => a.prix);
  return {
    operation: OPERATION_MARCHE,
    contexte: 'marche',
    etal: etal.id,
    articles,
    termes,
    a: termes[0],
    b: termes[1],
    resultat: termes.reduce((s, t) => s + t, 0),
    enonce: `${etal.id}:${articles.map((a) => a.id).join('+')}`,
    objet: OBJET_ARGENT,
  };
}

// Série de paniers ; évite deux paniers identiques quand c'est possible.
export function genererSerieMarche(etalId, niveau = 1, aleatoire = Math.random, taille = TAILLE_SERIE) {
  return serieSansDoublon(() => genererEnonceMarche(etalId, niveau, aleatoire), taille);
}

// ---------- Rendre la monnaie (soustraction) ----------

// Par niveau : billets que le client peut donner (≤ plafond du niveau : 20 € au niveau 1, puis 100 €),
// nombre d'objets achetés (1 à 3) et total minimal de l'achat.
export const MONNAIE = {
  1: { billets: [5, 10, 20], objets: [1, 2], totalMin: 1 },
  2: { billets: [10, 20, 50], objets: [1, 2, 3], totalMin: 4 },
  3: { billets: [20, 50], objets: [2, 3], totalMin: 11 },
};

// Visage du client (noms de dessins des enfants, components/Dessin.jsx).
export const CLIENTS = ['enfant-1', 'enfant-2', 'enfant-3', 'enfant-4', 'enfant-5'];

// Achat du client pour un billet donné : total strictement inférieur au billet (il y a toujours de la monnaie).
function achatPourBillet(objets, billet, regle, al) {
  const possibles = objets.filter((o) => o.prix < billet);
  const nombre = choisir(regle.objets, al);
  for (let essai = 0; essai < 50; essai += 1) {
    const achat = tirer(possibles, nombre, al);
    const total = somme(achat.map((a) => a.prix));
    if (achat.length === nombre && total < billet && total >= regle.totalMin) return achat;
  }
  for (const n of [nombre, ...regle.objets]) {
    const achat = achatPremier(possibles, n, regle.totalMin, billet - 1);
    if (achat) return achat;
  }
  return null;
}

export function genererEnonceMonnaie(etalId, niveau = 1, aleatoire = Math.random) {
  const etal = trouverEtal(etalId);
  if (!etal) throw new Error(`Étal inconnu : ${etalId}`);
  const n = niveauValide(niveau);
  const regle = MONNAIE[n];
  const billets = regle.billets.filter((b) => b <= PLAFONDS[n]);
  // Billet tiré d'abord ; repli sur les autres billets si l'étal ne permet aucun achat pour celui-ci.
  const premier = choisir(billets, aleatoire);
  for (const billet of [premier, ...billets.filter((b) => b !== premier)]) {
    const articles = achatPourBillet(etal.objets, billet, regle, aleatoire);
    if (!articles) continue;
    const total = somme(articles.map((a) => a.prix));
    return {
      operation: OPERATION_MONNAIE,
      contexte: 'marche',
      etal: etal.id,
      client: choisir(CLIENTS, aleatoire),
      articles,
      billet,
      total,
      a: billet,
      b: total,
      resultat: billet - total,
      enonce: `${etal.id}:${articles.map((a) => a.id).join('+')}:${billet}`,
      objet: OBJET_ARGENT,
    };
  }
  throw new Error(`Étal ${etalId} : achat introuvable (niveau ${n})`);
}

export function genererSerieMonnaie(etalId, niveau = 1, aleatoire = Math.random, taille = TAILLE_SERIE) {
  return serieSansDoublon(() => genererEnonceMonnaie(etalId, niveau, aleatoire), taille);
}

// La monnaie rendue est juste quand sa somme égale billet − total, quelle que soit la combinaison.
export const monnaieJuste = (valeurs, exercice) =>
  Array.isArray(valeurs) && valeurs.every((v) => VALEURS_ARGENT.includes(v)) && totalPlateau(valeurs) === exercice.resultat;

// Exemple de combinaison juste (correction) : la plus courte, des plus grandes valeurs aux plus petites.
export function exempleMonnaie(montant) {
  const valeurs = [];
  let reste = montant;
  for (const v of [...VALEURS_ARGENT].sort((x, y) => y - x)) {
    while (reste >= v) {
      valeurs.push(v);
      reste -= v;
    }
  }
  return valeurs;
}

// Série du jeu du marché de l'opération (`addition` : paniers à payer ; `soustraction` : monnaie à rendre).
export function genererSerieJeuMarche(operationId, etalId, niveau = 1, aleatoire = Math.random) {
  if (operationId === OPERATION_MONNAIE) return genererSerieMonnaie(etalId, niveau, aleatoire);
  if (operationId === OPERATION_MARCHE) return genererSerieMarche(etalId, niveau, aleatoire);
  throw new Error(`Marché indisponible pour : ${operationId}`);
}
