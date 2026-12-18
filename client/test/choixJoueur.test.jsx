// Écran des avatars (story #257) : entrée au lancement selon la session du parent, choix d'un avatar, changement
// de joueur, cas sans profil, relance de l'application.
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { MESSAGE_CHOIX_JOUEUR, MESSAGE_SANS_JOUEUR } from '../src/pages/ChoixJoueur.jsx';
import { CLE_COMPTE } from '../src/services/compteAppareil.js';
import { CLE_ENTREE, CLE_JOUEUR, CLE_JOUEURS, reinitialiserEntree } from '../src/services/joueurs.js';
import { rendreApp } from './rendu.jsx';

const reponse = (corps, status = 200) =>
  Promise.resolve(new Response(JSON.stringify(corps), { status, headers: { 'Content-Type': 'application/json' } }));

const PROFILS = [
  { id: 'p1', surnom: 'Lou', avatarId: 'tortue' },
  { id: 'p2', surnom: 'Mo', avatarId: 'dauphin' },
];

// API simulée : session du parent et profils du compte ; renvoie les appels faits.
function simulerApi({ connecte = true, profils = PROFILS } = {}) {
  const appels = [];
  fetch.mockImplementation((url, options = {}) => {
    const chemin = String(url);
    appels.push({ methode: options.method ?? 'GET', chemin });
    if (chemin.endsWith('api/session')) return connecte ? reponse({ email: 'parent@exemple.fr' }) : reponse({}, 401);
    if (chemin.endsWith('api/profils')) return connecte ? reponse({ profils, max: 6 }) : reponse({}, 401);
    return Promise.reject(new Error('hors ligne'));
  });
  return appels;
}

// Relance de l'application : nouvel onglet (sessionStorage neuf), stockage de l'appareil gardé.
function relancer() {
  sessionStorage.clear();
  reinitialiserEntree();
}

