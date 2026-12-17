// Story #259 : hors connexion et synchronisation par profil. File d'attente par profil ET par compte parent,
// session expirée (401), profil supprimé (403/404), compte différent connecté sur le même appareil.
import { describe, expect, it, vi } from 'vitest';
import { envoisAlbumEnAttente, gagnerAutocollant } from '../src/services/album.js';
import { lireSession, seConnecter, seDeconnecter } from '../src/services/compte.js';
import {
  CLE_COMPTE,
  compteConnu,
  compteDuProfil,
  reconnexionNecessaire,
  retenirCompte,
} from '../src/services/compteAppareil.js';
import { listerProfils } from '../src/services/enfants.js';
import { oublierJoueurs, profilsDeLAppareil } from '../src/services/joueurs.js';
import { enregistrerNiveau, envoisEnAttente } from '../src/services/progression.js';
import { relancerEnvois } from '../src/services/renvoi.js';
import { AUTRE_JOUEUR, JOUEUR_TEST, PROFIL_TEST, jouerAvecProfil } from './joueurTest.js';

const COMPTE_A = '65a1b2c3d4e5f60718293a4b';
const COMPTE_B = '65a1b2c3d4e5f60718293a4c';
const PROFIL_B = AUTRE_JOUEUR.id;

// Serveur simulé : session (compte connecté ou null), profils par compte, séries reçues par profil.
function serveur({ compte = COMPTE_A, profils = { [PROFIL_TEST]: COMPTE_A, [PROFIL_B]: COMPTE_A } } = {}) {
  const etat = { compte, profils, reseau: true, recues: [], album: [] };
  const json = (corps, status = 200) => new Response(JSON.stringify(corps), { status });
  fetch.mockImplementation(async (url, options = {}) => {
    if (!etat.reseau) throw new TypeError('hors ligne');
    const methode = options.method ?? 'GET';
    if (url.endsWith('api/session') && methode === 'POST') {
      const { email } = JSON.parse(options.body);
      etat.compte = email.startsWith('b') ? COMPTE_B : COMPTE_A;
      return json({ email, compteId: etat.compte });
    }
    if (!etat.compte) return json({ erreur: 'Connexion au compte parent requise' }, 401);
    if (url.endsWith('api/session') && methode === 'DELETE') {
      etat.compte = null;
      return new Response(null, { status: 204 });
    }
    if (url.endsWith('api/session')) return json({ email: 'parent@exemple.fr', compteId: etat.compte });
    if (url.endsWith('api/profils')) {
      const liste = Object.entries(etat.profils)
        .filter(([, c]) => c === etat.compte)
        .map(([id]) => ({ id, surnom: id === PROFIL_B ? 'Sam' : 'Lou', avatarId: 'chat' }));
      return json({ profils: liste, max: 6 });
    }
    const [, profil, chemin] = url.match(/api\/profils\/([^/]+)\/(.*)$/);
    if (etat.profils[profil] !== etat.compte) return json({ erreur: 'Ce profil n’appartient pas à votre compte' }, 403);
    if (chemin.startsWith('progression/')) {
      const corps = JSON.parse(options.body);
      // anti-doublon du serveur (#179) : un numéro déjà reçu n'est compté qu'une fois
      if (!etat.recues.some((r) => r.profil === profil && r.numero === corps.serie?.numero)) {
        etat.recues.push({ profil, operation: chemin.split('/')[1], numero: corps.serie?.numero, bonnes: corps.serie?.bonnes });
      }
      return json({ niveau: corps.niveau });
    }
    if (chemin.startsWith('album/')) {
      etat.album.push(profil);
      return json({ autocollants: {} });
    }
    return json({});
  });
  return etat;
}

