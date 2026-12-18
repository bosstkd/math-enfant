// « Le panier » : sachets (espace Multiplication) et partage (espace Division), au toucher ; validation des
// sachets identiques et du partage équitable, correction objets à l'appui, filtre du parent, progression des notions
// existantes (règle partagée espionnée) et autocollant.
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi, beforeEach } from 'vitest';
import { MESSAGE_AUTOCOLLANT } from '../src/components/Exercice.jsx';
import { MESSAGES_BRAVO, MESSAGES_ENCOURAGEMENT } from '../src/logique/feedback.js';
import { MESSAGES_FIN } from '../src/logique/progression.js';
import { MESSAGE_PARTAGE, MESSAGE_SACHETS } from '../src/pages/Panier.jsx';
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

const activer = (operations) => localStorage.setItem(cle(CLE_REGLAGES), JSON.stringify({ operationsActives: operations, version: 1 }));
const reserve = () => within(screen.getByRole('list', { name: 'Réserve' })).queryAllByRole('button');
const nbSachets = () => screen.getAllByTestId('sachet').length;
const parSachet = () => Number(screen.getByTestId('par-sachet').textContent);
const nbPersonnages = () => screen.getAllByTestId('personnage').length;
const reponse = (n) => within(screen.getByRole('group', { name: 'Réponses' })).getByRole('button', { name: String(n) });

// Prend `n` objets de la réserve puis touche le receveur (« Sachet i » ou « Enfant i »).
async function poser(u, n, receveur) {
  for (let i = 0; i < n; i += 1) await u.click(reserve()[i]);
  await u.click(screen.getByRole('button', { name: receveur, exact: true }));
}

async function remplirSachets(u, parSac = parSachet()) {
  const n = nbSachets();
  for (let s = 1; s <= n; s += 1) await poser(u, parSac, `Sachet ${s}`);
}

async function partager(u) {
  const p = nbPersonnages();
  const chacun = reserve().length / p;
  for (let s = 1; s <= p; s += 1) await poser(u, chacun, `Enfant ${s}`);
  return chacun;
}

async function sachetsJustes(u) {
  const total = nbSachets() * parSachet();
  await remplirSachets(u);
  await u.click(reponse(total));
  await u.click(screen.getByRole('button', { name: 'Suivant' }));
}

describe('Carte « Le panier »', () => {
  it.each([
    ['multiplication', MESSAGE_SACHETS, 'enonce-sachets'],
    ['division', MESSAGE_PARTAGE, 'enonce-partage'],
  ])('apparaît dans l’espace %s et ouvre son mode', async (op, message, testid) => {
    const u = userEvent.setup();
    rendreApp(`/operation/${op}`);
    await u.click(screen.getByRole('button', { name: /Le panier/ }));
    expect(screen.getByRole('heading', { level: 1, name: /Le panier/ })).toBeInTheDocument();
    expect(screen.getByText(message)).toBeInTheDocument();
    expect(screen.getByTestId(testid)).toBeInTheDocument();
  });

  it.each(['addition', 'soustraction'])('absente de l’espace %s (route redirigée)', (op) => {
    rendreApp(`/operation/${op}`);
    expect(screen.queryByRole('button', { name: /Le panier/ })).toBeNull();
  });

  it.each([
    ['multiplication', ['division']],
    ['division', ['multiplication']],
  ])('%s désactivée par le parent : mode masqué, retour à l’accueil', (op, actives) => {
    activer(actives);
    rendreApp(`/operation/${op}/panier`);
    expect(screen.queryByRole('heading', { name: /Le panier/ })).toBeNull();
    expect(screen.getByRole('button', { name: new RegExp(actives[0], 'i') })).toBeInTheDocument();
  });

  it('l’autre mode reste proposé quand une seule opération est désactivée', () => {
    activer(['division']);
    rendreApp('/operation/division/panier');
    expect(screen.getByTestId('enonce-partage')).toBeInTheDocument();
  });
});

