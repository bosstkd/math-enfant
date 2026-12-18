// « Rendre la monnaie » (marché, espace Soustraction) : écran client + billet + monnaie, validation par la somme,
// correction visuelle, filtre du parent, progression de la notion « soustraction », autocollant.
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi, beforeEach } from 'vitest';
import { MESSAGE_AUTOCOLLANT } from '../src/components/Exercice.jsx';
import { MESSAGES_BRAVO, MESSAGES_ENCOURAGEMENT } from '../src/logique/feedback.js';
import { exempleMonnaie } from '../src/logique/marche.js';
import { MESSAGES_FIN } from '../src/logique/progression.js';
import { MESSAGE_MONNAIE } from '../src/pages/Marche.jsx';
import { CLE_ALBUM } from '../src/services/album.js';
import { cleParties } from '../src/services/parties.js';
import { CLE_NIVEAUX, CLE_SERIES, CLE_TOTAUX } from '../src/services/progression.js';
import { CLE_REGLAGES } from '../src/services/reglages.js';
import { MOTS_NEGATIFS } from './motsNegatifs.js';
import { rendreApp } from './rendu.jsx';
import { PROFIL_TEST, cle, jouerAvecProfil } from './joueurTest.js';

// Story #258 : données de jeu du profil d'enfant actif (envoyées pour ce profil).
beforeEach(() => {
  jouerAvecProfil();
});

// La règle partagée « notion acquise » est espionnée (aucune copie de la règle dans le jeu).
const appels = vi.hoisted(() => []);
vi.mock('../src/logique/progression.js', async (importOriginal) => {
  const original = await importOriginal();
  return {
    ...original,
    etatNotion: (serie) => {
      const etat = original.etatNotion(serie);
      appels.push({ serie, etat });
      return etat;
    },
  };
});

const nombre = (el) => Number(el.textContent.match(/\d+/)[0]);
const billet = () => Number(screen.getByTestId('billet-donne').querySelector('.argent').dataset.valeur);
const totalAchat = () => nombre(screen.getByTestId('total-achat'));
const monnaie = () => billet() - totalAchat();
const activer = (operations) => localStorage.setItem(cle(CLE_REGLAGES), JSON.stringify({ operationsActives: operations, version: 1 }));

async function poser(utilisateur, valeurs) {
  for (const v of valeurs) await utilisateur.click(screen.getByRole('button', { name: `Poser ${v} €` }));
}

// Combinaison faite uniquement de pièces de 1 € et 2 € (différente de l'exemple de la correction).
const enPieces = (m) => [...Array(Math.floor(m / 2)).fill(2), ...(m % 2 ? [1] : [])];

async function ouvrir(utilisateur, etal = 'Fruits et légumes') {
  const rendu = rendreApp('/operation/soustraction/marche');
  await utilisateur.click(screen.getByRole('button', { name: new RegExp(etal) }));
  return rendu;
}

async function rendreJuste(utilisateur) {
  await poser(utilisateur, exempleMonnaie(monnaie()));
  await utilisateur.click(screen.getByRole('button', { name: 'Valider' }));
  await utilisateur.click(screen.getByRole('button', { name: 'Suivant' }));
}

describe('Carte « Rendre la monnaie »', () => {
  it('apparaît dans l’espace Soustraction avec les étals du marché', async () => {
    const utilisateur = userEvent.setup();
    rendreApp('/operation/soustraction');
    await utilisateur.click(screen.getByRole('button', { name: /Rendre la monnaie/ }));
    expect(screen.getByRole('heading', { level: 1, name: 'Rendre la monnaie' })).toBeInTheDocument();
    const etals = within(screen.getByRole('region', { name: 'Étals' })).getAllByRole('button');
    expect(etals.map((b) => b.textContent.trim())).toEqual(['Fruits et légumes', 'Boulangerie', 'Jouets']);
  });

  it.each(['addition', 'multiplication', 'division'])('absente de l’espace %s', (op) => {
    rendreApp(`/operation/${op}`);
    expect(screen.queryByRole('button', { name: /Rendre la monnaie/ })).toBeNull();
  });

  it('soustraction désactivée par le parent : jeu masqué, retour à l’accueil', () => {
    activer(['addition']);
    rendreApp('/operation/soustraction/marche');
    expect(screen.queryByRole('heading', { name: 'Rendre la monnaie' })).toBeNull();
    expect(screen.queryByRole('button', { name: /Soustraction/ })).toBeNull();
    expect(screen.getByRole('button', { name: /Addition/ })).toBeInTheDocument();
  });
});

