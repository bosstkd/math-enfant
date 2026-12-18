// « La balance » : carte dans les espaces Addition et Soustraction (filtre du parent), énoncé (calcul à trou), plateaux
// et inclinaison, boutons « + » / « − » et « Vérifier », correction expliquée existante et mascotte, sons par le
// service, progression de la notion de l'opération, autocollant, reprise de partie.
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { MESSAGE_AUTOCOLLANT } from '../src/components/Exercice.jsx';
import { MESSAGES_BRAVO, MESSAGES_ENCOURAGEMENT } from '../src/logique/feedback.js';
import { MESSAGES_FIN } from '../src/logique/progression.js';
import { CONSIGNES_BALANCE, LIBELLE_CONTROLES, MESSAGE_BALANCE } from '../src/pages/Balance.jsx';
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
vi.mock('../src/services/sons.js', async (original) => {
  const vrai = await original();
  return { ...vrai, jouerSon: vi.fn(), demarrerSons: vi.fn(() => () => {}) };
});
const { jouerSon } = await import('../src/services/sons.js');
const sonsJoues = () => jouerSon.mock.calls.map(([nom]) => nom);

const activer = (operations) => localStorage.setItem(cle(CLE_REGLAGES), JSON.stringify({ operationsActives: operations, version: 1 }));
function exerciceCourant(op = 'addition') {
  const partie = JSON.parse(localStorage.getItem(cleParties()))[`balance-${op}`];
  return partie.serie[partie.index];
}
const controles = () => screen.getByRole('group', { name: LIBELLE_CONTROLES });
const plus = () => within(controles()).getByRole('button', { name: 'Ajouter un objet' });
const moins = () => within(controles()).getByRole('button', { name: 'Retirer un objet' });
const balance = () => screen.getByTestId('balance');

// Pose `cible` objets sur le plateau de droite, un à la fois.
async function poser(u, cible) {
  let actuel = Number(screen.getByTestId('nombre-droite').textContent);
  while (actuel < cible) {
    await u.click(plus());
    actuel += 1;
  }
  while (actuel > cible) {
    await u.click(moins());
    actuel -= 1;
  }
}
async function repondreJuste(u, op = 'addition') {
  await poser(u, exerciceCourant(op).fixe);
  await u.click(screen.getByRole('button', { name: 'Vérifier' }));
  await u.click(screen.getByRole('button', { name: 'Suivant' }));
}
async function repondreSansEquilibre(u) {
  await u.click(screen.getByRole('button', { name: 'Vérifier' }));
}

beforeEach(() => jouerSon.mockClear());

describe('Carte « La balance »', () => {
  it.each(['addition', 'soustraction'])('apparaît dans l’espace %s et ouvre le jeu', async (op) => {
    const u = userEvent.setup();
    rendreApp(`/operation/${op}`);
    await u.click(screen.getByRole('button', { name: /La balance/ }));
    expect(screen.getByRole('heading', { level: 1, name: /La balance/ })).toBeInTheDocument();
    expect(screen.getByText(MESSAGE_BALANCE)).toBeInTheDocument();
    expect(screen.getByTestId('enonce-balance')).toBeInTheDocument();
  });

  it.each(['multiplication', 'division'])('absente de l’espace %s ; sa route renvoie à l’accueil', (op) => {
    const rendu = rendreApp(`/operation/${op}`);
    expect(screen.queryByRole('button', { name: /La balance/ })).toBeNull();
    rendu.unmount();
    rendreApp(`/operation/${op}/balance`);
    expect(screen.queryByTestId('enonce-balance')).toBeNull();
    expect(screen.getByRole('navigation', { name: 'Choisir une opération' })).toBeInTheDocument();
  });

  it.each([
    ['addition', ['soustraction']],
    ['soustraction', ['addition']],
  ])('%s désactivée par le parent : jeu masqué, retour à l’accueil ; l’autre reste proposé', (op, actives) => {
    activer(actives);
    const rendu = rendreApp(`/operation/${op}/balance`);
    expect(screen.queryByTestId('enonce-balance')).toBeNull();
    expect(screen.getByRole('navigation', { name: 'Choisir une opération' })).toBeInTheDocument();
    rendu.unmount();
    rendreApp(`/operation/${actives[0]}`);
    expect(screen.getByRole('button', { name: /La balance/ })).toBeInTheDocument();
  });
});