describe('Mode sachets', () => {
  it('écran : objets illustrés, sachets et 3 réponses ; gros boutons au toucher, sans lien, champ ni chrono', () => {
    const { container } = rendreApp('/operation/multiplication/panier');
    const n = nbSachets();
    const k = parSachet();
    expect(n).toBeGreaterThanOrEqual(2);
    expect(reserve()).toHaveLength(n * k);
    expect(reserve()[0].querySelector('svg.dessin')).not.toBeNull();
    expect(screen.getByTestId('consigne-sachets')).toHaveTextContent(`${k}dans chaque sachet`);
    expect(within(screen.getByRole('group', { name: 'Réponses' })).getAllByRole('button')).toHaveLength(3);
    expect(container.querySelector('a, input, iframe')).toBeNull();
    expect(container.textContent).not.toMatch(/chrono|score|points|pub/i);
  });

  it('toucher des objets puis un sachet les y pose ; toucher le contenu en reprend un', async () => {
    const u = userEvent.setup();
    rendreApp('/operation/multiplication/panier');
    const avant = reserve().length;
    await u.click(reserve()[0]);
    expect(reserve()[0]).toHaveAttribute('aria-pressed', 'true');
    await u.click(reserve()[1]);
    await u.click(screen.getByRole('button', { name: 'Sachet 1' }));
    expect(reserve()).toHaveLength(avant - 2);
    const contenu = screen.getAllByTestId('contenu-sachet')[0];
    expect(contenu).toHaveAttribute('data-nombre', '2');
    await u.click(screen.getByRole('button', { name: 'Reprendre un objet du sachet 1' }));
    expect(contenu).toHaveAttribute('data-nombre', '1');
    expect(reserve()).toHaveLength(avant - 1);
    expect(screen.getByRole('button', { name: 'Reprendre un objet du sachet 2' })).toBeDisabled();
  });

  it('sachets identiques de K et bon total : juste', async () => {
    const u = userEvent.setup();
    rendreApp('/operation/multiplication/panier');
    const total = nbSachets() * parSachet();
    await remplirSachets(u);
    await u.click(reponse(total));
    expect(MESSAGES_BRAVO.some((m) => screen.queryByText(m))).toBe(true);
  });

  it('bon total mais sachets différents : encouragement, puis sachets remplis et calcul écrit', async () => {
    const u = userEvent.setup();
    rendreApp('/operation/multiplication/panier');
    const n = nbSachets();
    const k = parSachet();
    // Tout dans le premier sachet : même total, sachets différents.
    await poser(u, n * k, 'Sachet 1');
    await u.click(reponse(n * k));
    const correction = screen.getByRole('region', { name: 'Correction' });
    expect(MESSAGES_ENCOURAGEMENT.some((m) => within(correction).queryByText(m))).toBe(true);
    expect(correction.textContent).not.toMatch(MOTS_NEGATIFS);
    const visuel = screen.getByTestId('correction-panier');
    const addition = Array(n).fill(k).join(' + ');
    expect(visuel).toHaveAttribute('aria-label', `${addition} = ?`);
    expect(screen.getByTestId('solution').textContent).toBe(`${n} × ${k} = ?`);
    expect(screen.queryByTestId('illustration')).toBeNull();

    await u.click(screen.getByRole('button', { name: 'Solution' }));
    const sachets = screen.getAllByTestId('correction-sachet');
    expect(sachets).toHaveLength(n);
    for (const s of sachets) expect(s.querySelectorAll('.correction-panier__objet')).toHaveLength(k);
    expect(screen.getByTestId('calcul-panier')).toHaveTextContent(`${addition} = ${n * k}`);
    expect(screen.getByTestId('solution').textContent).toBe(`${n} × ${k} = ${n * k}`);
  });

  it('« Réessayer » garde les sachets remplis', async () => {
    const u = userEvent.setup();
    rendreApp('/operation/multiplication/panier');
    const total = nbSachets() * parSachet();
    await remplirSachets(u);
    const autre = within(screen.getByRole('group', { name: 'Réponses' }))
      .getAllByRole('button')
      .find((b) => b.textContent !== String(total));
    await u.click(autre);
    await u.click(screen.getByRole('button', { name: 'Réessayer' }));
    expect(reserve()).toHaveLength(0);
    for (const c of screen.getAllByTestId('contenu-sachet')) expect(c).toHaveAttribute('data-nombre', String(parSachet()));
    await u.click(reponse(total));
    expect(MESSAGES_BRAVO.some((m) => screen.queryByText(m))).toBe(true);
  });

  it('série terminée : notion « multiplication » (niveau, série, cumul, envoi) et autocollant', async () => {
    const u = userEvent.setup();
    rendreApp('/operation/multiplication/panier');
    for (let i = 1; i <= 5; i += 1) {
      expect(screen.getByRole('list', { name: `Calcul ${i} sur 5` })).toBeInTheDocument();
      await sachetsJustes(u);
    }
    expect(screen.getByText(MESSAGES_FIN.monte)).toBeInTheDocument();
    expect(screen.getByTestId('autocollant-gagne')).toHaveTextContent(MESSAGE_AUTOCOLLANT);
    expect(Object.values(JSON.parse(localStorage.getItem(cle(CLE_ALBUM))))).toEqual([1]);
    expect(JSON.parse(localStorage.getItem(cle(CLE_NIVEAUX))).multiplication).toBe(2);
    const series = JSON.parse(localStorage.getItem(cle(CLE_SERIES)));
    expect(series.multiplication).toMatchObject({ niveau: 1, bonnes: 5 });
    expect(series).not.toHaveProperty('panier');
    expect(JSON.parse(localStorage.getItem(cle(CLE_TOTAUX))).multiplication).toEqual({ bonnes: 5, exercices: 5 });
    const put = fetch.mock.calls.find(([, o]) => o?.method === 'PUT');
    expect(put[0]).toBe(`/api/profils/${PROFIL_TEST}/progression/multiplication`);
    expect(JSON.parse(localStorage.getItem(cleParties()) ?? '{}')).not.toHaveProperty('panier-sachets');
  });

  it('série quittée : reprise au même calcul (partie « panier-sachets »)', async () => {
    const u = userEvent.setup();
    const premiere = rendreApp('/operation/multiplication/panier');
    await sachetsJustes(u);
    const consigne = screen.getByTestId('consigne-sachets').textContent;
    await u.click(reserve()[0]);
    expect(JSON.parse(localStorage.getItem(cleParties()))).toHaveProperty('panier-sachets');
    premiere.unmount();
    expect(localStorage.getItem(cle(CLE_SERIES))).toBeNull();
    rendreApp('/operation/multiplication/panier');
    expect(screen.getByRole('list', { name: 'Calcul 2 sur 5' })).toBeInTheDocument();
    expect(screen.getByTestId('consigne-sachets').textContent).toBe(consigne);
    expect(reserve()[0]).toHaveAttribute('aria-pressed', 'true');
  });
});