describe('File d’attente par profil et par compte', () => {
  it('chaque série jouée hors ligne est gardée avec le profil et le compte qui l’ont produite', async () => {
    const etat = serveur();
    await lireSession(); // parent connecté une première fois : compte A connu de l'appareil
    await listerProfils();
    etat.reseau = false;
    jouerAvecProfil(JOUEUR_TEST);
    await enregistrerNiveau('addition', 1, { niveau: 1, bonnes: 3 });
    jouerAvecProfil(AUTRE_JOUEUR);
    await enregistrerNiveau('soustraction', 1, { niveau: 1, bonnes: 4 });
    await enregistrerNiveau('soustraction', 1, { niveau: 1, bonnes: 2 });
    expect(envoisEnAttente(PROFIL_TEST)).toEqual([expect.objectContaining({ profil: PROFIL_TEST, compte: COMPTE_A, operation: 'addition' })]);
    expect(envoisEnAttente(PROFIL_B)).toHaveLength(2);
    expect(envoisEnAttente(PROFIL_B).every((e) => e.profil === PROFIL_B && e.compte === COMPTE_A)).toBe(true);
    expect(compteDuProfil(PROFIL_B)).toBe(COMPTE_A);

    // retour du réseau : chaque série sur son profil, une seule fois, même relancée deux fois en parallèle
    etat.reseau = true;
    await Promise.all([relancerEnvois(), relancerEnvois()]);
    await relancerEnvois();
    expect(etat.recues).toHaveLength(3);
    expect(etat.recues).toEqual(
      expect.arrayContaining([
        { profil: PROFIL_TEST, operation: 'addition', numero: 1, bonnes: 3 },
        { profil: PROFIL_B, operation: 'soustraction', numero: 1, bonnes: 4 },
        { profil: PROFIL_B, operation: 'soustraction', numero: 2, bonnes: 2 },
      ]),
    );
    // ordre de jeu respecté dans la file de chaque profil
    expect(etat.recues.filter((r) => r.profil === PROFIL_B).map((r) => r.numero)).toEqual([1, 2]);
    expect(envoisEnAttente(PROFIL_TEST)).toEqual([]);
    expect(envoisEnAttente(PROFIL_B)).toEqual([]);
  });

  it('liste des avatars oubliée : les files gardées sont encore relancées (profils rattachés à leur compte)', async () => {
    const etat = serveur();
    await lireSession();
    await listerProfils();
    etat.reseau = false;
    jouerAvecProfil();
    await enregistrerNiveau('addition', 1, { niveau: 1, bonnes: 5 });
    oublierJoueurs(); // 401 à l'entrée ou déconnexion : écran des avatars oublié
    expect(profilsDeLAppareil()).toContain(PROFIL_TEST);
    etat.reseau = true;
    await relancerEnvois();
    expect(etat.recues).toHaveLength(1);
  });
});

describe('Session expirée (401)', () => {
  it('séries conservées, reconnexion nécessaire, envoi repris automatiquement après la reconnexion', async () => {
    const etat = serveur();
    await lireSession();
    await listerProfils();
    jouerAvecProfil();
    etat.compte = null; // session expirée côté serveur
    await enregistrerNiveau('multiplication', 1, { niveau: 1, bonnes: 4 });
    expect(envoisEnAttente()).toHaveLength(1);
    expect(reconnexionNecessaire()).toBe(true);
    expect(await lireSession()).toEqual({ etat: 'deconnecte', reconnexion: true });
    await relancerEnvois();
    expect(envoisEnAttente()).toHaveLength(1);
    expect(etat.recues).toEqual([]);

    await seConnecter('a-parent@exemple.fr', 'motdepasse-de-test');
    await vi.waitFor(() => expect(envoisEnAttente()).toEqual([]));
    expect(etat.recues).toEqual([{ profil: PROFIL_TEST, operation: 'multiplication', numero: 1, bonnes: 4 }]);
    expect(reconnexionNecessaire()).toBe(false);
  });

  it('déconnexion volontaire : pas de « reconnexion nécessaire », séries gardées pour le retour du compte', async () => {
    const etat = serveur();
    await lireSession();
    await listerProfils();
    await seDeconnecter();
    expect(compteConnu()).toBeNull();
    jouerAvecProfil();
    await enregistrerNiveau('addition', 1, { niveau: 1, bonnes: 2 });
    expect(reconnexionNecessaire()).toBe(false);
    expect(envoisEnAttente()).toEqual([expect.objectContaining({ compte: COMPTE_A })]);
    expect(etat.recues).toEqual([]);
  });
});

