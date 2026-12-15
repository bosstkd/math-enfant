// Jeu « Le marché » (espace Addition) : payer un panier de 2 ou 3 objets d'un étal avec l'argent pour jouer.
// Logique pure, sans React ; `aleatoire` injectable. Mêmes règles de montant que la petite boutique
// (`panierAddition` : nombre d'objets, plafond 20 € au niveau 1 puis 100 €, total minimal) et même porte-monnaie.
// La progression est celle de la notion « addition » (aucune règle de niveau ni de notion ici).

import { TAILLE_SERIE } from './generateur.js';
import { OBJET_ARGENT, panierAddition } from './boutique.js';
import { niveauValide } from './progression.js';
import { trouverEtal } from '../data/marche.js';

// Le marché n'est proposé que dans l'espace Addition (et seulement si le parent l'a activée).
export const OPERATION_MARCHE = 'addition';
export const proposeMarche = (operationId) => operationId === OPERATION_MARCHE;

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
  const serie = [];
  const vus = new Set();
  for (let essais = 1; serie.length < taille; essais += 1) {
    const enonce = genererEnonceMarche(etalId, niveau, aleatoire);
    if (vus.has(enonce.enonce) && essais < taille * 20) continue;
    vus.add(enonce.enonce);
    serie.push(enonce);
  }
  return serie;
}
