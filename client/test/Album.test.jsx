import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi, beforeEach } from 'vitest';
import Exercice, { MESSAGE_AUTOCOLLANT } from '../src/components/Exercice.jsx';
import { IDS_AUTOCOLLANTS } from '../src/data/autocollants.js';
import { trouverOperation } from '../src/data/operations.js';
import {
  CLE_ALBUM,
  CLE_ENVOIS_ALBUM,
  albumLocal,
  envoisAlbumEnAttente,
  gagnerAutocollant,
  synchroniserAlbum,
} from '../src/services/album.js';
import { relancerEnvois } from '../src/services/renvoi.js';
import { rendreApp } from './rendu.jsx';
import { PROFIL_TEST, cle, jouerAvecProfil } from './joueurTest.js';

// Story #258 : données de jeu du profil d'enfant actif (envoyées pour ce profil).
beforeEach(() => {
  jouerAvecProfil();
});

const reponses = () => within(screen.getByRole('group', { name: 'Réponses' })).getAllByRole('button');
const nombreObtenus = () => Object.values(albumLocal()).reduce((s, n) => s + n, 0);

// Répond aux `n` premiers calculs : bonne réponse (`juste`) ou réponse à revoir puis solution.
async function repondre(utilisateur, n, juste) {
  for (let i = 0; i < n; i++) {
    const [a, , b] = screen.getByTestId('enonce').textContent.split(' ');
    const bonne = Number(a) + Number(b);
    const choix = reponses().find((r) => (Number(r.textContent) === bonne) === juste);
    await utilisateur.click(choix);
    const solution = screen.queryByRole('button', { name: 'Solution' });
    if (solution) await utilisateur.click(solution);
    await utilisateur.click(screen.getByRole('button', { name: 'Suivant' }));
  }
}

describe('Autocollant gagné en fin de série', () => {
  it.each([
    ['toutes justes', true],
    ['toutes à revoir', false],
  ])('série terminée (%s) : 1 autocollant et « Tu as gagné un autocollant ! »', async (_nom, juste) => {
    const utilisateur = userEvent.setup();
    render(<Exercice operation={trouverOperation('addition')} />);
    await repondre(utilisateur, 5, juste);
    const gain = screen.getByTestId('autocollant-gagne');
    expect(within(gain).getByText(MESSAGE_AUTOCOLLANT)).toBeInTheDocument();
    const [id] = Object.keys(albumLocal());
    expect(nombreObtenus()).toBe(1);
    expect(within(gain).getByRole('img').dataset.autocollant).toBe(id);
    expect(screen.getByTestId('mascotte').dataset.expression).toBe('contente');
    expect(screen.getByTestId('mascotte').dataset.celebration).toBe('true');
  });

  it('série abandonnée (quittée avant la fin) : aucun autocollant, aucun message', async () => {
    const utilisateur = userEvent.setup();
    const gagner = vi.fn(gagnerAutocollant);
    const { unmount } = render(<Exercice operation={trouverOperation('addition')} gagner={gagner} />);
    await repondre(utilisateur, 4, true);
    expect(screen.queryByTestId('autocollant-gagne')).toBeNull();
    unmount();
    expect(gagner).not.toHaveBeenCalled();
    expect(albumLocal()).toEqual({});
    expect(envoisAlbumEnAttente()).toEqual([]);
  });

  it('deux séries terminées : 2 autocollants différents (les manquants d’abord)', async () => {
    const utilisateur = userEvent.setup();
    render(<Exercice operation={trouverOperation('addition')} />);
    await repondre(utilisateur, 5, true);
    await utilisateur.click(screen.getByRole('button', { name: /Rejouer|Continuer|Encore/ }));
    expect(screen.queryByTestId('autocollant-gagne')).toBeNull();
    await repondre(utilisateur, 5, false);
    expect(Object.keys(albumLocal())).toHaveLength(2);
  });

  it('attribution enregistrée pour le profil anonyme (PUT avec identifiant d’attribution)', async () => {
    fetch.mockImplementation(() => Promise.resolve(new Response('{}', { status: 200 })));
    const a = gagnerAutocollant(() => 0);
    expect(a.id).toBe(IDS_AUTOCOLLANTS[0]);
    await waitFor(() => expect(envoisAlbumEnAttente()).toEqual([]));
    const [url, options] = fetch.mock.calls[0];
    expect(url).toBe(`/api/profils/${PROFIL_TEST}/album/${a.id}`);
    expect(options.method).toBe('PUT');
    expect(JSON.parse(options.body).id).toMatch(/^[0-9a-f-]{36}$/);
  });

  it('hors ligne : l’attribution reste en attente puis est renvoyée', async () => {
    gagnerAutocollant(() => 0);
    await relancerEnvois();
    expect(envoisAlbumEnAttente()).toHaveLength(1);
    fetch.mockImplementation(() => Promise.resolve(new Response('{}', { status: 200 })));
    await relancerEnvois();
    expect(envoisAlbumEnAttente()).toEqual([]);
  });

  it('trop de requêtes (429, limite de l’API) : l’attribution reste en attente, rien de perdu, puis part plus tard', async () => {
    fetch.mockImplementation(() => Promise.resolve(new Response('{"erreur":"x"}', { status: 429, headers: { 'Retry-After': '60' } })));
    gagnerAutocollant(() => 0);
    await relancerEnvois();
    expect(envoisAlbumEnAttente()).toHaveLength(1);
    expect(Object.keys(albumLocal())).toHaveLength(1);
    fetch.mockImplementation(() => Promise.resolve(new Response('{}', { status: 200 })));
    await relancerEnvois();
    expect(envoisAlbumEnAttente()).toEqual([]);
  });

  it('synchronisation : album du serveur fusionné (attributions en attente comptées une fois)', async () => {
    localStorage.setItem(cle(CLE_ALBUM), JSON.stringify({ soleil: 1 }));
    localStorage.setItem(cle(CLE_ENVOIS_ALBUM), JSON.stringify([{ id: crypto.randomUUID(), autocollant: 'soleil' }]));
    fetch.mockImplementation((_url, options) =>
      Promise.resolve(
        options?.method === 'PUT'
          ? new Response('{}', { status: 503 })
          : new Response(JSON.stringify({ autocollants: { lune: 2 } }), { status: 200 }),
      ),
    );
    expect(await synchroniserAlbum()).toEqual({ soleil: 1, lune: 2 });
  });
});

