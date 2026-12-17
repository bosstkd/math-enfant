import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { act, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi, beforeEach } from 'vitest';
import { CLE_ENVOIS, enregistrerNiveau, envoisEnAttente } from '../src/services/progression.js';
import { enregistrerOperationsActives, reglagesEnAttente } from '../src/services/reglages.js';
import { DELAIS_RENVOI_MS, delaiRenvoi, demarrerRenvoiAutomatique, relancerEnvois } from '../src/services/renvoi.js';
import { rendreApp } from './rendu.jsx';
import { PROFIL_TEST, cle, jouerAvecProfil } from './joueurTest.js';

// Story #258 : données de jeu du profil d'enfant actif (envoyées pour ce profil).
beforeEach(() => {
  jouerAvecProfil();
});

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
    expect(JSON.parse(options.body)).toEqual({ operationsActives: ['addition', 'division'], sons: true });
  });

  it('désabonnement : plus aucun renvoi', async () => {
    await serieHorsLigne();
    demarrerRenvoiAutomatique()();
    fetch.mockClear();
    window.dispatchEvent(new Event('online'));
    document.dispatchEvent(new Event('visibilitychange'));
    expect(fetch).not.toHaveBeenCalled();
  });

  it('rien en attente : aucune minuterie posée', async () => {
    const minuteries = [vi.spyOn(globalThis, 'setTimeout'), vi.spyOn(globalThis, 'setInterval')];
    arreter = demarrerRenvoiAutomatique();
    await relancerEnvois();
    for (const m of minuteries) {
      expect(m).not.toHaveBeenCalled();
      m.mockRestore();
    }
  });
});

// Minuterie simulée : les essais planifiés sont déclenchés à la main.
function fausseMinuterie() {
  const planifies = new Map();
  let prochain = 1;
  return {
    planifies,
    planifier: vi.fn((fn, ms) => {
      planifies.set(prochain, { fn, ms });
      return prochain++;
    }),
    annuler: vi.fn((id) => planifies.delete(id)),
    delais: () => [...planifies.values()].map((p) => p.ms),
    async declencher() {
      const [[id, { fn }]] = planifies;
      planifies.delete(id);
      await fn();
    },
  };
}

const enPanne = () => Promise.resolve(new Response('', { status: 503 }));

describe('Renvoi périodique (serveur en panne, réseau présent, même écran)', () => {
  it('seule minuterie de l’application : dans services/renvoi.js (aucune dans les écrans ni les exercices)', () => {
    const src = join(dirname(fileURLToPath(import.meta.url)), '..', 'src');
    const avecMinuterie = readdirSync(src, { recursive: true })
      .filter((f) => /\.(js|jsx)$/.test(f))
      .filter((f) => /\b(setTimeout|setInterval|requestAnimationFrame)\b/.test(readFileSync(join(src, f), 'utf8')))
      .map((f) => f.replaceAll('\\', '/'));
    expect(avecMinuterie).toEqual(['services/renvoi.js']);
  });

  it('délais croissants puis plafonnés à 5 minutes', () => {
    expect(DELAIS_RENVOI_MS[0]).toBe(15_000);
    expect([0, 1, 2, 3, 4, 5, 50].map(delaiRenvoi)).toEqual([15_000, 30_000, 60_000, 120_000, 300_000, 300_000, 300_000]);
  });

  it('5xx sans changer d’écran : renvoyé seul, de plus en plus espacé, jusqu’au succès ; puis plus de minuterie', async () => {
    await serieHorsLigne();
    const minuterie = fausseMinuterie();
    arreter = demarrerRenvoiAutomatique(window, document, minuterie);
    fetch.mockImplementation(enPanne);
    await relancerEnvois();
    expect(minuterie.delais()).toEqual([15_000]);

    fetch.mockClear();
    await minuterie.declencher();
    expect(minuterie.delais()).toEqual([30_000]);
    expect(putsProgression()).toHaveLength(1); // nouvel essai, sans aucun événement
    expect(envoisEnAttente()).toHaveLength(1);

    fetch.mockImplementation(ok);
    await minuterie.declencher();
    expect(envoisEnAttente()).toEqual([]);
    expect(minuterie.planifies.size).toBe(0);
  });

  it('un seul essai planifié à la fois (relances par changement d’écran comprises)', async () => {
    await serieHorsLigne();
    const minuterie = fausseMinuterie();
    arreter = demarrerRenvoiAutomatique(window, document, minuterie);
    fetch.mockImplementation(enPanne);
    await relancerEnvois();
    await relancerEnvois();
    await relancerEnvois();
    expect(minuterie.planifies.size).toBe(1);
    expect(minuterie.annuler).toHaveBeenCalledTimes(2);
  });

  it('retour du réseau : les délais repartent du début', async () => {
    await serieHorsLigne();
    const minuterie = fausseMinuterie();
    arreter = demarrerRenvoiAutomatique(window, document, minuterie);
    fetch.mockImplementation(enPanne);
    await relancerEnvois();
    await relancerEnvois();
    expect(minuterie.delais()).toEqual([30_000]);
    window.dispatchEvent(new Event('online'));
    await waitFor(() => expect(minuterie.delais()).toEqual([15_000]));
  });

  it('hors ligne ou application cachée : aucune minuterie (les événements relanceront)', async () => {
    await serieHorsLigne();
    const minuterie = fausseMinuterie();
    const horsLigne = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    arreter = demarrerRenvoiAutomatique(window, document, minuterie);
    await relancerEnvois();
    expect(minuterie.planifier).not.toHaveBeenCalled();
    horsLigne.mockRestore();

    fetch.mockImplementation(enPanne);
    await relancerEnvois();
    expect(minuterie.planifies.size).toBe(1);
    const cachee = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden');
    document.dispatchEvent(new Event('visibilitychange'));
    expect(minuterie.planifies.size).toBe(0); // application cachée : essai annulé
    await relancerEnvois();
    expect(minuterie.planifies.size).toBe(0);
    cachee.mockRestore();
  });

  it('désabonnement : essai planifié annulé, plus rien de planifié', async () => {
    await serieHorsLigne();
    const minuterie = fausseMinuterie();
    const arret = demarrerRenvoiAutomatique(window, document, minuterie);
    fetch.mockImplementation(enPanne);
    await relancerEnvois();
    expect(minuterie.planifies.size).toBe(1);
    arret();
    expect(minuterie.planifies.size).toBe(0);
    await relancerEnvois();
    expect(minuterie.planifier).toHaveBeenCalledTimes(1);
  });

  it('réglages et album en attente : réessayés aussi', async () => {
    const minuterie = fausseMinuterie();
    arreter = demarrerRenvoiAutomatique(window, document, minuterie);
    fetch.mockImplementation(enPanne);
    await enregistrerOperationsActives(['addition']);
    await relancerEnvois();
    expect(reglagesEnAttente()).toBe(true);
    expect(minuterie.planifies.size).toBe(1);
    fetch.mockImplementation(ok);
    await minuterie.declencher();
    expect(reglagesEnAttente()).toBe(false);
    expect(minuterie.planifies.size).toBe(0);
  });
});

describe('Renvoi automatique dans l’application', () => {
  it('au démarrage : une série restée en attente est envoyée dès l’ouverture', async () => {
    localStorage.setItem(
      cle(CLE_ENVOIS),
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