describe('Mode partage', () => {
  it('écran : objets à partager entre 2 à 5 enfants, nombre = réponse × enfants', () => {
    rendreApp('/operation/division/panier');
    const p = nbPersonnages();
    expect(p).toBeGreaterThanOrEqual(2);
    expect(p).toBeLessThanOrEqual(5);
    expect(reserve().length % p).toBe(0);
    expect(screen.getByText('Chacun reçoit ?')).toBeInTheDocument();
  });

  it('partage équitable et bonne réponse : juste', async () => {
    const u = userEvent.setup();
    rendreApp('/operation/division/panier');
    const chacun = await partager(u);
    expect(reserve()).toHaveLength(0);
    await u.click(reponse(chacun));
    expect(MESSAGES_BRAVO.some((m) => screen.queryByText(m))).toBe(true);
  });

  it('bonne réponse sans partage fait : encouragement, tas puis partage fait avec le calcul écrit', async () => {
    const u = userEvent.setup();
    rendreApp('/operation/division/panier');
    const p = nbPersonnages();
    const total = reserve().length;
    const chacun = total / p;
    await u.click(reponse(chacun));
    expect(MESSAGES_ENCOURAGEMENT.some((m) => screen.queryByText(m))).toBe(true);
    const visuel = screen.getByTestId('correction-panier');
    expect(visuel).toHaveAttribute('aria-label', `${total} ÷ ${p} = ?`);
    expect(screen.getByTestId('correction-tas').querySelectorAll('.correction-panier__objet')).toHaveLength(total);
    for (const el of screen.getAllByTestId('correction-personnage')) expect(el.querySelectorAll('.correction-panier__objet')).toHaveLength(0);

    await u.click(screen.getByRole('button', { name: 'Solution' }));
    expect(screen.queryByTestId('correction-tas')).toBeNull();
    const personnages = screen.getAllByTestId('correction-personnage');
    expect(personnages).toHaveLength(p);
    for (const el of personnages) expect(el.querySelectorAll('.correction-panier__objet')).toHaveLength(chacun);
    expect(screen.getByTestId('calcul-panier')).toHaveTextContent(`${total} ÷ ${p} = ${chacun}`);
  });

  it('chaque réponse alimente la notion « division » par la règle partagée : 4 sur 5 → « acquise » + autocollant', async () => {
    const u = userEvent.setup();
    const jeu = rendreApp('/operation/division/panier');
    for (let i = 1; i <= 5; i += 1) {
      if (i === 3) {
        // Partage inégal : réponse à revoir.
        await poser(u, reserve().length, 'Enfant 1');
        await u.click(within(screen.getByRole('group', { name: 'Réponses' })).getAllByRole('button')[0]);
        await u.click(screen.getByRole('button', { name: 'Solution' }));
      } else {
        const chacun = await partager(u);
        await u.click(reponse(chacun));
      }
      await u.click(screen.getByRole('button', { name: 'Suivant' }));
    }
    expect(screen.getByTestId('autocollant-gagne')).toBeInTheDocument();
    jeu.unmount();
    appels.length = 0;
    rendreApp('/progression');
    const ligne = await screen.findByTestId('progres-division');
    expect(ligne.querySelector('.notion').dataset.etat).toBe('acquise');
    expect(appels.some(({ serie, etat }) => serie?.bonnes === 4 && serie?.niveau === 1 && etat === 'acquise')).toBe(true);
    expect(screen.queryByTestId('progres-panier')).toBeNull();
  });
});
