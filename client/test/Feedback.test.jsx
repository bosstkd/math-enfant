import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import Feedback from '../src/components/Feedback.jsx';
import { MESSAGES_BRAVO, MESSAGES_ENCOURAGEMENT } from '../src/logique/feedback.js';
import { MOTS_NEGATIFS } from './motsNegatifs.js';

const addition = { operation: 'addition', a: 3, b: 4, resultat: 7, enonce: '3 + 4 = ?', propositions: [6, 7, 8] };

describe('Composant Feedback', () => {
  it('bonne réponse : message positif de Pilou, sans illustration, bouton Suivant seul', async () => {
    const onSuivant = vi.fn();
    render(<Feedback exercice={addition} correcte aleatoire={() => 0} onSuivant={onSuivant} />);
    const mascotte = screen.getByTestId('mascotte');
    expect(within(mascotte).getByText(MESSAGES_BRAVO[0])).toBeInTheDocument();
    expect(screen.queryByTestId('illustration')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Réessayer' })).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: 'Suivant' }));
    expect(onSuivant).toHaveBeenCalledOnce();
  });

  it('réponse à revoir : message bienveillant et objets à compter', () => {
    render(<Feedback exercice={addition} correcte={false} aleatoire={() => 0} />);
    expect(within(screen.getByTestId('mascotte')).getByText(MESSAGES_ENCOURAGEMENT[0])).toBeInTheDocument();
    const illustration = screen.getByRole('img', { name: '3 + 4 = 7' });
    const groupes = within(illustration).getAllByTestId('groupe');
    expect(groupes.map((g) => g.children.length)).toEqual([3, 4]);
    expect(illustration.textContent).toContain('🍎');
    expect(illustration.textContent).toContain('+');
    expect(screen.getByText('3 et encore 4, on compte tout : 7.')).toBeInTheDocument();
    expect(screen.getByTestId('solution')).toHaveTextContent('3 + 4 = 7');
  });

  it('soustraction : les objets enlevés sont barrés', () => {
    const ex = { operation: 'soustraction', a: 9, b: 4, resultat: 5 };
    const { container } = render(<Feedback exercice={ex} correcte={false} />);
    expect(container.querySelectorAll('.illustration__objet')).toHaveLength(9);
    expect(container.querySelectorAll('.illustration__objet--enleve')).toHaveLength(4);
  });

  it('réponse à revoir : on peut réessayer ou passer au suivant', async () => {
    const onReessayer = vi.fn();
    const onSuivant = vi.fn();
    render(<Feedback exercice={addition} correcte={false} onReessayer={onReessayer} onSuivant={onSuivant} />);
    await userEvent.click(screen.getByRole('button', { name: 'Réessayer' }));
    await userEvent.click(screen.getByRole('button', { name: 'Suivant' }));
    expect(onReessayer).toHaveBeenCalledOnce();
    expect(onSuivant).toHaveBeenCalledOnce();
  });

  it('aucun mot négatif affiché, quel que soit le message tiré', () => {
    for (let i = 0; i < MESSAGES_ENCOURAGEMENT.length; i += 1) {
      for (const correcte of [true, false]) {
        const { container, unmount } = render(
          <Feedback exercice={addition} correcte={correcte} aleatoire={() => i / MESSAGES_ENCOURAGEMENT.length} />,
        );
        expect(container.textContent).not.toMatch(MOTS_NEGATIFS);
        unmount();
      }
    }
  });
});
