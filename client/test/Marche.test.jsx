// Jeu « Le marché » (espace Addition) : choix de l'étal, paiement au toucher, correction, progression, autocollant.
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, beforeEach } from 'vitest';
import { ETALS } from '../src/data/marche.js';
import { MESSAGES_BRAVO, MESSAGES_ENCOURAGEMENT } from '../src/logique/feedback.js';
import { MESSAGES_FIN } from '../src/logique/progression.js';
import { MESSAGE_AUTOCOLLANT } from '../src/components/Exercice.jsx';
import { MESSAGE_MARCHE } from '../src/pages/Marche.jsx';
import { CLE_ALBUM } from '../src/services/album.js';
import { CLE_PARTIES } from '../src/services/parties.js';
import { CLE_NIVEAUX, CLE_SERIES, CLE_TOTAUX } from '../src/services/progression.js';
import { CLE_REGLAGES } from '../src/services/reglages.js';
import { MOTS_NEGATIFS } from './motsNegatifs.js';
import { rendreApp } from './rendu.jsx';
import { PROFIL_TEST, cle, jouerAvecProfil } from './joueurTest.js';

// Story #258 : données de jeu du profil d'enfant actif (envoyées pour ce profil).
beforeEach(() => {
  jouerAvecProfil();
});

const nombre = (el) => Number(el.textContent.match(/\d+/)[0]);
const plateau = () => within(screen.getByTestId('plateau')).queryAllByRole('button');
const totalPanier = () => screen.getAllByTestId('prix').map(nombre).reduce((s, p) => s + p, 0);
const activer = (operations) => localStorage.setItem(cle(CLE_REGLAGES), JSON.stringify({ operationsActives: operations, version: 1 }));

async function composer(utilisateur, montant) {
  let reste = montant;
  for (const v of [50, 20, 10, 5, 2, 1]) {
    while (reste >= v) {
      await utilisateur.click(screen.getByRole('button', { name: `Poser ${v} €` }));
      reste -= v;
    }
  }
}

async function ouvrirEtal(utilisateur, nom = 'Fruits et légumes') {
  await utilisateur.click(screen.getByRole('button', { name: new RegExp(nom) }));
}

async function payerJuste(utilisateur) {
  await composer(utilisateur, totalPanier());
  await utilisateur.click(screen.getByRole('button', { name: 'Valider' }));
  await utilisateur.click(screen.getByRole('button', { name: 'Suivant' }));
}

describe('Carte « Le marché »', () => {
  it('apparaît dans l’espace Addition et ouvre le jeu', async () => {
    const utilisateur = userEvent.setup();
    rendreApp('/operation/addition');
    await utilisateur.click(screen.getByRole('button', { name: /Le marché/ }));
    expect(screen.getByRole('heading', { level: 1, name: 'Le marché' })).toBeInTheDocument();
  });

  it.each(['multiplication', 'division'])('absente de l’espace %s ; route redirigée', (op) => {
    const { unmount } = rendreApp(`/operation/${op}`);
    expect(screen.queryByRole('button', { name: /Le marché/ })).toBeNull();
    unmount();
    rendreApp(`/operation/${op}/marche`);
    expect(screen.queryByRole('heading', { name: 'Le marché' })).toBeNull();
    expect(screen.getByRole('button', { name: /Addition/ })).toBeInTheDocument();
  });

  it('addition désactivée par le parent : jeu masqué, retour à l’accueil', () => {
    activer(['soustraction']);
    rendreApp('/operation/addition/marche');
    expect(screen.queryByRole('heading', { name: 'Le marché' })).toBeNull();
    expect(screen.queryByRole('button', { name: /Addition/ })).toBeNull();
    expect(screen.getByRole('button', { name: /Soustraction/ })).toBeInTheDocument();
  });
});

