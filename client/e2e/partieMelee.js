// Partie de « Petite boutique » (division) dont le premier partage mêle des parts de valeurs différentes
// (ex. billets de 5 € et pièces de 2 €). Le générateur n'en produit pas (une seule valeur par partage) : cette partie
// est écrite dans le stockage local (clé `boutique-division`, comme une partie quittée) pour que le test navigateur
// exerce la reprise d'une part de valeur choisie. Construite à partir du vrai générateur (série, propositions,
// partages possibles), jamais codée en dur.
import { OBJET_ARGENT, PARTS_MAX, VALEURS_ARGENT, genererSerieBoutique, partagesDivision } from '../src/logique/boutique.js';
import { propositions } from '../src/logique/generateur.js';

export const CLE_PARTIE_BOUTIQUE = 'boutique-division';

// Décomposition de `montant` en pièces et billets, des plus grands aux plus petits.
export function decomposition(montant) {
  const parts = [];
  let reste = montant;
  for (const v of [...VALEURS_ARGENT].sort((a, b) => b - a)) {
    while (reste >= v) {
      parts.push(v);
      reste -= v;
    }
  }
  return parts;
}

// Premier partage du niveau dont la part de chaque enfant mêle au moins deux valeurs, dont une en double.
export function partageMele(niveau = 1) {
  for (const { enfants, chacun } of partagesDivision(niveau)) {
    const parts = decomposition(chacun);
    const valeurs = new Set(parts);
    if (valeurs.size >= 2 && valeurs.size < parts.length && parts.length * enfants <= PARTS_MAX) return { enfants, chacun, parts };
  }
  throw new Error(`Aucun partage à valeurs mêlées au niveau ${niveau}`);
}

/** Partie `{ niveau, serie, index, premiers, brouillon }` : 1er partage à valeurs mêlées, puis la série générée. */
export function partieValeursMelees(niveau = 1, aleatoire = Math.random) {
  const serie = genererSerieBoutique('division', niveau, aleatoire);
  const { enfants, chacun, parts } = partageMele(niveau);
  const total = enfants * chacun;
  serie[0] = {
    ...serie[0],
    nature: 'argent',
    article: null,
    unite: '€',
    parts: Array.from({ length: enfants }, () => parts).flat(),
    enfants,
    a: total,
    b: enfants,
    resultat: chacun,
    propositions: propositions(chacun, aleatoire),
    enonce: `argent:${total}/${enfants}`,
    objet: OBJET_ARGENT,
  };
  return { niveau, serie, index: 0, premiers: [], brouillon: null };
}
