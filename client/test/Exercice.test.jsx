import { act, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import Exercice, { MESSAGE_FIN } from '../src/components/Exercice.jsx';
import { OPERATIONS, trouverOperation } from '../src/data/operations.js';
import { rendreApp } from './rendu.jsx';

const reponses = () => within(screen.getByRole('group', { name: 'Réponses' })).getAllByRole('button');

describe('Composant Exercice', () => {
  it.each(OPERATIONS)('$libelle : affiche un calcul et 3 gros boutons de réponse', (op) => {
    rendreApp(`/operation/${op.id}`);
    const [a, symbole, b, egal] = screen.getByTestId('enonce').textContent.split(' ');
    expect([symbole, egal]).toEqual([op.symbole, '=']);
    expect(Number.isInteger(Number(a)) && Number.isInteger(Number(b))).toBe(true);
    const boutons = reponses();
    expect(boutons).toHaveLength(3);
    for (const b of boutons) expect(b).toHaveClass('bouton-reponse');
  });

  it('enchaîne 5 calculs puis propose de rejouer', async () => {
    const utilisateur = userEvent.setup();
    const onReponse = vi.fn();
    render(<Exercice operation={trouverOperation('addition')} onReponse={onReponse} />);

    for (let i = 1; i <= 5; i += 1) {
      expect(screen.getByRole('list', { name: `Calcul ${i} sur 5` })).toBeInTheDocument();
      await utilisateur.click(reponses()[0]);
    }
    expect(onReponse).toHaveBeenCalledTimes(5);
    expect(screen.queryByTestId('enonce')).toBeNull();
    expect(screen.getByText(MESSAGE_FIN)).toBeInTheDocument();

    await utilisateur.click(screen.getByRole('button', { name: 'Rejouer' }));
    expect(screen.getByRole('list', { name: 'Calcul 1 sur 5' })).toBeInTheDocument();
    expect(reponses()).toHaveLength(3);
  });

  it('signale si la réponse choisie est la bonne', async () => {
    const utilisateur = userEvent.setup();
    const onReponse = vi.fn();
    render(<Exercice operation={trouverOperation('multiplication')} onReponse={onReponse} />);
    const enonce = screen.getByTestId('enonce').textContent;
    const [a, b] = enonce.match(/\d+/g).map(Number);
    await utilisateur.click(screen.getByRole('button', { name: String(a * b) }));
    expect(onReponse).toHaveBeenCalledWith(expect.objectContaining({ reponse: a * b, correcte: true }));
  });

  it('aucun chronomètre ni compte à rebours, et rien ne change sans action de l’enfant', () => {
    vi.useFakeTimers();
    try {
      const { container } = render(<Exercice operation={trouverOperation('division')} />);
      const avant = container.innerHTML;
      expect(container.textContent).not.toMatch(/chrono|temps|seconde|minute|\d+\s*s\b|⏱|⏳|⌛/i);
      expect(container.querySelectorAll('progress, [role="timer"], time')).toHaveLength(0);
      act(() => vi.advanceTimersByTime(60_000));
      expect(container.innerHTML).toBe(avant);
      expect(vi.getTimerCount()).toBe(0);
    } finally {
      vi.useRealTimers();
    }
  });

  it('ne contient ni lien externe ni champ de saisie', () => {
    const { container } = rendreApp('/operation/soustraction');
    expect(container.querySelectorAll('a[href^="http"], a[target]')).toHaveLength(0);
    expect(container.querySelectorAll('input, textarea, select, form')).toHaveLength(0);
  });
});
