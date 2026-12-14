import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it } from 'vitest';
import PlateauDizaines from '../src/components/PlateauDizaines.jsx';
import { MESSAGES_DIZAINES, PLATEAU_VIDE } from '../src/logique/dizaines.js';
import { MESSAGES_BRAVO, MESSAGES_ENCOURAGEMENT } from '../src/logique/feedback.js';
import { MESSAGES_FIN } from '../src/logique/progression.js';
import { CLE_ENVOIS, CLE_SERIES, seriesLocales } from '../src/services/progression.js';
import { CLE_REGLAGES } from '../src/services/reglages.js';
import { CLE_MODE_DIZAINES, CLE_PARTIES } from '../src/services/parties.js';
import { rendreApp } from './rendu.jsx';

const activer = (operations) => localStorage.setItem(CLE_REGLAGES, JSON.stringify({ operationsActives: operations, version: 1 }));
const carte = () => screen.queryByRole('button', { name: /Dizaines et unités/ });
const cible = () => Number(screen.getByTestId('nombre-cible').textContent);
const plateau = () => within(screen.getByTestId('plateau'));
const echapper = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const bravo = () => screen.getByText(new RegExp(MESSAGES_BRAVO.map(echapper).join('|')));

async function poser(utilisateur, dizaines, unites) {
  for (let i = 0; i < dizaines; i += 1) await utilisateur.click(screen.getByRole('button', { name: 'Poser une barre' }));
  for (let i = 0; i < unites; i += 1) await utilisateur.click(screen.getByRole('button', { name: 'Poser un cube' }));
}

// Répond juste à l'énoncé affiché, quel que soit le mode.
async function repondreJuste(utilisateur) {
  const enonce = screen.getByTestId('enonce-dizaines');
  const assemblage = within(enonce).queryByTestId('assemblage');
  if (assemblage) {
    const n = 10 * within(assemblage).queryAllByTestId('barre').length + within(assemblage).queryAllByTestId('cube').length;
    await utilisateur.click(within(screen.getByRole('group', { name: 'Réponses' })).getByRole('button', { name: String(n) }));
    return;
  }
  const n = cible();
  if (screen.queryByRole('group', { name: 'Dizaines' })) {
    for (let i = 0; i < Math.floor(n / 10); i += 1) await utilisateur.click(screen.getByRole('button', { name: 'Ajouter une dizaine' }));
    for (let i = 0; i < n % 10; i += 1) await utilisateur.click(screen.getByRole('button', { name: 'Ajouter une unité' }));
  } else {
    await poser(utilisateur, Math.floor(n / 10), n % 10);
  }
  await utilisateur.click(screen.getByRole('button', { name: 'Valider' }));
}

describe('Accès au jeu « Dizaines et unités »', () => {
  it('carte visible à l’accueil par défaut, ouvre le jeu', async () => {
    const utilisateur = userEvent.setup();
    rendreApp('/');
    await utilisateur.click(carte());
    expect(screen.getByRole('heading', { level: 1, name: /Dizaines et unités/ })).toBeInTheDocument();
    expect(screen.getByText(MESSAGES_DIZAINES.composer)).toBeInTheDocument();
  });

  it.each([
    [['addition'], true],
    [['soustraction'], true],
    [['multiplication', 'division'], false],
  ])('opérations actives %j : carte visible = %s', (actives, visible) => {
    activer(actives);
    rendreApp('/');
    expect(Boolean(carte())).toBe(visible);
  });

  it('ni addition ni soustraction : l’adresse /dizaines ramène à l’accueil', () => {
    activer(['multiplication']);
    rendreApp('/dizaines');
    expect(screen.getByRole('navigation', { name: 'Choisir une opération' })).toBeInTheDocument();
  });
});

