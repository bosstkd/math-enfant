import { decomposer } from './dizaines.js';

// Retenue (logique pure, sans React) : détecte les additions et soustractions « avec retenue »
// et décrit la scène animée de la correction (barres de dix et cubes du jeu « Dizaines et unités »).
// - addition : les unités dépassent 9 → 10 cubes se regroupent en une barre (« regroupement ») ;
// - soustraction : trop peu d'unités pour enlever → une barre s'échange contre 10 cubes (« échange »).

export const DIZAINE = 10;

// Vrai si le calcul { operation, a, b, termes? } demande une retenue (aucune pour × et ÷).
export function avecRetenue({ operation, a, b, termes }) {
  if (operation === 'addition') {
    return (termes ?? [a, b]).reduce((s, n) => s + (n % DIZAINE), 0) >= DIZAINE;
  }
  if (operation === 'soustraction') return a >= b && a % DIZAINE < b % DIZAINE;
  return false;
}

// Scène de la correction, ou null sans retenue (correction inchangée).
// regroupement : { type, termes: [{dizaines, unites}], dizaines (barres déjà là), paquets (groupes de 10 cubes), unites (cubes restants) }
// échange : { type, depart: {dizaines, unites} (premier nombre), enleve: {dizaines, unites} (second nombre) }
export function sceneRetenue(exercice) {
  if (!avecRetenue(exercice)) return null;
  if (exercice.operation === 'addition') {
    const termes = (exercice.termes ?? [exercice.a, exercice.b]).map(decomposer);
    const unites = termes.reduce((s, t) => s + t.unites, 0);
    return {
      type: 'regroupement',
      termes,
      dizaines: termes.reduce((s, t) => s + t.dizaines, 0),
      paquets: Math.floor(unites / DIZAINE),
      unites: unites % DIZAINE,
    };
  }
  return { type: 'echange', depart: decomposer(exercice.a), enleve: decomposer(exercice.b) };
}