describe('Énoncé, plateaux et inclinaison', () => {
  it('addition : calcul à trou, plateau fixe à gauche, la balance penche à gauche puis s’équilibre ; sans lien, champ ni chrono', async () => {
    const u = userEvent.setup();
    const { container } = rendreApp('/operation/addition/balance');
    const e = exerciceCourant();
    expect(screen.getByTestId('consigne-balance')).toHaveTextContent(CONSIGNES_BALANCE.ajouter);
    expect(screen.getByTestId('calcul-balance')).toHaveTextContent(`${e.depart} + ? = ${e.fixe}`);
    expect(within(screen.getByTestId('plateau-gauche')).getAllByTestId('objet-balance')).toHaveLength(e.fixe);
    expect(within(screen.getByTestId('plateau-droite')).getAllByTestId('objet-balance')).toHaveLength(e.depart);
    expect(balance()).toHaveAttribute('data-penche', 'gauche');
    expect(Number(balance().dataset.angle)).toBeLessThan(0);
    expect(moins()).toBeDisabled(); // les objets du départ restent
    await u.click(plus());
    expect(screen.getByTestId('nombre-droite')).toHaveTextContent(String(e.depart + 1));
    expect(screen.getByTestId('plateau-droite').querySelectorAll('.balance__objet--ajoute')).toHaveLength(1);
    await poser(u, e.fixe);
    expect(balance()).toHaveAttribute('data-penche', 'equilibre');
    expect(screen.getByTestId('fleau').style.transform).toBe('rotate(0deg)');
    await u.click(plus());
    expect(balance()).toHaveAttribute('data-penche', 'droite');
    expect(container.querySelector('a, input, iframe')).toBeNull();
    expect(container.textContent).not.toMatch(/chrono|score|points|pub|classement/i);
  });

  it('soustraction : trop d’objets à droite, la balance penche à droite ; on retire jusqu’à l’équilibre', async () => {
    const u = userEvent.setup();
    rendreApp('/operation/soustraction/balance');
    const e = exerciceCourant('soustraction');
    expect(screen.getByTestId('consigne-balance')).toHaveTextContent(CONSIGNES_BALANCE.retirer);
    expect(screen.getByTestId('calcul-balance')).toHaveTextContent(`${e.depart} − ? = ${e.fixe}`);
    expect(balance()).toHaveAttribute('data-penche', 'droite');
    expect(plus()).toBeDisabled();
    await poser(u, e.fixe);
    expect(balance()).toHaveAttribute('data-penche', 'equilibre');
    expect(within(screen.getByTestId('plateau-droite')).getAllByTestId('objet-balance')).toHaveLength(e.fixe);
  });

  it('niveau 3 : au plus 20 objets par plateau, « + » bloqué à 20', async () => {
    localStorage.setItem(cle(CLE_NIVEAUX), JSON.stringify({ addition: 3 }));
    const u = userEvent.setup();
    rendreApp('/operation/addition/balance');
    const e = exerciceCourant();
    expect(e.fixe).toBeGreaterThanOrEqual(11);
    expect(e.fixe).toBeLessThanOrEqual(20);
    await poser(u, 20);
    expect(plus()).toBeDisabled();
    expect(within(screen.getByTestId('plateau-droite')).getAllByTestId('objet-balance')).toHaveLength(20);
  });
});

describe('Vérifier et correction', () => {
  it('équilibre : bravo, Pilou contente, son « bravo », solution du calcul à trou', async () => {
    const u = userEvent.setup();
    rendreApp('/operation/addition/balance');
    const e = exerciceCourant();
    await poser(u, e.fixe);
    await u.click(screen.getByRole('button', { name: 'Vérifier' }));
    const zone = screen.getByRole('region', { name: 'Correction' });
    expect(MESSAGES_BRAVO.some((m) => within(zone).queryByText(m))).toBe(true);
    expect(zone.querySelector('.mascotte').dataset.expression).toBe('contente');
    expect(sonsJoues()).toContain('bravo');
  });

  it('sans équilibre : encouragement, son doux, indice sans le résultat ; Solution → calcul complet ; « Réessayer » retrouve le plateau', async () => {
    const u = userEvent.setup();
    rendreApp('/operation/soustraction/balance');
    const e = exerciceCourant('soustraction');
    // Un objet retiré, sauf si cela suffit déjà à équilibrer : la balance reste penchée.
    const retires = e.depart - 1 > e.fixe ? 1 : 0;
    if (retires) await u.click(moins());
    await repondreSansEquilibre(u);
    const zone = screen.getByRole('region', { name: 'Correction' });
    expect(MESSAGES_ENCOURAGEMENT.some((m) => within(zone).queryByText(m))).toBe(true);
    expect(zone.textContent).not.toMatch(MOTS_NEGATIFS);
    expect(zone.querySelector('.mascotte').dataset.expression).toBe('encourageante');
    expect(sonsJoues()).toContain('encourage');
    expect(screen.getByTestId('solution').textContent).toBe(`${e.depart} − ? = ${e.fixe}`);
    expect(screen.queryByTestId('retenue')).toBeNull();
    await u.click(screen.getByRole('button', { name: 'Réessayer' }));
    expect(screen.getByTestId('nombre-droite')).toHaveTextContent(String(e.depart - retires));
    await repondreSansEquilibre(u);
    await u.click(screen.getByRole('button', { name: 'Solution' }));
    expect(screen.getByTestId('solution').textContent).toBe(`${e.depart} − ${e.resultat} = ${e.fixe}`);
  });

  it('aucune limite d’essais', async () => {
    const u = userEvent.setup();
    rendreApp('/operation/addition/balance');
    for (let i = 0; i < 4; i += 1) {
      await repondreSansEquilibre(u);
      await u.click(screen.getByRole('button', { name: 'Réessayer' }));
    }
    await poser(u, exerciceCourant().fixe);
    await u.click(screen.getByRole('button', { name: 'Vérifier' }));
    expect(MESSAGES_BRAVO.some((m) => screen.queryByText(m))).toBe(true);
  });
});

