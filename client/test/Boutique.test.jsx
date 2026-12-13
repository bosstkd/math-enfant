import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import PorteMonnaie from '../src/components/PorteMonnaie.jsx';
import { MESSAGES_BRAVO, MESSAGES_ENCOURAGEMENT } from '../src/logique/feedback.js';
import { MESSAGES_FIN } from '../src/logique/progression.js';
import { MESSAGES_BOUTIQUE } from '../src/pages/Boutique.jsx';
import { CLE_NIVEAUX, CLE_SERIES, CLE_TOTAUX, obtenirProfil } from '../src/services/progression.js';
import { CLE_REGLAGES } from '../src/services/reglages.js';
import { MOTS_NEGATIFS } from './motsNegatifs.js';
import { rendreApp } from './rendu.jsx';

const echapper = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const plateau = () => within(screen.getByTestId('plateau')).queryAllByRole('button');
const nombre = (el) => Number(el.textContent.match(/\d+/)[0]);

// Montant attendu d'après l'écran : total du panier (addition) ou monnaie à rendre (soustraction).
function attendu() {
  const prix = screen.getAllByTestId('prix').map(nombre);
  const total = prix.reduce((s, p) => s + p, 0);
  const paye = screen.queryByTestId('paye');
  return paye ? nombre(paye) - total : total;
}

// Compose un montant avec le moins de pièces et billets possible.
async function composer(utilisateur, montant) {
  let reste = montant;
  for (const v of [50, 20, 10, 5, 2, 1]) {
    while (reste >= v) {
      await utilisateur.click(screen.getByRole('button', { name: `Poser ${v} €` }));
      reste -= v;
    }
  }
}

const activer = (operations) => localStorage.setItem(CLE_REGLAGES, JSON.stringify({ operationsActives: operations, version: 1 }));

describe('Carte « Petite boutique »', () => {
  it.each(['addition', 'soustraction'])('%s : la carte ouvre le jeu', async (op) => {
    const utilisateur = userEvent.setup();
    rendreApp(`/operation/${op}`);
    await utilisateur.click(screen.getByRole('button', { name: /Petite boutique/ }));
    expect(screen.getByRole('heading', { level: 1, name: 'Petite boutique' })).toBeInTheDocument();
    expect(screen.getByText(MESSAGES_BOUTIQUE[op])).toBeInTheDocument();
  });

  it.each(['multiplication', 'division'])('%s : aucune carte, et l’adresse du jeu ramène à l’accueil', (op) => {
    const { unmount } = rendreApp(`/operation/${op}`);
    expect(screen.queryByRole('button', { name: /Petite boutique/ })).toBeNull();
    unmount();
    rendreApp(`/operation/${op}/boutique`);
    expect(screen.getByRole('button', { name: /Addition/ })).toBeInTheDocument();
  });

  it('opération désactivée par le parent : ni espace ni boutique', () => {
    activer(['soustraction']);
    rendreApp('/operation/addition/boutique');
    expect(screen.queryByRole('heading', { name: 'Petite boutique' })).toBeNull();
    expect(screen.queryByRole('button', { name: /Addition/ })).toBeNull();
    expect(screen.getByRole('button', { name: /Soustraction/ })).toBeInTheDocument();
  });

  it('opération activée : la boutique de la soustraction reste disponible', () => {
    activer(['soustraction']);
    rendreApp('/operation/soustraction');
    expect(screen.getByRole('button', { name: /Petite boutique/ })).toBeInTheDocument();
  });
});