describe('Rendre la monnaie', () => {
  it('écran : client, achat de 1 à 3 objets, prix, billet donné, porte-monnaie, bandeau ; sans lien, champ ni chrono', async () => {
    const utilisateur = userEvent.setup();
    const { container } = await ouvrir(utilisateur, 'Jouets');
    expect(screen.getByText(MESSAGE_MONNAIE)).toBeInTheDocument();
    expect(screen.getByTestId('argent-pour-jouer')).toHaveTextContent('Argent pour jouer');
    const enonce = screen.getByTestId('enonce-monnaie');
    expect(enonce.querySelector('svg.dessin[data-dessin^="enfant-"]')).not.toBeNull();
    const prix = within(screen.getByRole('list', { name: 'Achat' })).getAllByTestId('prix').map(nombre);
    expect(prix.length).toBeGreaterThanOrEqual(1);
    expect(prix.length).toBeLessThanOrEqual(3);
    expect(screen.getByTestId('total-achat')).toHaveTextContent(`Prix : ${prix.reduce((s, p) => s + p, 0)} €`);
    expect([5, 10, 20]).toContain(billet());
    expect(billet()).toBeGreaterThan(totalAchat());
    expect(screen.getByRole('group', { name: 'Porte-monnaie' })).toBeInTheDocument();
    expect(screen.getByTestId('montant-pose')).toHaveTextContent('Tu rends 0 €');
    await poser(utilisateur, [2, 1]);
    expect(screen.getByTestId('montant-pose')).toHaveTextContent('Tu rends 3 €');
    expect(container.querySelector('a, input, iframe')).toBeNull();
    expect(container.textContent).not.toMatch(/chrono|score|points|pub/i);
  });

  it('toute combinaison de la bonne somme est acceptée', async () => {
    const utilisateur = userEvent.setup();
    await ouvrir(utilisateur);
    // 1er calcul : exemple « grosses valeurs » ; 2e : uniquement des pièces.
    await poser(utilisateur, exempleMonnaie(monnaie()));
    await utilisateur.click(screen.getByRole('button', { name: 'Valider' }));
    expect(MESSAGES_BRAVO.some((m) => screen.queryByText(m))).toBe(true);
    expect(screen.queryByTestId('monnaie-rendue')).toBeNull();
    await utilisateur.click(screen.getByRole('button', { name: 'Suivant' }));
    await poser(utilisateur, enPieces(monnaie()));
    await utilisateur.click(screen.getByRole('button', { name: 'Valider' }));
    expect(MESSAGES_BRAVO.some((m) => screen.queryByText(m))).toBe(true);
  });

  it('somme à revoir : encouragement, billet − prix = ? ; la solution montre la monnaie et un exemple juste', async () => {
    const utilisateur = userEvent.setup();
    await ouvrir(utilisateur);
    const b = billet();
    const t = totalAchat();
    const m = b - t;
    await poser(utilisateur, [...exempleMonnaie(m), 1]);
    await utilisateur.click(screen.getByRole('button', { name: 'Valider' }));
    const correction = screen.getByRole('region', { name: 'Correction' });
    expect(MESSAGES_ENCOURAGEMENT.some((msg) => within(correction).queryByText(msg))).toBe(true);
    expect(correction.textContent).not.toMatch(MOTS_NEGATIFS);
    const visuel = screen.getByTestId('monnaie-rendue');
    expect(visuel).toHaveAttribute('aria-label', `${b} € − ${t} € = ?`);
    expect(within(visuel).getByTestId('monnaie-billet').querySelector('.argent').dataset.valeur).toBe(String(b));
    expect(within(visuel).getByTestId('monnaie-prix')).toHaveTextContent(`${t} €`);
    expect(within(visuel).queryByTestId('monnaie-exemple')).toBeNull();
    expect(screen.queryByTestId('retenue')).toBeNull();
    expect(screen.queryByTestId('illustration')).toBeNull();
    expect(screen.getByTestId('solution').textContent).toBe(`${b} − ${t} = ?`);

    await utilisateur.click(screen.getByRole('button', { name: 'Solution' }));
    const solution = screen.getByTestId('monnaie-rendue');
    const exemple = exempleMonnaie(m);
    expect(solution).toHaveAttribute('aria-label', `${b} € − ${t} € = ${m} € : ${exemple.map((v) => `${v} €`).join(' + ')}`);
    const poses = [...within(solution).getByTestId('monnaie-exemple').querySelectorAll('.argent')].map((el) => Number(el.dataset.valeur));
    expect(poses).toEqual(exemple);
    expect(screen.getByTestId('solution').textContent).toBe(`${b} − ${t} = ${m}`);
  });

  it('« Réessayer » garde la monnaie posée', async () => {
    const utilisateur = userEvent.setup();
    await ouvrir(utilisateur);
    const m = monnaie();
    await poser(utilisateur, [1, ...exempleMonnaie(m)]);
    await utilisateur.click(screen.getByRole('button', { name: 'Valider' }));
    await utilisateur.click(screen.getByRole('button', { name: 'Réessayer' }));
    expect(screen.getByTestId('montant-pose')).toHaveTextContent(`Tu rends ${m + 1} €`);
    await utilisateur.click(within(screen.getByTestId('plateau')).getAllByRole('button', { name: 'Retirer 1 €' })[0]);
    await utilisateur.click(screen.getByRole('button', { name: 'Valider' }));
    expect(MESSAGES_BRAVO.some((msg) => screen.queryByText(msg))).toBe(true);
  });

  it('série terminée : notion « soustraction » (niveau, série, cumul, envoi) et autocollant ; niveau 2 ≤ 100 €', async () => {
    const utilisateur = userEvent.setup();
    await ouvrir(utilisateur);
    for (let i = 1; i <= 5; i += 1) {
      expect(screen.getByRole('list', { name: `Calcul ${i} sur 5` })).toBeInTheDocument();
      await rendreJuste(utilisateur);
    }
    expect(screen.getByText(MESSAGES_FIN.monte)).toBeInTheDocument();
    expect(screen.getByTestId('autocollant-gagne')).toHaveTextContent(MESSAGE_AUTOCOLLANT);
    expect(Object.values(JSON.parse(localStorage.getItem(cle(CLE_ALBUM))))).toEqual([1]);
    expect(JSON.parse(localStorage.getItem(cle(CLE_NIVEAUX))).soustraction).toBe(2);
    const series = JSON.parse(localStorage.getItem(cle(CLE_SERIES)));
    expect(series.soustraction).toMatchObject({ niveau: 1, bonnes: 5 });
    expect(series).not.toHaveProperty('monnaie');
    expect(JSON.parse(localStorage.getItem(cle(CLE_TOTAUX))).soustraction).toEqual({ bonnes: 5, exercices: 5 });
    const put = fetch.mock.calls.find(([, o]) => o?.method === 'PUT');
    expect(put[0]).toBe(`/api/profils/${PROFIL_TEST}/progression/soustraction`);
    expect(JSON.parse(localStorage.getItem(cleParties()) ?? '{}')).not.toHaveProperty('monnaie-fruits');

    await utilisateur.click(screen.getByRole('button', { name: 'Continuer' }));
    expect(billet()).toBeLessThanOrEqual(100);
    expect(billet()).toBeGreaterThan(totalAchat());
  });

  it('série quittée : rien d’enregistré, reprise à la même situation (partie « monnaie-<étal> »)', async () => {
    const utilisateur = userEvent.setup();
    const premiere = await ouvrir(utilisateur, 'Boulangerie');
    await rendreJuste(utilisateur);
    const achat = screen.getByTestId('enonce-monnaie').textContent;
    expect(JSON.parse(localStorage.getItem(cleParties()))).toHaveProperty('monnaie-boulangerie');
    premiere.unmount();
    expect(localStorage.getItem(cle(CLE_SERIES))).toBeNull();
    expect(localStorage.getItem(cle(CLE_ALBUM))).toBeNull();
    await ouvrir(utilisateur, 'Boulangerie');
    expect(screen.getByRole('list', { name: 'Calcul 2 sur 5' })).toBeInTheDocument();
    expect(screen.getByTestId('enonce-monnaie').textContent).toBe(achat);
  });

  it('chaque réponse alimente la notion « soustraction » par la règle partagée : 4 sur 5 → « acquise »', async () => {
    const utilisateur = userEvent.setup();
    const jeu = await ouvrir(utilisateur);
    for (let i = 1; i <= 5; i += 1) {
      if (i === 2) {
        await poser(utilisateur, [...exempleMonnaie(monnaie()), 1]);
        await utilisateur.click(screen.getByRole('button', { name: 'Valider' }));
        await utilisateur.click(screen.getByRole('button', { name: 'Solution' }));
        await utilisateur.click(screen.getByRole('button', { name: 'Suivant' }));
      } else {
        await rendreJuste(utilisateur);
      }
    }
    jeu.unmount();
    appels.length = 0;
    rendreApp('/progression');
    const ligne = await screen.findByTestId('progres-soustraction');
    expect(ligne.querySelector('.notion').dataset.etat).toBe('acquise');
    expect(appels.some(({ serie, etat }) => serie?.bonnes === 4 && serie?.niveau === 1 && etat === 'acquise')).toBe(true);
    expect(screen.queryByTestId('progres-monnaie')).toBeNull();
  });
});
