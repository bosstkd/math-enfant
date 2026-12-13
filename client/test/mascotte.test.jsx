import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import Feedback from '../src/components/Feedback.jsx';
import Mascotte, { HUMEURS } from '../src/components/Mascotte.jsx';
import { PRESENTATION_BOUTIQUE } from '../src/pages/Boutique.jsx';
import { PRESENTATION_DIZAINES } from '../src/pages/Dizaines.jsx';
import { CLE_PRESENTATIONS } from '../src/services/presentations.js';
import { rendreApp } from './rendu.jsx';

const exercice = { operation: 'addition', a: 2, b: 3, resultat: 5, enonce: '2 + 3 = ?', propositions: [4, 5, 6] };

describe('États animés de Pilou', () => {
  it('quatre humeurs, aucune triste ou fâchée ; humeur inconnue → neutre', () => {
    expect(HUMEURS).toEqual(['neutre', 'presente', 'joie', 'encourage']);
    render(<Mascotte message="Coucou" humeur="triste" />);
    expect(screen.getByTestId('mascotte').dataset.humeur).toBe('neutre');
  });

  it.each(HUMEURS)('%s : classe d’animation dédiée', (humeur) => {
    render(<Mascotte message="Coucou" humeur={humeur} />);
    expect(screen.getByTestId('mascotte')).toHaveClass(`mascotte--${humeur}`);
  });

  it('bonne réponse : joie ; réponse à revoir : encouragement (pendant l’indice et avec la solution)', async () => {
    const utilisateur = userEvent.setup();
    const { unmount } = render(<Feedback exercice={exercice} correcte />);
    expect(screen.getByTestId('mascotte').dataset.humeur).toBe('joie');
    unmount();
    render(<Feedback exercice={exercice} correcte={false} />);
    expect(screen.getByTestId('mascotte').dataset.humeur).toBe('encourage');
    await utilisateur.click(screen.getByRole('button', { name: 'Solution' }));
    expect(screen.getByTestId('mascotte').dataset.humeur).toBe('encourage');
  });
});

describe('Présentation des jeux par Pilou', () => {
  it.each([
    ['Petite boutique', '/operation/addition/boutique', 'boutique', PRESENTATION_BOUTIQUE],
    ['Dizaines et unités', '/dizaines', 'dizaines', PRESENTATION_DIZAINES],
  ])('%s : présenté à la première ouverture, puis à la demande', async (_nom, chemin, jeu, message) => {
    const utilisateur = userEvent.setup();
    const premiere = rendreApp(chemin);
    const presentation = screen.getByTestId('presentation');
    expect(presentation).toHaveTextContent(message);
    expect(presentation.querySelector('[data-humeur]').dataset.humeur).toBe('presente');
    expect(JSON.parse(localStorage.getItem(CLE_PRESENTATIONS))[jeu]).toBe(true);
    await utilisateur.click(screen.getByRole('button', { name: 'C’est parti !' }));
    expect(screen.queryByTestId('presentation')).toBeNull();
    premiere.unmount();

    // Deuxième ouverture : le jeu commence directement, la présentation reste disponible.
    rendreApp(chemin);
    expect(screen.queryByTestId('presentation')).toBeNull();
    await utilisateur.click(screen.getByRole('button', { name: /Présentation/ }));
    expect(screen.getByTestId('presentation')).toHaveTextContent(message);
  });

  it('message d’une seule phrase courte', () => {
    for (const m of [PRESENTATION_BOUTIQUE, PRESENTATION_DIZAINES]) {
      expect(m.split(/[.!?]/).filter((p) => p.trim()).length).toBe(1);
      expect(m.length).toBeLessThanOrEqual(90);
    }
  });
});
