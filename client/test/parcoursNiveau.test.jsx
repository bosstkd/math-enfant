import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { MESSAGES_FIN } from '../src/logique/progression.js';
import { CLE_NIVEAUX, obtenirProfil } from '../src/services/progression.js';
import { MOTS_NEGATIFS } from './motsNegatifs.js';
import { rendreApp } from './rendu.jsx';

const reponses = () => within(screen.getByRole('group', { name: 'Réponses' })).getAllByRole('button');
const calcul = () => {
  const [a, b] = screen.getByTestId('enonce').textContent.match(/\d+/g).map(Number);
  return { a, b, resultat: a + b };
};

// Joue une série d'additions : `bonnes` calculs réussis du premier coup, les autres à revoir.
async function jouerSerie(utilisateur, bonnes) {
  for (let i = 0; i < 5; i += 1) {
    const { resultat } = calcul();
    const bouton = reponses().find((b) => (Number(b.textContent) === resultat) === i < bonnes);
    await utilisateur.click(bouton);
    if (i >= bonnes) {
      // Réessayer puis trouver ne change pas le bilan (seul le premier essai compte).
      await utilisateur.click(screen.getByRole('button', { name: 'Réessayer' }));
      await utilisateur.click(screen.getByRole('button', { name: String(resultat) }));
    }
    await utilisateur.click(screen.getByRole('button', { name: 'Suivant' }));
  }
}

const niveauAffiche = () => screen.getByRole('img', { name: /^Niveau \d sur 3$/ }).getAttribute('aria-label');

describe('Progression de niveau adaptative', () => {
  it('commence au niveau 1', () => {
    rendreApp('/operation/addition');
    expect(niveauAffiche()).toBe('Niveau 1 sur 3');
  });

  it('4 bonnes réponses sur 5 : niveau suivant débloqué, enregistré, et série plus difficile', async () => {
    const utilisateur = userEvent.setup();
    rendreApp('/operation/addition');
    await jouerSerie(utilisateur, 4);

    expect(screen.getByText(MESSAGES_FIN.monte)).toBeInTheDocument();
    expect(niveauAffiche()).toBe('Niveau 2 sur 3');
    expect(JSON.parse(localStorage.getItem(CLE_NIVEAUX)).addition).toBe(2);
    const put = fetch.mock.calls.find(([, o]) => o?.method === 'PUT');
    expect(put[0]).toBe(`/api/profils/${obtenirProfil()}/progression/addition`);
    expect(JSON.parse(put[1].body)).toEqual({ niveau: 2, serie: { niveau: 1, bonnes: 4, id: expect.any(String), numero: 1, le: expect.any(String) } });

    await utilisateur.click(screen.getByRole('button', { name: 'Continuer' }));
    expect(screen.getByRole('list', { name: 'Calcul 1 sur 5' })).toBeInTheDocument();
    expect(calcul().resultat).toBeGreaterThanOrEqual(10); // bornes du niveau 2 : 10 à 30
  });

  it('5 bonnes réponses au niveau 3 : reste au sommet', async () => {
    localStorage.setItem(CLE_NIVEAUX, JSON.stringify({ addition: 3 }));
    const utilisateur = userEvent.setup();
    rendreApp('/operation/addition');
    await jouerSerie(utilisateur, 5);
    expect(screen.getByText(MESSAGES_FIN.sommet)).toBeInTheDocument();
    expect(niveauAffiche()).toBe('Niveau 3 sur 3');
  });

  it('3 bonnes réponses : même niveau, on rejoue', async () => {
    const utilisateur = userEvent.setup();
    rendreApp('/operation/addition');
    await jouerSerie(utilisateur, 3);
    expect(screen.getByText(MESSAGES_FIN.continue)).toBeInTheDocument();
    expect(niveauAffiche()).toBe('Niveau 1 sur 3');
  });

  it('2 bonnes réponses ou moins : propose de rejouer le même niveau, sans rétrogradation', async () => {
    localStorage.setItem(CLE_NIVEAUX, JSON.stringify({ addition: 2 }));
    const utilisateur = userEvent.setup();
    const { container } = rendreApp('/operation/addition');
    await jouerSerie(utilisateur, 2);
    expect(screen.getByText(MESSAGES_FIN.rejouer)).toBeInTheDocument();
    expect(container.textContent).not.toMatch(MOTS_NEGATIFS);
    expect(niveauAffiche()).toBe('Niveau 2 sur 3');
    expect(JSON.parse(localStorage.getItem(CLE_NIVEAUX)).addition).toBe(2);

    await utilisateur.click(screen.getByRole('button', { name: 'Rejouer' }));
    expect(calcul().resultat).toBeGreaterThanOrEqual(10); // toujours niveau 2
  });

  it('le niveau atteint est retrouvé au retour dans l’application', async () => {
    const utilisateur = userEvent.setup();
    const premier = rendreApp('/operation/addition');
    await jouerSerie(utilisateur, 5);
    const profil = obtenirProfil();
    premier.unmount();

    rendreApp('/operation/addition');
    expect(niveauAffiche()).toBe('Niveau 2 sur 3');
    expect(obtenirProfil()).toBe(profil);
  });

  it('chaque opération a son propre niveau', () => {
    localStorage.setItem(CLE_NIVEAUX, JSON.stringify({ addition: 3 }));
    rendreApp('/operation/division');
    expect(niveauAffiche()).toBe('Niveau 1 sur 3');
  });

  it('niveau enregistré sur le serveur : récupéré à l’ouverture de l’espace', async () => {
    fetch.mockImplementation(() =>
      Promise.resolve(new Response(JSON.stringify({ niveaux: { multiplication: 3 } }), { status: 200 })),
    );
    rendreApp('/operation/multiplication');
    expect(await screen.findByRole('img', { name: 'Niveau 3 sur 3' })).toBeInTheDocument();
    expect(fetch.mock.calls[0][0]).toBe(`/api/profils/${obtenirProfil()}/progression`);
  });
});

describe('Tableau de progression après une série', () => {
  async function jouerPuisVoir(bonnes) {
    const utilisateur = userEvent.setup();
    const espace = rendreApp('/operation/addition');
    await jouerSerie(utilisateur, bonnes);
    espace.unmount();
    rendreApp('/progression');
    const ligne = screen.getByTestId('progres-addition');
    return {
      etoiles: within(ligne).getByRole('img').getAttribute('aria-label'),
      etat: ligne.querySelector('.notion').dataset.etat,
    };
  }

  it('4 sur 5 : niveau 2 et notion acquise', async () => {
    expect(await jouerPuisVoir(4)).toEqual({ etoiles: 'Niveau 2 sur 3', etat: 'acquise' });
  });

  it('3 sur 5 : niveau 1 et notion à revoir', async () => {
    expect(await jouerPuisVoir(3)).toEqual({ etoiles: 'Niveau 1 sur 3', etat: 'a-revoir' });
  });
});