describe('Porte-monnaie', () => {
  function Banc({ onChange }) {
    const [valeurs, setValeurs] = useState([]);
    return (
      <PorteMonnaie
        valeurs={valeurs}
        onChange={(v) => {
          setValeurs(v);
          onChange(v);
        }}
      />
    );
  }

  it('toucher pose l’argent, toucher une pièce posée la retire ; total jamais affiché', async () => {
    const utilisateur = userEvent.setup();
    const onChange = vi.fn();
    const { container } = render(<Banc onChange={onChange} />);
    const reserve = within(screen.getByRole('group', { name: 'Porte-monnaie' })).getAllByRole('button');
    expect(reserve.map((b) => b.getAttribute('aria-label'))).toEqual(['Poser 1 €', 'Poser 2 €', 'Poser 5 €', 'Poser 10 €', 'Poser 20 €', 'Poser 50 €']);
    expect(container.querySelectorAll('.argent--piece')).toHaveLength(2);
    expect(container.querySelectorAll('.argent--billet')).toHaveLength(4);

    await utilisateur.click(screen.getByRole('button', { name: 'Poser 2 €' }));
    await utilisateur.click(screen.getByRole('button', { name: 'Poser 20 €' }));
    await utilisateur.click(screen.getByRole('button', { name: 'Poser 2 €' }));
    expect(onChange).toHaveBeenLastCalledWith([2, 20, 2]);
    expect(plateau()).toHaveLength(3);
    expect(screen.getByTestId('plateau').textContent).not.toMatch(/24/);

    await utilisateur.click(screen.getAllByRole('button', { name: 'Retirer 2 €' })[0]);
    expect(onChange).toHaveBeenLastCalledWith([20, 2]);
    expect(plateau()).toHaveLength(2);
  });
});