describe('Progression et autocollant', () => {
  it('série terminée : notion « addition » (niveau, série, cumul, envoi) et autocollant ; partie effacée', async () => {
    const u = userEvent.setup();
    rendreApp('/operation/addition/balance');
    for (let i = 1; i <= 5; i += 1) {
      expect(screen.getByRole('list', { name: `Calcul ${i} sur 5` })).toBeInTheDocument();
      await repondreJuste(u);
    }
    expect(screen.getByText(MESSAGES_FIN.monte)).toBeInTheDocument();
    expect(screen.getByTestId('autocollant-gagne')).toHaveTextContent(MESSAGE_AUTOCOLLANT);
    expect(sonsJoues()).toContain('fanfare');
    expect(Object.values(JSON.parse(localStorage.getItem(cle(CLE_ALBUM))))).toEqual([1]);
    expect(JSON.parse(localStorage.getItem(cle(CLE_NIVEAUX))).addition).toBe(2);
    const series = JSON.parse(localStorage.getItem(cle(CLE_SERIES)));
    expect(series.addition).toMatchObject({ niveau: 1, bonnes: 5 });
    expect(series).not.toHaveProperty('balance');
    expect(JSON.parse(localStorage.getItem(cle(CLE_TOTAUX))).addition).toEqual({ bonnes: 5, exercices: 5 });
    const put = fetch.mock.calls.find(([, o]) => o?.method === 'PUT');
    expect(put[0]).toBe(`/api/profils/${PROFIL_TEST}/progression/addition`);
    expect(JSON.parse(localStorage.getItem(cleParties()) ?? '{}')).not.toHaveProperty('balance-addition');
  });

  it('3 sur 5 en soustraction : notion « à revoir » par la règle partagée, autocollant quand même', async () => {
    const u = userEvent.setup();
    const jeu = rendreApp('/operation/soustraction/balance');
    for (let i = 1; i <= 5; i += 1) {
      if (i <= 2) {
        await repondreSansEquilibre(u);
        await u.click(screen.getByRole('button', { name: 'Solution' }));
        await u.click(screen.getByRole('button', { name: 'Suivant' }));
      } else {
        await repondreJuste(u, 'soustraction');
      }
    }
    expect(screen.getByTestId('autocollant-gagne')).toBeInTheDocument();
    expect(JSON.parse(localStorage.getItem(cle(CLE_NIVEAUX)) ?? '{}').soustraction ?? 1).toBe(1);
    jeu.unmount();
    appels.length = 0;
    rendreApp('/progression');
    const ligneProgres = await screen.findByTestId('progres-soustraction');
    expect(ligneProgres.querySelector('.notion').dataset.etat).toBe('a-revoir');
    expect(appels.some(({ serie, etat }) => serie?.bonnes === 3 && etat === 'a-revoir')).toBe(true);
    expect(screen.queryByTestId('progres-balance')).toBeNull();
  });

  it('série quittée : reprise au même calcul avec les objets posés, rien d’enregistré avant la fin', async () => {
    const u = userEvent.setup();
    const premiere = rendreApp('/operation/addition/balance');
    await repondreJuste(u);
    const calcul = screen.getByTestId('calcul-balance').textContent;
    await u.click(plus());
    const pose = screen.getByTestId('nombre-droite').textContent;
    premiere.unmount();
    expect(localStorage.getItem(cle(CLE_SERIES))).toBeNull();
    rendreApp('/operation/addition/balance');
    expect(screen.getByRole('list', { name: 'Calcul 2 sur 5' })).toBeInTheDocument();
    expect(screen.getByTestId('calcul-balance').textContent).toBe(calcul);
    expect(screen.getByTestId('nombre-droite').textContent).toBe(pose);
  });
});
