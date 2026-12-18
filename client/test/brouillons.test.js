// Dettes résorbées : énoncé conservé après « Réessayer » (brouillons), part reprise en division,
// partie de boutique reprise au retour (enregistrée par série, jamais par réponse).
import { describe, expect, it } from 'vitest';
import {
  destinatairesValides,
  donnerPart,
  genererEnonceBoutique,
  genererSerieBoutique,
  plateauValide,
  recusParValeur,
  reprendrePart,
} from '../src/logique/boutique.js';
import { PLATEAU_VIDE, plateauDizainesValide } from '../src/logique/dizaines.js';
import { partieValide } from '../src/logique/parties.js';
import { cleParties, ecrirePartie, effacerPartie, lirePartie } from '../src/services/parties.js';

describe('Brouillon de la boutique', () => {
  it('plateau : valeurs d’argent connues, sinon vide', () => {
    expect(plateauValide([1, 2, 50])).toEqual([1, 2, 50]);
    expect(plateauValide([3])).toEqual([]);
    expect(plateauValide(null)).toEqual([]);
    expect(plateauValide('1')).toEqual([]);
  });

  it('partage : un enfant existant ou null par part, sinon partage vide', () => {
    const exercice = { parts: [2, 2, 2, 2], enfants: 2 };
    expect(destinatairesValides([0, 1, null, 0], exercice)).toEqual([0, 1, null, 0]);
    expect(destinatairesValides([0, 2, null, 0], exercice)).toEqual([null, null, null, null]);
    expect(destinatairesValides([0], exercice)).toEqual([null, null, null, null]);
    expect(destinatairesValides(undefined, exercice)).toEqual([null, null, null, null]);
  });

  it('donner puis reprendre une part : retour au tas, sans toucher aux autres', () => {
    let d = [null, null, null];
    d = donnerPart(d, 0, 1);
    d = donnerPart(d, 2, 1);
    expect(donnerPart(d, 0, 0)).toBe(d); // une part déjà donnée reste où elle est
    expect(d).toEqual([1, null, 1]);
    d = reprendrePart(d, 1);
    expect(d).toEqual([1, null, null]);
    expect(reprendrePart(d, 0)).toBe(d); // rien à reprendre
    expect(reprendrePart(reprendrePart(d, 1), 1)).toEqual([null, null, null]);
  });

  it('parts de valeurs différentes : l’enfant choisit la valeur reprise (la dernière reçue de cette valeur)', () => {
    const parts = [5, 2, 5, 2];
    const d = [0, 0, 0, 1];
    expect(recusParValeur(d, parts, 0)).toEqual([
      { valeur: 5, indices: [0, 2] },
      { valeur: 2, indices: [1] },
    ]);
    expect(recusParValeur(d, parts, 1)).toEqual([{ valeur: 2, indices: [3] }]);
    expect(reprendrePart(d, 0, { valeur: 2, parts })).toEqual([0, null, 0, 1]);
    expect(reprendrePart(d, 0, { valeur: 5, parts })).toEqual([0, 0, null, 1]);
    expect(reprendrePart(d, 1, { valeur: 5, parts })).toBe(d); // l'enfant 2 n'a reçu aucun billet de 5 €
    expect(reprendrePart(d, 0)).toEqual([0, 0, null, 1]); // sans choix : la dernière reçue
  });
});

describe('Brouillon des dizaines', () => {
  it('plateau de 0 à 9 barres et cubes, sinon vide', () => {
    expect(plateauDizainesValide({ dizaines: 3, unites: 9 })).toEqual({ dizaines: 3, unites: 9 });
    expect(plateauDizainesValide({ dizaines: 10, unites: 0 })).toBe(PLATEAU_VIDE);
    expect(plateauDizainesValide(null)).toBe(PLATEAU_VIDE);
  });
});

describe('Partie de boutique reprise', () => {
  const serie = genererSerieBoutique('addition', 1, () => 0.3);
  const partie = { niveau: 1, serie, index: 2, premiers: [true, false], brouillon: [5] };
  const contexte = { operation: 'addition', niveau: 1 };

  it('même opération et même niveau : reprise telle quelle', () => {
    expect(partieValide(JSON.parse(JSON.stringify(partie)), contexte)).toEqual(partie);
    // Calcul en cours déjà répondu (avant « Suivant ») : son premier essai reste compté.
    expect(partieValide({ ...partie, premiers: [true, false, true] }, contexte).premiers).toEqual([true, false, true]);
  });

  it('autre niveau, autre opération, série terminée ou illisible : nouvelle série', () => {
    expect(partieValide(partie, { operation: 'addition', niveau: 2 })).toBeNull();
    expect(partieValide(partie, { operation: 'soustraction', niveau: 1 })).toBeNull();
    expect(partieValide({ ...partie, index: serie.length }, contexte)).toBeNull();
    expect(partieValide({ ...partie, premiers: [true, 'oui'] }, contexte)).toBeNull();
    expect(partieValide({ ...partie, premiers: [true, true, true, true] }, contexte)).toBeNull();
    expect(partieValide({ ...partie, serie: [{ operation: 'addition' }] }, contexte)).toBeNull();
    expect(partieValide(null, contexte)).toBeNull();
    expect(partieValide('x', contexte)).toBeNull();
  });

  it('énoncés de la boutique conservés en JSON (division comprise)', () => {
    const division = genererEnonceBoutique('division', 3, () => 0.7);
    expect(JSON.parse(JSON.stringify(division))).toEqual(division);
  });

  it('stockage local par jeu ; illisible → aucune partie', () => {
    ecrirePartie('boutique-addition', partie);
    ecrirePartie('boutique-division', { niveau: 1 });
    expect(lirePartie('boutique-addition')).toEqual(partie);
    effacerPartie('boutique-addition');
    expect(lirePartie('boutique-addition')).toBeNull();
    expect(lirePartie('boutique-division')).toEqual({ niveau: 1 });
    localStorage.setItem(cleParties(), '[');
    expect(lirePartie('boutique-division')).toBeNull();
  });

  it('parties rangées par profil (story #282) : chaque profil a les siennes, sans profil = appareil', () => {
    const lou = '0b5f0e2c-8a5d-4c3e-9f1a-2b3c4d5e6f70';
    const sam = '7c1e2d3f-4a5b-4c6d-8e7f-90a1b2c3d4e5';
    ecrirePartie('calcul-addition', partie, lou);
    expect(lirePartie('calcul-addition', sam)).toBeNull();
    expect(lirePartie('calcul-addition', null)).toBeNull();
    expect(lirePartie('calcul-addition', lou)).toEqual(partie);
    expect(cleParties(lou)).toBe(`maths-en-jouant.parties.${lou}`);
    expect(cleParties(null)).toBe('maths-en-jouant.parties');
    effacerPartie('calcul-addition', sam);
    expect(lirePartie('calcul-addition', lou)).toEqual(partie);
  });
});