describe('Petite boutique — validation', () => {
  it('décor, bandeau « Argent pour jouer » avec illustration, articles illustrés ; aucun lien ni champ', () => {
    const { container } = rendreApp('/operation/addition/boutique');
    expect(screen.getByTestId('argent-pour-jouer')).toHaveTextContent('Argent pour jouer');
    expect(within(screen.getByTestId('argent-pour-jouer')).getByRole('img', { name: 'Pièce pour jouer' })).toBeInTheDocument();
    const articles = within(screen.getByRole('list', { name: 'Panier' })).getAllByRole('listitem');
    expect(articles.length === 2 || articles.length === 3).toBe(true);
    for (const a of articles) {
      expect(within(a).getByRole('img')).toBeInTheDocument();
      expect(within(a).getByTestId('prix').textContent).toMatch(/^\d+ €$/);
    }
    expect(container.querySelector('a, input, iframe')).toBeNull();
    expect(container.textContent).not.toMatch(/achet|acheter|pub|chrono|score|points/i);
    expect(screen.getByRole('button', { name: 'Valider' })).toHaveClass('bouton-valider');
  });

  it('addition : bon total composé → message de bravo', async () => {
    const utilisateur = userEvent.setup();
    rendreApp('/operation/addition/boutique');
    await composer(utilisateur, attendu());
    await utilisateur.click(screen.getByRole('button', { name: 'Valider' }));
    const correction = screen.getByRole('region', { name: 'Correction' });
    expect(MESSAGES_BRAVO.some((m) => within(correction).queryByText(m))).toBe(true);
    expect(screen.getByRole('button', { name: 'Suivant' })).toBeInTheDocument();
  });

  it('soustraction : monnaie à revoir → encouragement et indice, puis solution expliquée', async () => {
    const utilisateur = userEvent.setup();
    const { container } = rendreApp('/operation/soustraction/boutique');
    const monnaie = attendu();
    expect(monnaie).toBeGreaterThanOrEqual(0);
    await composer(utilisateur, monnaie + 1);
    await utilisateur.click(screen.getByRole('button', { name: 'Valider' }));
    const correction = screen.getByRole('region', { name: 'Correction' });
    expect(MESSAGES_ENCOURAGEMENT.some((m) => within(correction).queryByText(m))).toBe(true);
    expect(screen.getByTestId('solution').textContent).toMatch(/^\d+ − \d+ = \?$/);
    expect(container.textContent).not.toMatch(MOTS_NEGATIFS);

    await utilisateur.click(screen.getByRole('button', { name: 'Solution' }));
    expect(screen.getByTestId('solution').textContent).toMatch(new RegExp(`= ${echapper(String(monnaie))}$`));
    expect(screen.getByText(new RegExp(`il en reste ${monnaie}\\.`))).toBeInTheDocument();
  });

  it('« Réessayer » revient au même achat avec un plateau vide', async () => {
    const utilisateur = userEvent.setup();
    rendreApp('/operation/addition/boutique');
    const panier = screen.getByRole('list', { name: 'Panier' }).textContent;
    await utilisateur.click(screen.getByRole('button', { name: 'Poser 1 €' }));
    await composer(utilisateur, attendu());
    await utilisateur.click(screen.getByRole('button', { name: 'Valider' }));
    await utilisateur.click(screen.getByRole('button', { name: 'Réessayer' }));
    expect(screen.getByRole('list', { name: 'Panier' }).textContent).toBe(panier);
    expect(plateau()).toHaveLength(0);
  });

  it('série de 5 achats réussis : niveau 2, progression de l’addition enregistrée', async () => {
    const utilisateur = userEvent.setup();
    rendreApp('/operation/addition/boutique');
    expect(screen.getByRole('img', { name: 'Niveau 1 sur 3' })).toBeInTheDocument();
    for (let i = 1; i <= 5; i += 1) {
      expect(screen.getByRole('list', { name: `Calcul ${i} sur 5` })).toBeInTheDocument();
      await composer(utilisateur, attendu());
      await utilisateur.click(screen.getByRole('button', { name: 'Valider' }));
      await utilisateur.click(screen.getByRole('button', { name: 'Suivant' }));
    }
    expect(screen.getByText(MESSAGES_FIN.monte)).toBeInTheDocument();
    expect(screen.getByRole('img', { name: 'Niveau 2 sur 3' })).toBeInTheDocument();
    expect(JSON.parse(localStorage.getItem(CLE_NIVEAUX)).addition).toBe(2);
    expect(JSON.parse(localStorage.getItem(CLE_SERIES)).addition).toMatchObject({ niveau: 1, bonnes: 5 });
    expect(JSON.parse(localStorage.getItem(CLE_TOTAUX)).addition).toEqual({ bonnes: 5, exercices: 5 });
    const put = fetch.mock.calls.find(([, o]) => o?.method === 'PUT');
    expect(put[0]).toBe(`/api/profils/${obtenirProfil()}/progression/addition`);
    expect(JSON.parse(put[1].body)).toMatchObject({ niveau: 2, serie: { niveau: 1, bonnes: 5 } });

    // Série suivante au niveau 2 : total au-delà de 20 €, toujours ≤ 100 €.
    await utilisateur.click(screen.getByRole('button', { name: 'Continuer' }));
    expect(attendu()).toBeGreaterThan(20);
    expect(attendu()).toBeLessThanOrEqual(100);
  });

  it('niveau 1 : tous les montants affichés ≤ 20 € ; niveau 3 : ≤ 100 €', () => {
    const { unmount } = rendreApp('/operation/soustraction/boutique');
    for (const p of screen.getAllByTestId('prix')) expect(nombre(p)).toBeLessThanOrEqual(20);
    expect(nombre(screen.getByTestId('paye'))).toBeLessThanOrEqual(20);
    unmount();
    localStorage.setItem(CLE_NIVEAUX, JSON.stringify({ soustraction: 3 }));
    rendreApp('/operation/soustraction/boutique');
    expect(nombre(screen.getByTestId('paye'))).toBeLessThanOrEqual(100);
    expect(attendu()).toBeGreaterThanOrEqual(0);
  });

  it('le bouton retour ramène à l’espace de l’opération', async () => {
    const utilisateur = userEvent.setup();
    rendreApp('/operation/soustraction/boutique');
    await utilisateur.click(screen.getByRole('button', { name: /Soustraction/ }));
    expect(screen.getByTestId('enonce')).toBeInTheDocument();
  });
});