describe('Plateau et réserve', () => {
  function Hote() {
    const [v, setV] = useState(PLATEAU_VIDE);
    return <PlateauDizaines valeur={v} onChange={setV} />;
  }

  it('toucher la réserve pose, toucher le plateau retire ; 9 barres et 9 cubes au plus', async () => {
    const utilisateur = userEvent.setup();
    render(<Hote />);
    await poser(utilisateur, 10, 10);
    expect(plateau().getAllByRole('button', { name: 'Retirer une barre' })).toHaveLength(9);
    expect(plateau().getAllByRole('button', { name: 'Retirer un cube' })).toHaveLength(9);
    expect(screen.getByRole('button', { name: 'Poser une barre' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Poser un cube' })).toBeDisabled();
    await utilisateur.click(plateau().getAllByRole('button', { name: 'Retirer une barre' })[0]);
    expect(plateau().getAllByRole('button', { name: 'Retirer une barre' })).toHaveLength(8);
    expect(screen.getByRole('button', { name: 'Poser une barre' })).toBeEnabled();
    // le nombre construit n'est jamais affiché
    expect(screen.getByTestId('plateau').textContent).toBe('');
  });
});

describe('Modes du jeu', () => {
  it('Composer : bonne construction → bravo et bon assemblage', async () => {
    const utilisateur = userEvent.setup();
    rendreApp('/dizaines');
    const n = cible();
    await repondreJuste(utilisateur);
    expect(bravo()).toBeInTheDocument();
    const assemblage = screen.getByTestId('assemblage');
    expect(within(assemblage).queryAllByTestId('barre')).toHaveLength(Math.floor(n / 10));
    expect(within(assemblage).queryAllByTestId('cube')).toHaveLength(n % 10);
    expect(screen.getByTestId('solution').textContent).toContain(`${n} = `);
  });

  it('Composer : construction à revoir → indice sans assemblage, puis solution avec le bon assemblage', async () => {
    const utilisateur = userEvent.setup();
    rendreApp('/dizaines');
    const n = cible();
    await poser(utilisateur, 0, n % 10 === 9 ? 1 : n % 10 + 1);
    await utilisateur.click(screen.getByRole('button', { name: 'Valider' }));
    expect(screen.getByText(new RegExp(MESSAGES_ENCOURAGEMENT.map(echapper).join('|')))).toBeInTheDocument();
    expect(screen.queryByTestId('assemblage')).toBeNull();
    expect(screen.getByTestId('solution').textContent).toBe(`${n} = ? dizaines + ? unités`);
    await utilisateur.click(screen.getByRole('button', { name: 'Solution' }));
    const assemblage = screen.getByTestId('assemblage');
    expect(within(assemblage).queryAllByTestId('barre')).toHaveLength(Math.floor(n / 10));
    expect(within(assemblage).queryAllByTestId('cube')).toHaveLength(n % 10);
  });

  it('Composer : « Réessayer » garde le plateau construit pour le même nombre ; « Suivant » le vide', async () => {
    const utilisateur = userEvent.setup();
    rendreApp('/dizaines');
    const n = cible();
    await utilisateur.click(screen.getByRole('button', { name: 'Poser un cube' }));
    await utilisateur.click(screen.getByRole('button', { name: 'Valider' }));
    await utilisateur.click(screen.getByRole('button', { name: 'Réessayer' }));
    expect(cible()).toBe(n);
    expect(plateau().getAllByRole('button', { name: 'Retirer un cube' })).toHaveLength(1);
    await utilisateur.click(screen.getByRole('button', { name: 'Valider' }));
    await utilisateur.click(screen.getByRole('button', { name: 'Solution' }));
    await utilisateur.click(screen.getByRole('button', { name: 'Suivant' }));
    expect(plateau().queryAllByRole('button')).toHaveLength(0);
  });

  it('Décomposer : « Réessayer » garde les compteurs', async () => {
    const utilisateur = userEvent.setup();
    rendreApp('/dizaines');
    await utilisateur.click(screen.getByRole('button', { name: /Décomposer/ }));
    await utilisateur.click(screen.getByRole('button', { name: 'Ajouter une unité' }));
    await utilisateur.click(screen.getByRole('button', { name: 'Ajouter une unité' }));
    await utilisateur.click(screen.getByRole('button', { name: 'Valider' }));
    await utilisateur.click(screen.getByRole('button', { name: 'Réessayer' }));
    expect(within(screen.getByRole('group', { name: 'Unités' })).getByTestId('valeur')).toHaveTextContent('2');
    expect(within(screen.getByRole('group', { name: 'Dizaines' })).getByTestId('valeur')).toHaveTextContent('0');
  });

  it('partie quittée : reprise dans le même mode, au même nombre, compteurs compris ; terminée → effacée', async () => {
    const utilisateur = userEvent.setup();
    const premier = rendreApp('/dizaines');
    await utilisateur.click(screen.getByRole('button', { name: /Décomposer/ }));
    await repondreJuste(utilisateur);
    await utilisateur.click(screen.getByRole('button', { name: 'Suivant' }));
    const nombre = cible();
    await utilisateur.click(screen.getByRole('button', { name: 'Ajouter une unité' }));
    premier.unmount();
    expect(localStorage.getItem(CLE_SERIES)).toBeNull();

    rendreApp('/dizaines');
    // Le jeu rouvre sur le dernier mode touché (Décomposer) : sa partie est reprise sans rien toucher.
    expect(screen.getByRole('button', { name: /Décomposer/ })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('list', { name: 'Calcul 2 sur 5' })).toBeInTheDocument();
    expect(cible()).toBe(nombre);
    expect(within(screen.getByRole('group', { name: 'Unités' })).getByTestId('valeur')).toHaveTextContent('1');
    await utilisateur.click(screen.getByRole('button', { name: 'Enlever une unité' }));
    for (let i = 2; i <= 5; i += 1) {
      await repondreJuste(utilisateur);
      await utilisateur.click(screen.getByRole('button', { name: 'Suivant' }));
    }
    expect(seriesLocales().dizaines).toMatchObject({ niveau: 1, bonnes: 5 });
    expect(JSON.parse(localStorage.getItem(CLE_PARTIES))).not.toHaveProperty('dizaines-decomposer');
  });

  it('mode retenu : rouvre sur le dernier mode touché ; la partie des autres modes reste gardée à part', async () => {
    const utilisateur = userEvent.setup();
    const premier = rendreApp('/dizaines');
    expect(screen.getByRole('button', { name: /Composer/ })).toHaveAttribute('aria-pressed', 'true');
    await repondreJuste(utilisateur);
    await utilisateur.click(screen.getByRole('button', { name: 'Suivant' }));
    await utilisateur.click(screen.getByRole('button', { name: /Lire/ }));
    premier.unmount();
    expect(localStorage.getItem(CLE_MODE_DIZAINES)).toBe('lire');

    const second = rendreApp('/dizaines');
    expect(screen.getByRole('button', { name: /Lire/ })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByText(MESSAGES_DIZAINES.lire)).toBeInTheDocument();
    await utilisateur.click(screen.getByRole('button', { name: /Composer/ }));
    expect(screen.getByRole('list', { name: 'Calcul 2 sur 5' })).toBeInTheDocument();
    second.unmount();

    // valeur illisible : « Composer »
    localStorage.setItem(CLE_MODE_DIZAINES, 'inconnu');
    rendreApp('/dizaines');
    expect(screen.getByRole('button', { name: /Composer/ })).toHaveAttribute('aria-pressed', 'true');
  });

  it('Lire : un assemblage et 3 gros boutons de réponse', async () => {
    const utilisateur = userEvent.setup();
    rendreApp('/dizaines');
    await utilisateur.click(screen.getByRole('button', { name: /Lire/ }));
    expect(screen.getByRole('button', { name: /Lire/ })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByText(MESSAGES_DIZAINES.lire)).toBeInTheDocument();
    expect(within(screen.getByRole('group', { name: 'Réponses' })).getAllByRole('button')).toHaveLength(3);
    await repondreJuste(utilisateur);
    expect(bravo()).toBeInTheDocument();
  });

  it('Décomposer : compteurs de dizaines et d’unités (0 à 9), puis Valider', async () => {
    const utilisateur = userEvent.setup();
    rendreApp('/dizaines');
    await utilisateur.click(screen.getByRole('button', { name: /Décomposer/ }));
    expect(screen.getByRole('button', { name: 'Enlever une dizaine' })).toBeDisabled();
    await repondreJuste(utilisateur);
    expect(bravo()).toBeInTheDocument();
  });

  it('fin de série : progression « dizaines » enregistrée et niveau suivant', async () => {
    const utilisateur = userEvent.setup();
    rendreApp('/dizaines');
    for (let i = 0; i < 5; i += 1) {
      await repondreJuste(utilisateur);
      await utilisateur.click(screen.getByRole('button', { name: 'Suivant' }));
    }
    expect(screen.getByText(MESSAGES_FIN.monte)).toBeInTheDocument();
    expect(seriesLocales().dizaines).toMatchObject({ niveau: 1, bonnes: 5 });
    expect(JSON.parse(localStorage.getItem(CLE_ENVOIS)).at(-1)).toMatchObject({ operation: 'dizaines', niveau: 2 });
    expect(screen.getByRole('img', { name: 'Niveau 2 sur 3' })).toBeInTheDocument();
  });

  it('« Mes progrès » affiche la notion à revoir après une série à 3 sur 5', () => {
    localStorage.setItem(CLE_SERIES, JSON.stringify({ dizaines: { niveau: 1, bonnes: 3, le: '2026-12-01T10:00:00.000Z' } }));
    rendreApp('/progression');
    expect(screen.getByTestId('progres-dizaines').querySelector('.notion').dataset.etat).toBe('a-revoir');
  });
});
