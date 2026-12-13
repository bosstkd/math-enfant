import { act, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import Exercice from '../src/components/Exercice.jsx';
import { OPERATIONS, trouverOperation } from '../src/data/operations.js';
import { MESSAGES_BRAVO, MESSAGES_ENCOURAGEMENT } from '../src/logique/feedback.js';
import { MESSAGES_FIN } from '../src/logique/progression.js';
import { MOTS_NEGATIFS } from './motsNegatifs.js';
import { rendreApp } from './rendu.jsx';

const echapper = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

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
      // Réponse à revoir : la solution n'est montrée qu'à la demande, avant « Suivant ».
      const solution = screen.queryByRole('button', { name: 'Solution' });
      if (solution) await utilisateur.click(solution);
      await utilisateur.click(screen.getByRole('button', { name: 'Suivant' }));
    }
    expect(onReponse).toHaveBeenCalledTimes(5);
    expect(screen.queryByTestId('enonce')).toBeNull();
    expect(screen.getByRole('region', { name: 'Série terminée' })).toBeInTheDocument();

    await utilisateur.click(screen.getByRole('button', { name: /Rejouer|Continuer/ }));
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

  it('bonne réponse : message positif puis calcul suivant', async () => {
    const utilisateur = userEvent.setup();
    render(<Exercice operation={trouverOperation('addition')} />);
    const [a, b] = screen.getByTestId('enonce').textContent.match(/\d+/g).map(Number);
    await utilisateur.click(screen.getByRole('button', { name: String(a + b) }));
    const correction = screen.getByRole('region', { name: 'Correction' });
    expect(within(correction).getByTestId('mascotte').textContent).toMatch(new RegExp(MESSAGES_BRAVO.map(echapper).join('|')));
    expect(screen.queryByTestId('illustration')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Réessayer' })).toBeNull();
    await utilisateur.click(screen.getByRole('button', { name: 'Suivant' }));
    expect(screen.getByRole('list', { name: 'Calcul 2 sur 5' })).toBeInTheDocument();
  });

  it('réponse à revoir : explication illustrée, puis réessayer le même calcul', async () => {
    const utilisateur = userEvent.setup();
    const onReponse = vi.fn();
    render(<Exercice operation={trouverOperation('soustraction')} onReponse={onReponse} />);
    const enonce = screen.getByTestId('enonce').textContent;
    const [a, b] = enonce.match(/\d+/g).map(Number);
    const autre = reponses().find((btn) => Number(btn.textContent) !== a - b);
    await utilisateur.click(autre);
    expect(onReponse).toHaveBeenLastCalledWith(expect.objectContaining({ correcte: false }));
    expect(screen.getByTestId('mascotte').textContent).toMatch(new RegExp(MESSAGES_ENCOURAGEMENT.map(echapper).join('|')));
    // Avec retenue : barres et cubes animés ; sinon objets à compter.
    const retenue = a % 10 < b % 10;
    expect(screen.getByTestId(retenue ? 'retenue' : 'illustration')).toBeInTheDocument();
    expect(screen.getByTestId('solution')).toHaveTextContent(`${a} − ${b} = ?`);
    expect(document.body.textContent).not.toMatch(MOTS_NEGATIFS);

    await utilisateur.click(screen.getByRole('button', { name: 'Réessayer' }));
    expect(screen.getByTestId('enonce')).toHaveTextContent(enonce);
    expect(screen.getByRole('list', { name: 'Calcul 1 sur 5' })).toBeInTheDocument();
    await utilisateur.click(screen.getByRole('button', { name: String(a - b) }));
    expect(onReponse).toHaveBeenLastCalledWith(expect.objectContaining({ correcte: true }));
  });

  it('aucun score d’erreurs : la progression ne distingue pas les réponses à revoir', async () => {
    const utilisateur = userEvent.setup();
    const { container } = render(<Exercice operation={trouverOperation('addition')} />);
    for (let i = 0; i < 5; i += 1) {
      const [a, b] = screen.getByTestId('enonce').textContent.match(/\d+/g).map(Number);
      const autre = reponses().find((btn) => Number(btn.textContent) !== a + b);
      await utilisateur.click(autre);
      expect(container.textContent).not.toMatch(/score|point|\d+\s*\/\s*\d+/i);
      await utilisateur.click(screen.getByRole('button', { name: 'Solution' }));
      await utilisateur.click(screen.getByRole('button', { name: 'Suivant' }));
    }
    expect(screen.getByText(MESSAGES_FIN.rejouer)).toBeInTheDocument();
    expect(container.textContent).not.toMatch(/score|point|\d/i);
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