describe('Le marché', () => {
  it('trois étals à choisir ; bandeau « Argent pour jouer » toujours visible ; aucun lien, champ ni chrono', async () => {
    const utilisateur = userEvent.setup();
    const { container } = rendreApp('/operation/addition/marche');
    expect(screen.getByTestId('argent-pour-jouer')).toHaveTextContent('Argent pour jouer');
    const etals = within(screen.getByRole('region', { name: 'Étals' })).getAllByRole('button');
    expect(etals.map((b) => b.textContent.trim())).toEqual(ETALS.map((e) => e.nom));
    await ouvrirEtal(utilisateur, 'Boulangerie');
    expect(screen.getByTestId('argent-pour-jouer')).toBeVisible();
    expect(screen.getByText(MESSAGE_MARCHE)).toBeInTheDocument();
    const articles = within(screen.getByRole('list', { name: 'Panier' })).getAllByRole('listitem');
    expect([2, 3]).toContain(articles.length);
    const boulangerie = ETALS.find((e) => e.id === 'boulangerie').objets.map((o) => o.nom);
    for (const a of articles) {
      expect(boulangerie).toContain(within(a).getByRole('img').getAttribute('aria-label'));
      expect(within(a).getByTestId('prix').textContent).toMatch(/^\d+ €$/);
    }
    expect(totalPanier()).toBeLessThanOrEqual(20);
    expect(container.querySelector('a, input, iframe')).toBeNull();
    expect(container.textContent).not.toMatch(/chrono|score|points|pub/i);
    // Changer d'étal : retour au choix.
    await utilisateur.click(screen.getByTestId('etal-choisi'));
    expect(screen.getByRole('region', { name: 'Étals' })).toBeInTheDocument();
  });

  it('monnaie de la boutique ; toucher pose, toucher le paiement retire ; montant posé affiché en permanence', async () => {
    const utilisateur = userEvent.setup();
    rendreApp('/operation/addition/marche');
    await ouvrirEtal(utilisateur, 'Jouets');
    const reserve = within(screen.getByRole('group', { name: 'Porte-monnaie' })).getAllByRole('button');
    expect(reserve.map((b) => b.getAttribute('aria-label'))).toEqual(['Poser 1 €', 'Poser 2 €', 'Poser 5 €', 'Poser 10 €', 'Poser 20 €', 'Poser 50 €']);
    expect(screen.getByTestId('montant-pose')).toHaveTextContent('Tu donnes 0 €');
    await utilisateur.click(screen.getByRole('button', { name: 'Poser 2 €' }));
    await utilisateur.click(screen.getByRole('button', { name: 'Poser 10 €' }));
    await utilisateur.click(screen.getByRole('button', { name: 'Poser 2 €' }));
    expect(screen.getByTestId('montant-pose')).toHaveTextContent('Tu donnes 14 €');
    await utilisateur.click(within(screen.getByTestId('plateau')).getAllByRole('button', { name: 'Retirer 2 €' })[0]);
    expect(plateau()).toHaveLength(2);
    expect(screen.getByTestId('montant-pose')).toHaveTextContent('Tu donnes 12 €');
  });

  it('montant égal au total : paiement accepté', async () => {
    const utilisateur = userEvent.setup();
    rendreApp('/operation/addition/marche');
    await ouvrirEtal(utilisateur);
    await composer(utilisateur, totalPanier());
    await utilisateur.click(screen.getByRole('button', { name: 'Valider' }));
    const correction = screen.getByRole('region', { name: 'Correction' });
    expect(MESSAGES_BRAVO.some((m) => within(correction).queryByText(m))).toBe(true);
    expect(screen.queryByTestId('addition-prix')).toBeNull();
  });

  it('montant différent : encouragement + addition des prix avec les objets (« ? »), puis la solution', async () => {
    const utilisateur = userEvent.setup();
    const { container } = rendreApp('/operation/addition/marche');
    await ouvrirEtal(utilisateur);
    const prix = screen.getAllByTestId('prix').map(nombre);
    const total = totalPanier();
    await composer(utilisateur, total + 1);
    await utilisateur.click(screen.getByRole('button', { name: 'Valider' }));
    const correction = screen.getByRole('region', { name: 'Correction' });
    expect(MESSAGES_ENCOURAGEMENT.some((m) => within(correction).queryByText(m))).toBe(true);
    const addition = screen.getByTestId('addition-prix');
    expect(addition).toHaveAttribute('aria-label', `${prix.map((p) => `${p} €`).join(' + ')} = ?`);
    expect(addition.querySelectorAll('svg.dessin')).toHaveLength(prix.length);
    expect(addition.textContent).not.toContain(`${total} €`);
    expect(container.textContent).not.toMatch(MOTS_NEGATIFS);

    await utilisateur.click(screen.getByRole('button', { name: 'Solution' }));
    expect(screen.getByTestId('addition-prix')).toHaveAttribute('aria-label', `${prix.map((p) => `${p} €`).join(' + ')} = ${total} €`);
    expect(screen.getByTestId('solution').textContent).toBe(`${prix.join(' + ')} = ${total}`);
  });

  it('« Réessayer » garde l’argent posé ; le montant affiché suit', async () => {
    const utilisateur = userEvent.setup();
    rendreApp('/operation/addition/marche');
    await ouvrirEtal(utilisateur);
    const total = totalPanier();
    await utilisateur.click(screen.getByRole('button', { name: 'Poser 1 €' }));
    await composer(utilisateur, total);
    await utilisateur.click(screen.getByRole('button', { name: 'Valider' }));
    await utilisateur.click(screen.getByRole('button', { name: 'Réessayer' }));
    expect(screen.getByTestId('montant-pose')).toHaveTextContent(`Tu donnes ${total + 1} €`);
    await utilisateur.click(within(screen.getByTestId('plateau')).getAllByRole('button', { name: 'Retirer 1 €' })[0]);
    await utilisateur.click(screen.getByRole('button', { name: 'Valider' }));
    expect(MESSAGES_BRAVO.some((m) => screen.queryByText(m))).toBe(true);
  });

  it('série terminée : notion « addition » alimentée (niveau, série, cumul, envoi) et autocollant gagné', async () => {
    const utilisateur = userEvent.setup();
    rendreApp('/operation/addition/marche');
    await ouvrirEtal(utilisateur);
    for (let i = 1; i <= 5; i += 1) {
      expect(screen.getByRole('list', { name: `Calcul ${i} sur 5` })).toBeInTheDocument();
      await payerJuste(utilisateur);
    }
    expect(screen.getByText(MESSAGES_FIN.monte)).toBeInTheDocument();
    expect(screen.getByTestId('autocollant-gagne')).toHaveTextContent(MESSAGE_AUTOCOLLANT);
    expect(Object.values(JSON.parse(localStorage.getItem(cle(CLE_ALBUM))))).toEqual([1]);
    expect(JSON.parse(localStorage.getItem(cle(CLE_NIVEAUX))).addition).toBe(2);
    const series = JSON.parse(localStorage.getItem(cle(CLE_SERIES)));
    expect(series.addition).toMatchObject({ niveau: 1, bonnes: 5 });
    expect(series).not.toHaveProperty('marche');
    expect(JSON.parse(localStorage.getItem(cle(CLE_TOTAUX))).addition).toEqual({ bonnes: 5, exercices: 5 });
    const put = fetch.mock.calls.find(([, o]) => o?.method === 'PUT');
    expect(put[0]).toBe(`/api/profils/${PROFIL_TEST}/progression/addition`);
    expect(JSON.parse(localStorage.getItem(CLE_PARTIES) ?? '{}')).not.toHaveProperty('marche-fruits');

    // Série suivante au niveau 2 : total au-delà de 20 €, ≤ 100 €.
    await utilisateur.click(screen.getByRole('button', { name: 'Continuer' }));
    expect(totalPanier()).toBeGreaterThan(20);
    expect(totalPanier()).toBeLessThanOrEqual(100);
  });

  it('série quittée : aucun autocollant ni enregistrement, reprise au même panier dans le même étal', async () => {
    const utilisateur = userEvent.setup();
    const premiere = rendreApp('/operation/addition/marche');
    await ouvrirEtal(utilisateur, 'Jouets');
    await payerJuste(utilisateur);
    const panier = screen.getByRole('list', { name: 'Panier' }).textContent;
    premiere.unmount();
    expect(localStorage.getItem(cle(CLE_SERIES))).toBeNull();
    expect(localStorage.getItem(cle(CLE_ALBUM))).toBeNull();

    rendreApp('/operation/addition/marche');
    await ouvrirEtal(utilisateur, 'Jouets');
    expect(screen.getByRole('list', { name: 'Calcul 2 sur 5' })).toBeInTheDocument();
    expect(screen.getByRole('list', { name: 'Panier' }).textContent).toBe(panier);
  });

  it('niveau 3 enregistré : paniers de 3 objets, total ≤ 100 €', async () => {
    localStorage.setItem(cle(CLE_NIVEAUX), JSON.stringify({ addition: 3 }));
    const utilisateur = userEvent.setup();
    rendreApp('/operation/addition/marche');
    await ouvrirEtal(utilisateur, 'Boulangerie');
    expect(screen.getAllByTestId('prix')).toHaveLength(3);
    expect(totalPanier()).toBeGreaterThan(20);
    expect(totalPanier()).toBeLessThanOrEqual(100);
  });
});
