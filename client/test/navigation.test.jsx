import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { OPERATIONS } from '../src/data/operations.js';
import { rendreApp } from './rendu.jsx';

describe('Navigation vers les espaces des opérations', () => {
  it.each(OPERATIONS)('un toucher sur « $libelle » ouvre son espace', async (op) => {
    const utilisateur = userEvent.setup();
    rendreApp('/');
    await utilisateur.click(screen.getByRole('button', { name: op.libelle }));
    expect(screen.getByRole('heading', { level: 1, name: op.libelle })).toBeInTheDocument();
    expect(screen.queryByRole('navigation', { name: 'Choisir une opération' })).toBeNull();
  });

  it("le bouton Accueil ramène à la page d'accueil", async () => {
    const utilisateur = userEvent.setup();
    rendreApp('/operation/division');
    await utilisateur.click(screen.getByRole('button', { name: /accueil/i }));
    expect(screen.getByRole('navigation', { name: 'Choisir une opération' })).toBeInTheDocument();
  });

  it("une opération inconnue renvoie à l'accueil", () => {
    rendreApp('/operation/inconnue');
    expect(screen.getByRole('navigation', { name: 'Choisir une opération' })).toBeInTheDocument();
  });
});
