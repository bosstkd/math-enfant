import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import Feedback from '../src/components/Feedback.jsx';
import { MESSAGES_BRAVO, MESSAGES_ENCOURAGEMENT } from '../src/logique/feedback.js';
import { estNegatif } from './motsNegatifs.js';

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

  it('réponse à revoir : message bienveillant, objets à compter, et le résultat reste caché', () => {
    const { container } = render(<Feedback exercice={addition} correcte={false} aleatoire={() => 0} />);
    expect(within(screen.getByTestId('mascotte')).getByText(MESSAGES_ENCOURAGEMENT[0])).toBeInTheDocument();
    const illustration = screen.getByRole('img', { name: '3 et encore 4 : compte tout !' });
    const groupes = within(illustration).getAllByTestId('groupe');
    expect(groupes.map((g) => g.children.length)).toEqual([3, 4]);
    expect(illustration.textContent).toContain('🍎');
    expect(illustration.textContent).toContain('+');
    expect(screen.getByText('3 et encore 4 : compte tout !')).toBeInTheDocument();
    expect(screen.getByTestId('solution')).toHaveTextContent('3 + 4 = ?');
    // Le résultat (7) n'apparaît nulle part avant que l'enfant demande la solution.
    expect(container.textContent).not.toContain('7');
    expect(screen.queryByRole('button', { name: 'Suivant' })).toBeNull();
  });

  it('« Solution » révèle le résultat et l’explication complète, puis « Suivant »', async () => {
    const onSuivant = vi.fn();
    render(<Feedback exercice={addition} correcte={false} onSuivant={onSuivant} />);
    await userEvent.click(screen.getByRole('button', { name: 'Solution' }));
    expect(screen.getByTestId('solution')).toHaveTextContent('3 + 4 = 7');
    expect(screen.getByText('3 et encore 4, on compte tout : 7.')).toBeInTheDocument();
    expect(screen.getByRole('img', { name: '3 + 4 = 7' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Réessayer' })).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: 'Suivant' }));
    expect(onSuivant).toHaveBeenCalledOnce();
  });

  it('gros calculs : dizaines regroupées en paquets de 10', () => {
    const ex = { operation: 'addition', a: 23, b: 15, resultat: 38 };
    const { container } = render(<Feedback exercice={ex} correcte={false} />);
    const paquets = [...container.querySelectorAll('.illustration__paquet')];
    expect(paquets).toHaveLength(3);
    expect(paquets.every((p) => p.dataset.valeur === '10' && p.textContent === '🍎10')).toBe(true);
    expect(container.querySelectorAll('.illustration__objet')).toHaveLength(3 + 5);
  });

  it('division niveau 3 : un paquet par groupe au lieu de 50 objets', () => {
    const ex = { operation: 'division', a: 50, b: 5, resultat: 10 };
    const { container } = render(<Feedback exercice={ex} correcte={false} />);
    expect(container.querySelectorAll('.illustration__objet')).toHaveLength(0);
    expect(container.querySelectorAll('.illustration__paquet')).toHaveLength(5);
  });

  it('soustraction : les objets enlevés sont barrés', () => {
    const ex = { operation: 'soustraction', a: 9, b: 4, resultat: 5 };
    const { container } = render(<Feedback exercice={ex} correcte={false} />);
    expect(container.querySelectorAll('.illustration__objet')).toHaveLength(9);
    expect(container.querySelectorAll('.illustration__objet--enleve')).toHaveLength(4);
  });

  it('réponse à revoir : on peut réessayer sans avoir vu le résultat', async () => {
    const onReessayer = vi.fn();
    render(<Feedback exercice={addition} correcte={false} onReessayer={onReessayer} />);
    await userEvent.click(screen.getByRole('button', { name: 'Réessayer' }));
    expect(onReessayer).toHaveBeenCalledOnce();
  });

  it('aucun mot négatif affiché, quel que soit le message tiré', () => {
    for (let i = 0; i < MESSAGES_ENCOURAGEMENT.length; i += 1) {
      for (const correcte of [true, false]) {
        const { container, unmount } = render(
          <Feedback exercice={addition} correcte={correcte} aleatoire={() => i / MESSAGES_ENCOURAGEMENT.length} />,
        );
        expect(estNegatif(container.textContent)).toBe(false);
        unmount();
      }
    }
  });
});
