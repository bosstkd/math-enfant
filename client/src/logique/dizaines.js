import { niveauValide } from './progression.js';

// Jeu « Dizaines et unités » (logique pure, sans React) : construire et lire des nombres de 10 à 99
// avec des barres de dix et des cubes.
// Trois modes :
// - « composer » : un nombre est affiché, l'enfant pose barres et cubes sur le plateau ;
// - « lire » : un assemblage est affiché, l'enfant choisit le nombre parmi 3 propositions ;
// - « decomposer » : un nombre est affiché, l'enfant indique le nombre de dizaines et d'unités.
// Chaque réponse est un nombre (10 × dizaines + unités) comparé à `resultat` par <Exercice>.

export const ID_DIZAINES = 'dizaines';
export const MODES_DIZAINES = ['composer', 'lire', 'decomposer'];

// Mode retenu (dernier mode touché, relu au retour) : un des MODES_DIZAINES, sinon le premier (« Composer »).
export const modeDizainesValide = (valeur) => (MODES_DIZAINES.includes(valeur) ? valeur : MODES_DIZAINES[0]);
export const MAX_PAR_SORTE = 9; // le plateau contient au plus 9 barres et 9 cubes

// Nombres proposés selon le niveau (#168) : 10–50 au niveau 1, 10–99 ensuite.
export const BORNES_DIZAINES = { 1: [10, 50], 2: [10, 99], 3: [10, 99] };
export const bornesDizaines = (niveau) => BORNES_DIZAINES[niveauValide(niveau)];

export const TAILLE_SERIE_DIZAINES = 5;
export const NOMBRE_PROPOSITIONS_DIZAINES = 3;

const entier = (min, max, aleatoire) => min + Math.min(max - min, Math.floor(aleatoire() * (max - min + 1)));

function melanger(liste, aleatoire) {
  const copie = [...liste];
  for (let i = copie.length - 1; i > 0; i -= 1) {
    const j = entier(0, i, aleatoire);
    [copie[i], copie[j]] = [copie[j], copie[i]];
  }
  return copie;
}

// { dizaines, unites } d'un nombre de 0 à 99.
export const decomposer = (nombre) => ({ dizaines: Math.floor(nombre / 10), unites: nombre % 10 });
// Nombre représenté par un assemblage.
export const valeurAssemblage = ({ dizaines = 0, unites = 0 }) => 10 * dizaines + unites;

// Ajoute une barre (`'dizaines'`) ou un cube (`'unites'`) au plateau, sans dépasser 9 de chaque sorte.
export function poser(plateau, sorte) {
  if (plateau[sorte] >= MAX_PAR_SORTE) return plateau;
  return { ...plateau, [sorte]: plateau[sorte] + 1 };
}
// Retire une barre ou un cube du plateau (jamais en dessous de 0).
export function retirer(plateau, sorte) {
  if (plateau[sorte] <= 0) return plateau;
  return { ...plateau, [sorte]: plateau[sorte] - 1 };
}
export const PLATEAU_VIDE = { dizaines: 0, unites: 0 };

// Mode « lire » : le bon nombre et deux voisins trompeurs (chiffres inversés, une dizaine ou une unité d'écart),
// distincts et dans les bornes du niveau, mélangés.
export function propositionsDizaines(nombre, niveau, aleatoire = Math.random) {
  const [min, max] = bornesDizaines(niveau);
  const { dizaines, unites } = decomposer(nombre);
  const dansBornes = (v) => v >= min && v <= max && v !== nombre;
  const proches = [10 * unites + dizaines, nombre + 10, nombre - 10, nombre + 1, nombre - 1].filter(dansBornes);
  const secours = [nombre + 2, nombre - 2, nombre + 20, nombre - 20, nombre + 3, nombre - 3].filter(dansBornes);
  const candidats = [...new Set([...melanger(proches, aleatoire), ...secours])];
  return melanger([nombre, ...candidats.slice(0, NOMBRE_PROPOSITIONS_DIZAINES - 1)], aleatoire);
}

// Un énoncé : { operation: 'dizaines', mode, nombre, dizaines, unites, resultat, propositions? }.
export function genererEnonceDizaines(mode, niveau = 1, aleatoire = Math.random) {
  if (!MODES_DIZAINES.includes(mode)) throw new Error(`Mode inconnu : ${mode}`);
  const [min, max] = bornesDizaines(niveau);
  const nombre = entier(min, max, aleatoire);
  const exercice = { operation: ID_DIZAINES, mode, nombre, ...decomposer(nombre), resultat: nombre };
  if (mode === 'lire') exercice.propositions = propositionsDizaines(nombre, niveau, aleatoire);
  return exercice;
}

// Série de 5 énoncés d'un même mode, sans nombre répété.
export function genererSerieDizaines(mode, niveau = 1, aleatoire = Math.random, taille = TAILLE_SERIE_DIZAINES) {
  const serie = [];
  for (let essais = 0; serie.length < taille; essais += 1) {
    const e = genererEnonceDizaines(mode, niveau, aleatoire);
    if (essais < 100 && serie.some((x) => x.nombre === e.nombre)) continue;
    serie.push(e);
  }
  return serie;
}

// Consignes de Pilou, par mode (une phrase).
export const MESSAGES_DIZAINES = {
  composer: 'Construis ce nombre !',
  lire: 'Quel est ce nombre ?',
  decomposer: 'Combien de dizaines et d’unités ?',
};
export const LIBELLES_MODES = { composer: 'Composer', lire: 'Lire', decomposer: 'Décomposer' };
// Noms de dessins SVG (components/Dessin.jsx).
export const ICONES_MODES = { composer: 'briques', lire: 'regard', decomposer: 'ciseaux' };

// La carte du jeu est proposée dès que l'addition ou la soustraction est activée par le parent.
export const OPERATIONS_DIZAINES = ['addition', 'soustraction'];
export const proposeDizaines = (actives = []) => OPERATIONS_DIZAINES.some((op) => actives.includes(op));

// Brouillon du plateau / des compteurs (conservé après « Réessayer ») : illisible → plateau vide.
export function plateauDizainesValide(plateau) {
  const ok = (n) => Number.isInteger(n) && n >= 0 && n <= MAX_PAR_SORTE;
  return plateau && ok(plateau.dizaines) && ok(plateau.unites) ? plateau : PLATEAU_VIDE;
}