describe('Autre compte connecté sur le même appareil', () => {
  it('les séries du compte A attendent : jamais envoyées sous le compte B, envoyées au retour de A', async () => {
    const etat = serveur();
    await lireSession();
    await listerProfils();
    etat.reseau = false;
    jouerAvecProfil();
    await enregistrerNiveau('division', 1, { niveau: 1, bonnes: 5 });
    gagnerAutocollant(() => 0);
    etat.reseau = true;
    etat.compte = null;
    fetch.mockClear();
    await seConnecter('b-autre@exemple.fr', 'motdepasse-de-test');
    expect(compteConnu()).toBe(COMPTE_B);
    await relancerEnvois();
    const urlsB = fetch.mock.calls.map(([url]) => url).filter((u) => u.includes(PROFIL_TEST));
    expect(urlsB).toEqual([]); // aucune requête pour le profil de A sous le compte B
    expect(envoisEnAttente()).toHaveLength(1);
    expect(envoisAlbumEnAttente()).toHaveLength(1);

    await seConnecter('a-parent@exemple.fr', 'motdepasse-de-test');
    await vi.waitFor(() => expect(envoisEnAttente()).toEqual([]));
    await vi.waitFor(() => expect(envoisAlbumEnAttente()).toEqual([]));
    expect(etat.recues).toEqual([{ profil: PROFIL_TEST, operation: 'division', numero: 1, bonnes: 5 }]);
    expect(etat.album).toEqual([PROFIL_TEST]);
  });

  it('403 alors qu’un autre compte s’est connecté ailleurs (cookie partagé) : la file est gardée', async () => {
    const etat = serveur();
    await lireSession();
    await listerProfils();
    jouerAvecProfil();
    etat.reseau = false;
    await enregistrerNiveau('addition', 1, { niveau: 1, bonnes: 3 });
    etat.reseau = true;
    etat.compte = COMPTE_B; // session changée sans que l'appareil le sache encore
    await relancerEnvois();
    expect(envoisEnAttente()).toHaveLength(1);
    expect(localStorage.getItem(CLE_COMPTE)).toBe(COMPTE_B);
  });
});

describe('Profil supprimé entre-temps (403 ou 404)', () => {
  it.each([403, 404])('réponse %i sous le bon compte : séries du profil abandonnées, autres profils envoyés', async (statut) => {
    const etat = serveur();
    await lireSession();
    await listerProfils();
    etat.reseau = false;
    jouerAvecProfil(JOUEUR_TEST);
    await enregistrerNiveau('addition', 1, { niveau: 1, bonnes: 3 });
    await enregistrerNiveau('addition', 1, { niveau: 1, bonnes: 4 });
    jouerAvecProfil(AUTRE_JOUEUR);
    await enregistrerNiveau('addition', 1, { niveau: 1, bonnes: 5 });
    delete etat.profils[PROFIL_TEST]; // supprimé par le parent depuis un autre appareil
    fetch.mockClear();
    const simule = fetch.getMockImplementation();
    fetch.mockImplementation((url, options) =>
      url.includes(`profils/${PROFIL_TEST}/`) && statut === 404
        ? Promise.resolve(new Response('{}', { status: 404 }))
        : simule(url, options),
    );
    etat.reseau = true;
    await relancerEnvois();
    expect(envoisEnAttente(PROFIL_TEST)).toEqual([]);
    expect(compteDuProfil(PROFIL_TEST)).toBeNull();
    expect(etat.recues).toEqual([{ profil: PROFIL_B, operation: 'addition', numero: 1, bonnes: 5 }]);
    // un seul essai pour le profil supprimé : toute sa file est abandonnée d'un coup
    expect(fetch.mock.calls.filter(([url]) => url.includes(`profils/${PROFIL_TEST}/progression`))).toHaveLength(1);
  });

  it('serveur injoignable pendant la vérification du compte : la file est gardée', async () => {
    serveur();
    await lireSession();
    await listerProfils();
    jouerAvecProfil();
    fetch.mockImplementation((url) =>
      url.endsWith('api/session') ? Promise.reject(new TypeError('hors ligne')) : Promise.resolve(new Response('{}', { status: 403 })),
    );
    await enregistrerNiveau('addition', 1, { niveau: 1, bonnes: 3 });
    expect(envoisEnAttente()).toHaveLength(1);
  });
});

describe('Compte retenu par l’appareil', () => {
  it('compte connu après lecture de la session ; retenirCompte efface la reconnexion nécessaire', async () => {
    serveur();
    expect(compteConnu()).toBeNull();
    expect(await lireSession()).toEqual({ etat: 'connecte', email: 'parent@exemple.fr', compteId: COMPTE_A });
    expect(compteConnu()).toBe(COMPTE_A);
    localStorage.setItem('maths-en-jouant.reconnexion', '1');
    expect(reconnexionNecessaire()).toBe(true);
    retenirCompte(COMPTE_A);
    expect(reconnexionNecessaire()).toBe(false);
  });
});
