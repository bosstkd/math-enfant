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
    expect(illustration.querySelectorAll('svg[data-dessin="pomme"]')).toHaveLength(7);
    expect(illustration.textContent).toContain('+');
    expect(screen.getByText('3 et encore 4 : compte tout !')).toBeInTheDocument();
    expect(screen.getByTestId('solution')).toHaveTextContent('3 + 4 = ?');
    // Le résultat (7) n'apparaît nulle part avant que l'enfant demande la solution.
    expect(container.textContent).not.toContain('7');
    expect(screen.queryByRole('button', { name: 'Suivant' })).toBeNull();
  });

  it('division : l’indice montre les objets à partager (un seul tas), les groupes faits seulement avec la solution', async () => {
    render(<Feedback exercice={{ operation: 'division', a: 12, b: 3, resultat: 4 }} correcte={false} aleatoire={() => 0} />);
    const indice = screen.getByRole('img', { name: 'Partage 12 en 3 groupes pareils !' });
    const tas = within(indice).getAllByTestId('groupe');
    expect(tas).toHaveLength(1);
    // 12 = un paquet de 10 + 2 bonbons : aucun groupe de 4 à compter
    expect(tas[0].querySelectorAll('.illustration__paquet[data-valeur="10"]')).toHaveLength(1);
    expect(tas[0].querySelectorAll('.illustration__objet')).toHaveLength(2);
    await userEvent.click(screen.getByRole('button', { name: 'Solution' }));
    const solution = screen.getByRole('img', { name: '12 ÷ 3 = 4' });
    const groupes = within(solution).getAllByTestId('groupe');
    expect(groupes.map((g) => g.children.length)).toEqual([4, 4, 4]);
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
    expect(paquets.every((p) => p.dataset.valeur === '10' && p.textContent === '10' && p.querySelector('svg[data-dessin="pomme"]'))).toBe(true);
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

describe('Correction avec retenue (barres et cubes)', () => {
  const retenueAdd = { operation: 'addition', a: 38, b: 25, resultat: 63 };
  const retenueSous = { operation: 'soustraction', a: 52, b: 17, resultat: 35 };

  it('addition avec retenue : les deux nombres en barres et cubes, puis 10 cubes regroupés en une barre', () => {
    const { container } = render(<Feedback exercice={retenueAdd} correcte={false} aleatoire={() => 0} />);
    expect(screen.queryByTestId('illustration')).toBeNull();
    const scene = screen.getByRole('img', { name: 'Dix cubes font une barre de dix : regroupe-les !' });
    expect(scene).toHaveAttribute('data-type', 'regroupement');
    const nombres = within(scene).getAllByTestId('assemblage');
    expect(nombres.map((n) => [within(n).queryAllByTestId('barre').length, within(n).queryAllByTestId('cube').length])).toEqual([
      [3, 8],
      [2, 5],
    ]);
    const regroupement = within(scene).getByTestId('regroupement');
    expect(within(regroupement).getAllByTestId('cube')).toHaveLength(10);
    expect(within(regroupement).getAllByTestId('barre')).toHaveLength(1);
    // Message encourageant, phrase courte, résultat caché pendant l'indice.
    expect(within(screen.getByTestId('mascotte')).getByText(MESSAGES_ENCOURAGEMENT[0])).toBeInTheDocument();
    expect(container.textContent).not.toContain('63');
    expect(estNegatif(container.textContent)).toBe(false);
  });

  it('soustraction avec retenue : une barre se transforme en 10 cubes avant le retrait', async () => {
    const { container } = render(<Feedback exercice={retenueSous} correcte={false} />);
    const scene = screen.getByRole('img', { name: 'Échange une barre contre dix cubes, puis enlève !' });
    expect(scene).toHaveAttribute('data-type', 'echange');
    const echange = within(scene).getByTestId('echange');
    expect(echange.querySelector('.retenue__barre-echangee')).not.toBeNull();
    expect(within(echange).getAllByTestId('cube')).toHaveLength(10);
    // On enlève 1 barre et 7 cubes (les 2 cubes de départ + 5 des 10 cubes échangés).
    expect(container.querySelectorAll('[data-testid="barre"].retenue__enleve')).toHaveLength(1);
    expect(container.querySelectorAll('[data-testid="cube"].retenue__enleve')).toHaveLength(7);
    expect(container.textContent).not.toContain('35');
    await userEvent.click(screen.getByRole('button', { name: 'Solution' }));
    expect(screen.getByRole('img', { name: '52 − 17 = 35' })).toBeInTheDocument();
    expect(screen.getByText('Une barre devient dix cubes, puis on enlève 17 : il reste 35.')).toBeInTheDocument();
  });

  it('« Revoir » rejoue l’animation (scène remontée)', async () => {
    render(<Feedback exercice={retenueAdd} correcte={false} />);
    const avant = screen.getByTestId('retenue');
    await userEvent.click(screen.getByRole('button', { name: 'Revoir' }));
    const apres = screen.getByTestId('retenue');
    expect(apres).not.toBe(avant);
    expect(apres).toHaveAttribute('data-tour', '1');
  });

  it('« Solution » rejoue l’animation d’elle-même (nouvelle scène, compteur « Revoir » remis à zéro)', async () => {
    render(<Feedback exercice={retenueSous} correcte={false} />);
    await userEvent.click(screen.getByRole('button', { name: 'Revoir' }));
    const indice = screen.getByTestId('retenue');
    expect(indice).toHaveAttribute('data-tour', '1');
    await userEvent.click(screen.getByRole('button', { name: 'Solution' }));
    const solution = screen.getByTestId('retenue');
    expect(solution).not.toBe(indice);
    expect(indice.isConnected).toBe(false);
    expect(solution).toHaveAttribute('data-tour', '0');
    expect(solution).toHaveAccessibleName('52 − 17 = 35');
  });

  it('petite boutique : addition de plusieurs articles avec retenue', () => {
    const ex = { operation: 'addition', contexte: 'boutique', termes: [7, 6, 4], a: 7, b: 6, resultat: 17, objet: 'piece' };
    render(<Feedback exercice={ex} correcte={false} />);
    expect(within(screen.getByTestId('retenue')).getAllByTestId('assemblage')).toHaveLength(3);
  });

  it('sans retenue (32 + 41, 58 − 23) : correction inchangée, sans barres ni « Revoir »', () => {
    for (const ex of [
      { operation: 'addition', a: 32, b: 41, resultat: 73 },
      { operation: 'soustraction', a: 58, b: 23, resultat: 35 },
    ]) {
      const { unmount } = render(<Feedback exercice={ex} correcte={false} />);
      expect(screen.getByTestId('illustration')).toBeInTheDocument();
      expect(screen.queryByTestId('retenue')).toBeNull();
      expect(screen.queryByRole('button', { name: 'Revoir' })).toBeNull();
      unmount();
    }
  });

  it('bonne réponse avec retenue : aucune animation', () => {
    render(<Feedback exercice={retenueAdd} correcte />);
    expect(screen.queryByTestId('retenue')).toBeNull();
  });

  it('aucune minuterie : animation purement CSS', async () => {
    const minuteries = [vi.spyOn(globalThis, 'setTimeout'), vi.spyOn(globalThis, 'setInterval')];
    render(<Feedback exercice={retenueSous} correcte={false} />);
    for (const m of minuteries) {
      expect(m).not.toHaveBeenCalled();
      m.mockRestore();
    }
  });
});
