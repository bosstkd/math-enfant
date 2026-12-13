import { screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { MESSAGE_BIENVENUE } from '../src/pages/Accueil.jsx';
import { rendreApp } from './rendu.jsx';

describe("Page d'accueil", () => {
  it('affiche 4 boutons, un par opération', () => {
    rendreApp('/');
    const grille = screen.getByRole('navigation', { name: 'Choisir une opération' });
    const boutons = within(grille).getAllByRole('button');
    expect(boutons).toHaveLength(4);
    expect(boutons.map((b) => b.querySelector('.bouton-operation__libelle').textContent)).toEqual([
      'Addition',
      'Soustraction',
      'Multiplication',
      'Division',
    ]);
  });

  it("chaque bouton a une icône et un libellé d'un ou deux mots", () => {
    rendreApp('/');
    const boutons = within(screen.getByRole('navigation')).getAllByRole('button');
    for (const bouton of boutons) {
      expect(bouton.querySelector('svg.icone-operation')).not.toBeNull();
      const mots = bouton.querySelector('.bouton-operation__libelle').textContent.trim().split(/\s+/);
      expect(mots.length).toBeGreaterThanOrEqual(1);
      expect(mots.length).toBeLessThanOrEqual(2);
    }
  });

  it("affiche la mascotte avec un message de bienvenue d'une phrase au plus", () => {
    rendreApp('/');
    const mascotte = screen.getByTestId('mascotte');
    expect(within(mascotte).getByRole('img', { name: /mascotte/i })).toBeInTheDocument();
    expect(within(mascotte).getByText(MESSAGE_BIENVENUE)).toBeInTheDocument();
    const phrases = MESSAGE_BIENVENUE.split(/[.!?]+/).filter((p) => p.trim() !== '');
    expect(phrases).toHaveLength(1);
  });

  it('ne contient ni lien externe, ni publicité, ni champ de saisie', () => {
    const { container } = rendreApp('/');
    expect(container.querySelectorAll('a[href^="http"], a[href^="//"], a[target]')).toHaveLength(0);
    expect(container.querySelectorAll('input, textarea, select, form, [contenteditable]')).toHaveLength(0);
    expect(container.querySelectorAll('iframe, embed, object, script')).toHaveLength(0);
    expect(container.textContent).not.toMatch(/publicit|sponsor|acheter|€/i);
  });
});
