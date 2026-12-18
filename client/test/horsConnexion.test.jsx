// Ouverture et jeu hors connexion (story #246) : quand la progression ou l'album du serveur manquent, Pilou rassure
// l'enfant par une phrase, jamais par un message technique ; les données locales restent affichées.
// Le comportement du service worker (enveloppe en cache, navigation hors ligne, API jamais en cache, mise à jour au
// lancement suivant) est vérifié dans Chromium, Firefox et WebKit par e2e/horsConnexion.pwa.js.
import { screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it, beforeEach } from 'vitest';
import { CONTEXTES_MASCOTTE, MESSAGE_HORS_CONNEXION, expressionDe } from '../src/logique/mascotte.js';
import { MESSAGE_ALBUM } from '../src/pages/Album.jsx';
import { MESSAGE_PROGRES } from '../src/pages/Progression.jsx';
import { CLE_ALBUM, chargerAlbum, synchroniserAlbum } from '../src/services/album.js';
import { CLE_NIVEAUX, chargerProgression, synchroniserProgression } from '../src/services/progression.js';
import { estNegatif } from './motsNegatifs.js';
import { rendreApp } from './rendu.jsx';
import { PROFIL_TEST, cle, jouerAvecProfil } from './joueurTest.js';

// Story #258 : données de jeu du profil d'enfant actif (envoyées pour ce profil).
beforeEach(() => {
  jouerAvecProfil();
});

const repondre = (statut, corps = {}) => fetch.mockImplementation(() => Promise.resolve(new Response(JSON.stringify(corps), { status: statut })));
// Mots techniques qu'un enfant ne doit jamais lire (réseau, serveur, codes d'état…).
const TECHNIQUE = /réseau|serveur|api|http|fetch|hors ligne|offline|\b\d{3}\b|status|statut|json|indisponible|failed|error/i;

describe('message de Pilou hors connexion', () => {
  it('une phrase rassurante, sans mot négatif ni mot technique ; expression encourageante', () => {
    expect(MESSAGE_HORS_CONNEXION).toBe('Pas de connexion pour l’instant, tes jeux sont toujours là !');
    expect(estNegatif(MESSAGE_HORS_CONNEXION)).toBe(false);
    expect(MESSAGE_HORS_CONNEXION).not.toMatch(TECHNIQUE);
    expect(CONTEXTES_MASCOTTE.horsConnexion).toBe('encourageante');
    expect(expressionDe('horsConnexion')).toBe('encourageante');
  });
});

describe('chargerProgression / chargerAlbum : donnée du serveur manquante', () => {
  it('réseau absent → horsConnexion, données locales gardées', async () => {
    localStorage.setItem(cle(CLE_NIVEAUX), JSON.stringify({ addition: 2 }));
    localStorage.setItem(cle(CLE_ALBUM), JSON.stringify({ soleil: 1 }));
    const p = await chargerProgression();
    expect(p.horsConnexion).toBe(true);
    expect(p.progression.niveaux.addition).toBe(2);
    expect(await chargerAlbum()).toEqual({ album: { soleil: 1 }, horsConnexion: true });
  });

  it.each([500, 502, 503, 408, 429])('échec transitoire %i → horsConnexion', async (statut) => {
    repondre(statut);
    expect((await chargerProgression()).horsConnexion).toBe(true);
    expect((await chargerAlbum()).horsConnexion).toBe(true);
  });

  it('réponse du serveur → pas de message ; autre refus (400) → pas de message non plus', async () => {
    repondre(200, { niveaux: { addition: 3 }, autocollants: { lune: 1 } });
    const p = await chargerProgression();
    expect(p).toMatchObject({ horsConnexion: false, progression: { niveaux: { addition: 3 } } });
    expect(await chargerAlbum()).toEqual({ album: { lune: 1 }, horsConnexion: false });
    repondre(400);
    expect((await chargerProgression()).horsConnexion).toBe(false);
    expect((await chargerAlbum()).horsConnexion).toBe(false);
  });

  it('synchroniserProgression / synchroniserAlbum renvoient toujours les seules données', async () => {
    const p = await synchroniserProgression();
    expect(Object.keys(p).sort()).toEqual(['niveaux', 'series', 'totaux']);
    expect(await synchroniserAlbum()).toEqual({});
  });
});

describe('pages « Mes progrès » et « Mon album »', () => {
  it('hors ligne : Pilou rassure, encourageant ; progrès locaux affichés ; aucun texte technique', async () => {
    localStorage.setItem(cle(CLE_NIVEAUX), JSON.stringify({ addition: 2 }));
    const { container } = rendreApp('/progression');
    expect(await within(container).findByText(MESSAGE_HORS_CONNEXION)).toBeInTheDocument();
    expect(screen.getByTestId('mascotte')).toHaveAttribute('data-expression', 'encourageante');
    expect(screen.queryByText(MESSAGE_PROGRES)).toBeNull();
    expect(within(screen.getByTestId('progres-addition')).getByRole('img', { name: 'Niveau 2 sur 3' })).toBeInTheDocument();
    expect(container.textContent).not.toMatch(TECHNIQUE);
  });

  it('en ligne : message habituel des progrès', async () => {
    repondre(200, { niveaux: {}, series: {}, totaux: {} });
    rendreApp('/progression');
    await waitFor(() => expect(fetch.mock.calls.some(([url]) => /progression|album/.test(url))).toBe(true));
    await new Promise((fin) => setTimeout(fin, 50)); // réponse traitée (message hors connexion sinon déjà affiché)
    expect(screen.getByText(MESSAGE_PROGRES)).toBeInTheDocument();
    expect(screen.queryByText(MESSAGE_HORS_CONNEXION)).toBeNull();
  });

  it('album hors ligne : Pilou rassure, autocollants locaux affichés ; en ligne : message habituel', async () => {
    localStorage.setItem(cle(CLE_ALBUM), JSON.stringify({ soleil: 1 }));
    const { container, unmount } = rendreApp('/album');
    expect(await screen.findByText(MESSAGE_HORS_CONNEXION)).toBeInTheDocument();
    expect(screen.getByTestId('autocollant-soleil')).toHaveAttribute('data-etat', 'obtenu');
    expect(container.textContent).not.toMatch(TECHNIQUE);
    unmount();
    repondre(200, { autocollants: { soleil: 1 } });
    rendreApp('/album');
    await waitFor(() => expect(fetch.mock.calls.some(([url]) => /progression|album/.test(url))).toBe(true));
    await new Promise((fin) => setTimeout(fin, 50)); // réponse traitée (message hors connexion sinon déjà affiché)
    expect(screen.getByText(MESSAGE_ALBUM)).toBeInTheDocument();
    expect(screen.queryByText(MESSAGE_HORS_CONNEXION)).toBeNull();
  });
});
