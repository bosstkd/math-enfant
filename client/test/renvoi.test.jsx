import { act, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CLE_ENVOIS, enregistrerNiveau, envoisEnAttente } from '../src/services/progression.js';
import { enregistrerOperationsActives, reglagesEnAttente } from '../src/services/reglages.js';
import { demarrerRenvoiAutomatique, relancerEnvois } from '../src/services/renvoi.js';
import { rendreApp } from './rendu.jsx';

const ok = () => Promise.resolve(new Response('{"version":1}', { status: 200 }));
const putsProgression = () => fetch.mock.calls.filter(([url, o]) => o?.method === 'PUT' && /\/progression\/[a-z]+$/.test(url));

// Série jouée hors ligne : elle reste dans la file d'envois.
async function serieHorsLigne() {
  await enregistrerNiveau('addition', 2, { niveau: 1, bonnes: 4 });
  expect(envoisEnAttente()).toHaveLength(1);
}

let arreter;
afterEach(() => arreter?.());

describe('Renvoi automatique des enregistrements en attente', () => {
  it('rien en attente : aucun appel réseau', async () => {
    await relancerEnvois();
    expect(fetch).not.toHaveBeenCalled();
  });

  it('retour du réseau (online) : la série en attente est renvoyée sans attendre la fin de série suivante', async () => {
    await serieHorsLigne();
    arreter = demarrerRenvoiAutomatique();
    fetch.mockImplementation(ok);
    fetch.mockClear();
    await act(async () => {
      window.dispatchEvent(new Event('online'));
    });
    await waitFor(() => expect(envoisEnAttente()).toEqual([]));
    expect(putsProgression()).toHaveLength(1);
    expect(JSON.parse(putsProgression()[0][1].body)).toMatchObject({ niveau: 2, serie: { niveau: 1, bonnes: 4 } });
  });

  it('application de nouveau visible : renvoi', async () => {
    await serieHorsLigne();
    arreter = demarrerRenvoiAutomatique();
    fetch.mockImplementation(ok);
    document.dispatchEvent(new Event('visibilitychange'));
    await waitFor(() => expect(envoisEnAttente()).toEqual([]));
  });

  it('toujours hors ligne : la série reste en attente, rien n’est perdu', async () => {
    await serieHorsLigne();
    arreter = demarrerRenvoiAutomatique();
    window.dispatchEvent(new Event('online'));
    await relancerEnvois();
    expect(envoisEnAttente()).toHaveLength(1);
  });

  it('serveur en panne (5xx) puis rétabli : renvoyé au retour suivant', async () => {
    await serieHorsLigne();
    fetch.mockImplementation(() => Promise.resolve(new Response('', { status: 503 })));
    await relancerEnvois();
    expect(envoisEnAttente()).toHaveLength(1);
    fetch.mockImplementation(ok);
    await relancerEnvois();
    expect(envoisEnAttente()).toEqual([]);
  });

  it('réglages parent en attente : renvoyés aussi', async () => {
    await enregistrerOperationsActives(['addition', 'division']);
    expect(reglagesEnAttente()).toBe(true);
    fetch.mockImplementation(ok);
    fetch.mockClear();
    await relancerEnvois();
    expect(reglagesEnAttente()).toBe(false);
    const [url, options] = fetch.mock.calls[0];
    expect(url).toMatch(/\/reglages$/);
    expect(JSON.parse(options.body)).toEqual({ operationsActives: ['addition', 'division'] });
  });

  it('désabonnement : plus aucun renvoi', async () => {
    await serieHorsLigne();
    demarrerRenvoiAutomatique()();
    fetch.mockClear();
    window.dispatchEvent(new Event('online'));
    document.dispatchEvent(new Event('visibilitychange'));
    expect(fetch).not.toHaveBeenCalled();
  });

  it('sans minuterie : aucun setTimeout/setInterval', async () => {
    await serieHorsLigne();
    const minuteries = [vi.spyOn(globalThis, 'setTimeout'), vi.spyOn(globalThis, 'setInterval')];
    arreter = demarrerRenvoiAutomatique();
    window.dispatchEvent(new Event('online'));
    await relancerEnvois();
    for (const m of minuteries) {
      expect(m).not.toHaveBeenCalled();
      m.mockRestore();
    }
  });
});

describe('Renvoi automatique dans l’application', () => {
  it('au démarrage : une série restée en attente est envoyée dès l’ouverture', async () => {
    localStorage.setItem(
      CLE_ENVOIS,
      JSON.stringify([{ id: '3f2b8c1e-9a4d-4e6f-8b2a-1c3d5e7f9a0b', operation: 'division', niveau: 2, serie: { niveau: 2, bonnes: 5 } }]),
    );
    fetch.mockImplementation(ok);
    rendreApp('/');
    await waitFor(() => expect(envoisEnAttente()).toEqual([]));
    expect(putsProgression()[0][0]).toMatch(/\/progression\/division$/);
  });

  it('changement d’écran : renvoi de ce qui a échoué entre-temps', async () => {
    const utilisateur = userEvent.setup();
    rendreApp('/progression');
    await serieHorsLigne();
    fetch.mockImplementation(ok);
    // L'accueil ne synchronise pas la progression : seul le renvoi automatique envoie la série.
    await utilisateur.click(screen.getByRole('button', { name: /Accueil/ }));
    await waitFor(() => expect(envoisEnAttente()).toEqual([]));
  });
});
