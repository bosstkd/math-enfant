// Story #320 : comportement confirmé après une déconnexion volontaire du parent. Plus aucun compte connu sur
// l'appareil → les jeux s'ouvrent sur les données de l'appareil (sans profil, jamais envoyées) au lieu de renvoyer au
// mode parent ; les séries déjà jouées par un profil du compte restent en file pour le retour de ce compte.
// Seule une session expirée du compte connu (sans déconnexion) renvoie à la connexion du parent.
import { screen, waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { seConnecter, seDeconnecter } from '../src/services/compte.js';
import { relancerEnvois } from '../src/services/renvoi.js';
import { CLE_COMPTE, compteConnu, reconnexionNecessaire } from '../src/services/compteAppareil.js';
import { chargerEntree } from '../src/services/entree.js';
import { CLE_ENTREE, profilJoue, reinitialiserEntree } from '../src/services/joueurs.js';
import { CLE_NIVEAUX, enregistrerNiveau, envoisEnAttente, niveauLocal } from '../src/services/progression.js';
import { JOUEUR_TEST, PROFIL_TEST, cle, jouerAvecProfil } from './joueurTest.js';
import { rendreApp } from './rendu.jsx';

const COMPTE = 'compte-a';
const vide = (status) => Promise.resolve(new Response(null, { status }));

// API simulée : session ouverte jusqu'au DELETE /api/session, puis 401 partout ; aucune autre réponse utile.
function simulerApi({ connecte = true } = {}) {
  const etat = { connecte, appels: [] };
  fetch.mockImplementation((url, options = {}) => {
    const methode = options.method ?? 'GET';
    const chemin = String(url);
    etat.appels.push({ methode, chemin });
    if (chemin.endsWith('api/session') && methode === 'DELETE') {
      const ouverte = etat.connecte;
      etat.connecte = false;
      return vide(ouverte ? 204 : 401);
    }
    if (chemin.endsWith('api/session') && methode === 'POST') {
      etat.connecte = true;
      return Promise.resolve(Response.json({ email: 'parent@exemple.fr', compteId: COMPTE }));
    }
    if (!etat.connecte) return vide(401);
    if (methode === 'PUT') return Promise.resolve(Response.json({}));
    if (chemin.endsWith('api/session')) {
      return Promise.resolve(Response.json({ email: 'parent@exemple.fr', compteId: COMPTE }));
    }
    if (chemin.endsWith('api/profils')) return Promise.resolve(Response.json({ profils: [JOUEUR_TEST], max: 6 }));
    return vide(503);
  });
  return etat;
}

// Relance de l'application : nouvel onglet (sessionStorage neuf), stockage de l'appareil gardé.
function relancer() {
  sessionStorage.clear();
  reinitialiserEntree();
}

// Appareil d'un parent connecté dont l'enfant joue avec son profil, puis déconnexion volontaire.
async function deconnecterApresJeu(etat) {
  jouerAvecProfil();
  localStorage.setItem(CLE_COMPTE, COMPTE);
  localStorage.setItem(cle(CLE_NIVEAUX), JSON.stringify({ addition: 3 }));
  etat.connecte = false; // série jouée pendant une coupure : elle reste en file pour le compte
  await enregistrerNiveau('addition', 3, { niveau: 3, bonnes: 2 });
  etat.connecte = true;
  expect(await seDeconnecter()).toEqual({ statut: 204 });
}

describe('Après une déconnexion volontaire du parent (story #320)', () => {
  it('aucun compte connu ni reconnexion demandée : l’entrée est libre, sans profil', async () => {
    const etat = simulerApi();
    await deconnecterApresJeu(etat);
    expect(compteConnu()).toBeNull();
    expect(reconnexionNecessaire()).toBe(false);
    expect(profilJoue()).toBeNull();
    relancer();
    expect(await chargerEntree()).toEqual({ etat: 'entreeLibre', profils: [] });
  });

  it('relance de l’application : les jeux s’ouvrent sur les données de l’appareil, jamais le mode parent', async () => {
    const etat = simulerApi();
    await deconnecterApresJeu(etat);
    relancer();
    etat.appels.length = 0;
    rendreApp('/');
    expect(screen.getByRole('navigation', { name: 'Choisir une opération' })).toBeInTheDocument();
    await waitFor(() => expect(sessionStorage.getItem(CLE_ENTREE)).toBe('1'));
    expect(screen.queryByTestId('question-controle')).toBeNull();
    expect(screen.queryByTestId('choix-joueur')).toBeNull();
    expect(screen.queryByTestId('changer-joueur')).toBeNull();
    // Données de l'appareil (clé de base), pas celles du profil de l'enfant.
    expect(niveauLocal('addition')).toBe(1);
    expect(niveauLocal('addition', PROFIL_TEST)).toBe(3);
  });

  it('jeu sans compte : progrès gardés sur l’appareil, jamais envoyés ; la file du profil attend le compte', async () => {
    const etat = simulerApi();
    await deconnecterApresJeu(etat);
    relancer();
    etat.appels.length = 0;
    await enregistrerNiveau('soustraction', 2, { niveau: 1, bonnes: 5 });
    expect(niveauLocal('soustraction')).toBe(2);
    // Série de l'appareil : sans profil ni compte, elle n'est jamais envoyée (aucune requête vers l'API).
    expect(envoisEnAttente()).toEqual([expect.objectContaining({ operation: 'soustraction', profil: null, compte: null })]);
    await relancerEnvois();
    expect(etat.appels.filter((a) => a.methode === 'PUT')).toEqual([]);
    expect(envoisEnAttente(PROFIL_TEST)).toEqual([expect.objectContaining({ operation: 'addition', compte: COMPTE })]);

    // Retour du compte : la série du profil part, celle de l'appareil reste sur l'appareil.
    await seConnecter('parent@exemple.fr', ['essai', 'parent', 'fictif'].join('-'));
    await waitFor(() => expect(envoisEnAttente(PROFIL_TEST)).toEqual([]));
    expect(etat.appels.filter((a) => a.methode === 'PUT').map((a) => a.chemin)).toEqual([
      `/api/profils/${PROFIL_TEST}/progression/addition`,
    ]);
    expect(envoisEnAttente()).toHaveLength(1);
  });

  it('« Se déconnecter » sur une session déjà expirée (401) : même effet, aucune reconnexion demandée', async () => {
    simulerApi({ connecte: false });
    jouerAvecProfil();
    localStorage.setItem(CLE_COMPTE, COMPTE);
    expect(await seDeconnecter()).toEqual({ statut: 401 });
    expect(compteConnu()).toBeNull();
    expect(profilJoue()).toBeNull();
    relancer();
    expect(await chargerEntree()).toEqual({ etat: 'entreeLibre', profils: [] });
    expect(reconnexionNecessaire()).toBe(false);
  });

  it('à l’inverse, une session expirée sans déconnexion renvoie à la connexion du parent', async () => {
    simulerApi({ connecte: false });
    jouerAvecProfil();
    localStorage.setItem(CLE_COMPTE, COMPTE);
    relancer();
    rendreApp('/');
    expect(await screen.findByTestId('question-controle')).toBeInTheDocument();
  });
});