describe('Écran « Mon album »', () => {
  it('le bouton « Mon album » de l’accueil ouvre l’album', async () => {
    const utilisateur = userEvent.setup();
    rendreApp('/');
    await utilisateur.click(screen.getByRole('button', { name: /Mon album/ }));
    expect(screen.getByRole('heading', { level: 1, name: 'Mon album' })).toBeInTheDocument();
  });

  it('obtenus en couleur, les autres en silhouette, aucun chiffre', () => {
    localStorage.setItem(cle(CLE_ALBUM), JSON.stringify({ soleil: 1, licorne: 3 }));
    rendreApp('/album');
    const cases = within(screen.getByRole('list', { name: 'Autocollants' })).getAllByRole('listitem');
    expect(cases).toHaveLength(24);
    const obtenus = cases.filter((c) => c.dataset.etat === 'obtenu');
    expect(obtenus.map((c) => c.dataset.testid ?? c.getAttribute('data-testid'))).toEqual(['autocollant-soleil', 'autocollant-licorne']);
    expect(within(screen.getByTestId('autocollant-soleil')).getByRole('img', { name: 'Soleil' })).toHaveClass('autocollant--obtenu');
    const vide = within(screen.getByTestId('autocollant-lune')).getByRole('img', { name: 'Autocollant à trouver' });
    expect(vide).toHaveClass('autocollant--silhouette');
    expect(vide.style.getPropertyValue('--couleur')).toBe('');
    // aucun chiffre de comparaison (ni total, ni doublons)
    expect(document.body.textContent).not.toMatch(/\d/);
  });

  it('les autocollants sont conservés après un rechargement', async () => {
    const utilisateur = userEvent.setup();
    const premier = render(<Exercice operation={trouverOperation('addition')} />);
    await repondre(utilisateur, 5, true);
    const [id] = Object.keys(albumLocal());
    premier.unmount();
    rendreApp('/album'); // nouvel affichage : l'album est relu depuis le navigateur
    expect(screen.getByTestId(`autocollant-${id}`).dataset.etat).toBe('obtenu');
  });

  it('album complété par le serveur (même profil)', async () => {
    fetch.mockImplementation((url) =>
      Promise.resolve(
        String(url).endsWith('/album')
          ? new Response(JSON.stringify({ autocollants: { panda: 1 } }), { status: 200 })
          : new Response('{}', { status: 404 }),
      ),
    );
    rendreApp('/album');
    await waitFor(() => expect(screen.getByTestId('autocollant-panda').dataset.etat).toBe('obtenu'));
    expect(fetch.mock.calls.some(([url]) => url === `/api/profils/${PROFIL_TEST}/album`)).toBe(true);
  });

  it('ni dans le mode parent ni dans « Mes progrès » : aucun album, aucun partage', async () => {
    localStorage.setItem(cle(CLE_ALBUM), JSON.stringify({ soleil: 1 }));
    for (const chemin of ['/parent', '/progression']) {
      const { unmount } = rendreApp(chemin);
      await act(async () => {});
      expect(screen.queryByText(/album/i)).toBeNull();
      expect(screen.queryByRole('img', { name: 'Soleil' })).toBeNull();
      unmount();
    }
    rendreApp('/album');
    expect(screen.queryByRole('link')).toBeNull();
    expect(screen.queryByText(/partag|classement/i)).toBeNull();
  });
});