describe('Écran des avatars au lancement', () => {
  it('parent connecté : gros avatars des profils du compte, surnom en légende, ni création ni modification', async () => {
    const appels = simulerApi();
    rendreApp('/');
    const ecran = await screen.findByTestId('choix-joueur');
    await waitFor(() => expect(ecran).toHaveAttribute('data-etat', 'choixJoueur'));
    const joueurs = screen.getAllByTestId('joueur');
    expect(joueurs.map((j) => j.getAttribute('data-avatar'))).toEqual(['tortue', 'dauphin']);
    expect(screen.getByRole('button', { name: 'Lou' })).toHaveTextContent('Lou');
    expect(screen.getByText(MESSAGE_CHOIX_JOUEUR)).toBeInTheDocument();
    // Seuls les avatars et le bouton son : aucun ajout, renommage, suppression, ni champ, ni lien.
    const boutons = within(ecran).getAllByRole('button').filter((b) => !b.closest('.mascotte'));
    expect(boutons.map((b) => b.getAttribute('aria-label'))).toEqual(['Lou', 'Mo']);
    expect(document.querySelectorAll('input, a, form')).toHaveLength(0);
    expect(screen.queryByTestId('changer-joueur')).toBeNull();
    // Seules des lectures : GET session puis GET profils.
    expect(appels.every((a) => a.methode === 'GET')).toBe(true);
    expect(appels.map((a) => a.chemin)).toContain('/api/profils');
  });

  it('toucher un avatar ouvre l’accueil sur ce profil, sans code ; « changer de joueur » ramène aux avatars', async () => {
    simulerApi();
    const u = userEvent.setup();
    rendreApp('/');
    await u.click(await screen.findByRole('button', { name: 'Mo' }));
    expect(await screen.findByRole('navigation', { name: 'Choisir une opération' })).toBeInTheDocument();
    expect(screen.queryByTestId('question-controle')).toBeNull();
    expect(JSON.parse(localStorage.getItem(CLE_JOUEUR))).toEqual(PROFILS[1]);
    const changer = screen.getByRole('button', { name: 'Changer de joueur' });
    expect(changer).toHaveAttribute('data-avatar', 'dauphin');
    // Aller dans un jeu : on y reste (entrée faite pour cet onglet), le bouton suit.
    await u.click(screen.getByRole('button', { name: 'Addition' }));
    expect(await screen.findByRole('button', { name: 'Changer de joueur' })).toBeInTheDocument();
    expect(screen.queryByTestId('choix-joueur')).toBeNull();
    await u.click(screen.getByRole('button', { name: 'Changer de joueur' }));
    expect(await screen.findByTestId('choix-joueur')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Mo' })).toHaveAttribute('data-actif', 'true');
    await u.click(screen.getByRole('button', { name: 'Lou' }));
    expect(await screen.findByRole('button', { name: 'Changer de joueur' })).toHaveAttribute('data-avatar', 'tortue');
  });

  it('profil actif mémorisé sur l’appareil, mais relancer l’application ramène aux avatars', async () => {
    simulerApi();
    const u = userEvent.setup();
    const { unmount } = rendreApp('/');
    await u.click(await screen.findByRole('button', { name: 'Lou' }));
    await screen.findByRole('navigation', { name: 'Choisir une opération' });
    unmount();
    expect(sessionStorage.getItem(CLE_ENTREE)).toBe('1');
    relancer();
    rendreApp('/');
    expect(await screen.findByTestId('choix-joueur')).toBeInTheDocument();
    expect(JSON.parse(localStorage.getItem(CLE_JOUEUR))).toEqual(PROFILS[0]);
    expect(screen.getByRole('button', { name: 'Lou' })).toHaveAttribute('data-actif', 'true');
  });

  it('aucun profil : la mascotte et un seul bouton, vers le mode parent protégé par sa question', async () => {
    simulerApi({ profils: [] });
    const u = userEvent.setup();
    rendreApp('/');
    const ecran = await screen.findByTestId('choix-joueur');
    await waitFor(() => expect(ecran).toHaveAttribute('data-etat', 'sansJoueur'));
    expect(within(ecran).getByText(MESSAGE_SANS_JOUEUR)).toBeInTheDocument();
    const boutons = within(ecran).getAllByRole('button').filter((b) => !b.closest('.mascotte'));
    expect(boutons).toHaveLength(1);
    await u.click(boutons[0]);
    expect(await screen.findByTestId('question-controle')).toBeInTheDocument();
  });

  it('session expirée du compte de l’appareil : écran de connexion parent (derrière la question de contrôle)', async () => {
    simulerApi({ connecte: false });
    localStorage.setItem(CLE_COMPTE, 'compte-a');
    localStorage.setItem(CLE_JOUEURS, JSON.stringify(PROFILS));
    localStorage.setItem(CLE_JOUEUR, JSON.stringify(PROFILS[0]));
    rendreApp('/album');
    expect(await screen.findByTestId('question-controle')).toBeInTheDocument();
    expect(screen.queryByTestId('choix-joueur')).toBeNull();
    // Profils de l'ancien compte oubliés sur l'appareil.
    expect(localStorage.getItem(CLE_JOUEURS)).toBeNull();
    expect(localStorage.getItem(CLE_JOUEUR)).toBeNull();
  });

  it('story #268 : aucun compte sur l’appareil, serveur joignable : les jeux s’ouvrent, sans renvoi au mode parent', async () => {
    const appels = simulerApi({ connecte: false });
    localStorage.setItem(CLE_JOUEURS, JSON.stringify(PROFILS)); // profils d'un ancien compte : oubliés
    rendreApp('/album');
    await waitFor(() => expect(sessionStorage.getItem(CLE_ENTREE)).toBe('1'));
    expect(await screen.findByTestId('autocollant-etoile')).toBeInTheDocument();
    expect(screen.queryByTestId('question-controle')).toBeNull();
    expect(screen.queryByTestId('choix-joueur')).toBeNull();
    expect(localStorage.getItem(CLE_JOUEURS)).toBeNull();
    expect(appels.map((a) => a.chemin)).toEqual(['/api/session']);
  });

  it('story #268 : parent connecté et profils connus → écran des avatars d’emblée, jamais l’écran demandé d’abord', async () => {
    simulerApi();
    localStorage.setItem(CLE_JOUEURS, JSON.stringify(PROFILS));
    rendreApp('/album');
    // Dès le premier rendu (avant toute réponse du serveur) : aucun écran de jeu montré.
    expect(screen.getByTestId('choix-joueur')).toHaveAttribute('data-etat', 'choixJoueur');
    expect(document.querySelector('[data-testid^=autocollant-]')).toBeNull();
    await waitFor(() => expect(screen.getAllByTestId('joueur')).toHaveLength(2));
  });

  it('story #268 : compte connecté connu sans profil mémorisé → écran des avatars d’emblée', async () => {
    simulerApi();
    localStorage.setItem(CLE_COMPTE, 'compte-a');
    rendreApp('/operation/addition');
    expect(screen.getByTestId('choix-joueur')).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Addition' })).toBeNull();
    await waitFor(() => expect(screen.getByTestId('choix-joueur')).toHaveAttribute('data-etat', 'choixJoueur'));
  });

  it('story #268 : hors connexion avec un compte connu mais aucun avatar → retour à l’écran demandé', async () => {
    localStorage.setItem(CLE_COMPTE, 'compte-a');
    rendreApp('/album');
    expect(screen.getByTestId('choix-joueur')).toBeInTheDocument();
    expect(await screen.findByTestId('autocollant-etoile')).toBeInTheDocument();
    expect(sessionStorage.getItem(CLE_ENTREE)).toBe('1');
  });

  it('serveur injoignable : avatars déjà connus sur l’appareil, sinon les jeux s’ouvrent tels quels', async () => {
    rendreApp('/');
    expect(screen.getByRole('navigation', { name: 'Choisir une opération' })).toBeInTheDocument();
    await waitFor(() => expect(sessionStorage.getItem(CLE_ENTREE)).toBe('1'));
    expect(screen.queryByTestId('choix-joueur')).toBeNull();
  });

  it('serveur injoignable avec des profils connus : écran des avatars lu sur l’appareil', async () => {
    localStorage.setItem(CLE_JOUEURS, JSON.stringify(PROFILS));
    rendreApp('/');
    expect(await screen.findByTestId('choix-joueur')).toHaveAttribute('data-etat', 'choixJoueur');
    expect(screen.getAllByTestId('joueur')).toHaveLength(2);
  });

  it('profil actif supprimé par le parent : oublié au chargement des avatars', async () => {
    simulerApi({ profils: [PROFILS[1]] });
    localStorage.setItem(CLE_JOUEUR, JSON.stringify(PROFILS[0]));
    rendreApp('/');
    await waitFor(() => expect(screen.getAllByTestId('joueur')).toHaveLength(1));
    expect(localStorage.getItem(CLE_JOUEUR)).toBeNull();
  });
});

describe('Déconnexion du parent', () => {
  it('profils et profil actif oubliés sur l’appareil, entrée à refaire', async () => {
    const { seDeconnecter } = await import('../src/services/compte.js');
    fetch.mockImplementation(() => Promise.resolve(new Response(null, { status: 204 })));
    localStorage.setItem(CLE_JOUEURS, JSON.stringify(PROFILS));
    localStorage.setItem(CLE_JOUEUR, JSON.stringify(PROFILS[0]));
    sessionStorage.setItem(CLE_ENTREE, '1');
    expect(await seDeconnecter()).toEqual({ statut: 204 });
    expect(localStorage.getItem(CLE_JOUEURS)).toBeNull();
    expect(localStorage.getItem(CLE_JOUEUR)).toBeNull();
    expect(sessionStorage.getItem(CLE_ENTREE)).toBeNull();
  });
});
