// Compte parent (story #255) : connexion, création, déconnexion dans le mode parent, en plus du contrôle parental.
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, beforeEach } from 'vitest';
import {
  MESSAGE_COMPTE_CREE, MESSAGE_DECONNEXION, MESSAGE_HORS_CONNEXION_COMPTE, MESSAGE_IDENTIFIANTS, MESSAGE_LIEN_ENVOYE, MESSAGE_LIEN_INVALIDE,
  MESSAGE_MOT_DE_PASSE_CHANGE, MESSAGE_MOT_DE_PASSE_COURT, MESSAGE_RECONNEXION, MESSAGE_TROP_DE_TENTATIVES,
} from '../src/components/CompteParent.jsx';
import { nombreEnLettres } from '../src/logique/controleParental.js';
import { echecTransitoire, enregistrerNiveau, envoisEnAttente } from '../src/services/progression.js';
import { rendreApp } from './rendu.jsx';
import { PROFIL_TEST, cle, jouerAvecProfil } from './joueurTest.js';

// Story #258 : données de jeu du profil d'enfant actif (envoyées pour ce profil).
beforeEach(() => {
  jouerAvecProfil();
});

const EMAIL = 'parent@exemple.fr';
// mot de passe fictif construit à l'exécution (aucun mot de passe en littéral)
const MOT_DE_PASSE = ['essai', 'parent', 'fictif'].join('-');

const reponse = (corps, status = 200) =>
  Promise.resolve(new Response(status === 204 ? null : JSON.stringify(corps), { status, headers: { 'Content-Type': 'application/json' } }));

// API simulée : session (GET/POST/DELETE /api/session), compte (POST /api/compte) ; le reste répond 401.
function simulerApi({ connecte = false, connexion = 200, creation = 200, reinitialisation = 200, motDePasse = 200 } = {}) {
  const etat = { connecte, appels: [] };
  fetch.mockImplementation((url, options = {}) => {
    const methode = options.method ?? 'GET';
    const chemin = String(url);
    etat.appels.push({ methode, chemin, corps: options.body ? JSON.parse(options.body) : undefined });
    if (chemin.endsWith('api/session') && methode === 'GET') return etat.connecte ? reponse({ email: EMAIL }) : reponse({}, 401);
    if (chemin.endsWith('api/session') && methode === 'POST') {
      if (connexion !== 200) return reponse({ erreur: 'x' }, connexion);
      etat.connecte = true;
      return reponse({ email: EMAIL });
    }
    if (chemin.endsWith('api/session') && methode === 'DELETE') {
      etat.connecte = false;
      return reponse(null, 204);
    }
    if (chemin.endsWith('api/compte')) return reponse({ message: 'neutre' }, creation);
    if (chemin.endsWith('api/compte/reinitialisation')) return reponse({ message: 'neutre' }, reinitialisation);
    if (chemin.endsWith('api/compte/mot-de-passe')) return reponse({ message: 'changé' }, motDePasse);
    return etat.connecte ? reponse({}) : reponse({}, 401);
  });
  return etat;
}

async function passerControle(adresse = '/parent') {
  const utilisateur = userEvent.setup();
  rendreApp(adresse);
  expect(screen.queryByTestId('nouveau-mot-de-passe')).toBeNull(); // contrôle parental toujours d'abord
  const enonce = screen.getByTestId('question-controle').textContent;
  const m = enonce.match(/^Combien font (.+) plus (.+) \?$/);
  const valeur = (texte) => Array.from({ length: 100 }, (_, n) => n).find((n) => nombreEnLettres(n) === texte);
  await utilisateur.type(screen.getByLabelText('Réponse'), String(valeur(m[1]) + valeur(m[2])));
  await utilisateur.click(screen.getByRole('button', { name: 'Valider' }));
  return utilisateur;
}

async function remplir(utilisateur, email, motDePasse) {
  await utilisateur.type(screen.getByLabelText('E-mail'), email);
  await utilisateur.type(screen.getByLabelText('Mot de passe'), motDePasse);
}

describe('Mode parent : compte exigé en plus du contrôle parental', () => {
  it('le contrôle parental reste demandé d’abord ; aucune requête de compte avant lui', async () => {
    const etat = simulerApi();
    rendreApp('/parent');
    expect(screen.getByTestId('question-controle')).toBeInTheDocument();
    expect(screen.queryByTestId('compte-parent')).toBeNull();
    expect(etat.appels.filter((a) => a.chemin.includes('api/session'))).toEqual([]);
  });

  it('sans session : écran de connexion, aucun progrès affiché, aucun lien externe', async () => {
    simulerApi();
    await passerControle();
    const ecran = await screen.findByTestId('compte-parent');
    expect(ecran).toHaveAttribute('data-mode', 'connexion');
    expect(screen.queryByRole('list', { name: 'Progrès par opération' })).toBeNull();
    expect(document.querySelectorAll('a')).toHaveLength(0);
    expect(within(ecran).getByLabelText('Mot de passe')).toHaveAttribute('type', 'password');
  });

  it('connexion réussie : progrès affichés avec l’adresse du compte ; déconnexion : retour à l’écran de connexion', async () => {
    const etat = simulerApi();
    const utilisateur = await passerControle();
    await screen.findByTestId('compte-parent');
    await remplir(utilisateur, EMAIL, MOT_DE_PASSE);
    await utilisateur.click(within(screen.getByRole('form', { name: 'Connexion' })).getByRole('button', { name: 'Se connecter' }));
    expect(await screen.findByRole('list', { name: 'Progrès par opération' })).toBeInTheDocument();
    expect(screen.getByTestId('email-compte')).toHaveTextContent(EMAIL);
    expect(etat.appels.find((a) => a.methode === 'POST' && a.chemin.endsWith('api/session')).corps).toEqual({ email: EMAIL, motDePasse: MOT_DE_PASSE });

    await utilisateur.click(screen.getByRole('button', { name: 'Se déconnecter' }));
    expect(await screen.findByTestId('compte-parent')).toBeInTheDocument();
    expect(screen.queryByRole('list', { name: 'Progrès par opération' })).toBeNull();
    expect(etat.appels.some((a) => a.methode === 'DELETE' && a.chemin.endsWith('api/session'))).toBe(true);
    // Story #320 : le parent est prévenu que les jeux restent ouverts sur l'appareil, sans profil.
    expect(screen.getByTestId('message-compte')).toHaveTextContent(MESSAGE_DECONNEXION);
    expect(screen.getByTestId('message-compte')).toHaveAttribute('data-nature', 'information');
    expect(screen.queryByTestId('reconnexion-necessaire')).toBeNull();
  });

  it('session déjà ouverte (cookie) : progrès affichés directement après le contrôle parental', async () => {
    simulerApi({ connecte: true });
    await passerControle();
    expect(await screen.findByRole('list', { name: 'Progrès par opération' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Se déconnecter' })).toBeInTheDocument();
  });

  it('identifiants refusés : « E-mail ou mot de passe incorrect » ; 429 : message générique', async () => {
    simulerApi({ connexion: 401 });
    const utilisateur = await passerControle();
    await screen.findByTestId('compte-parent');
    await remplir(utilisateur, EMAIL, MOT_DE_PASSE);
    const formulaire = screen.getByRole('form', { name: 'Connexion' });
    await utilisateur.click(within(formulaire).getByRole('button', { name: 'Se connecter' }));
    expect(await screen.findByTestId('message-compte')).toHaveTextContent(MESSAGE_IDENTIFIANTS);
    expect(MESSAGE_IDENTIFIANTS).toBe('E-mail ou mot de passe incorrect');
    simulerApi({ connexion: 429 });
    await utilisateur.click(within(formulaire).getByRole('button', { name: 'Se connecter' }));
    await waitFor(() => expect(screen.getByTestId('message-compte')).toHaveTextContent(MESSAGE_TROP_DE_TENTATIVES));
  });

  it('création : 7 caractères refusés sans requête ; sinon message neutre puis connexion préremplie', async () => {
    const etat = simulerApi();
    const utilisateur = await passerControle();
    await screen.findByTestId('compte-parent');
    await utilisateur.click(screen.getByRole('button', { name: 'Créer un compte' }));
    expect(screen.getByTestId('compte-parent')).toHaveAttribute('data-mode', 'creation');
    await remplir(utilisateur, EMAIL, 'abcdefg');
    await utilisateur.click(screen.getByRole('button', { name: 'Créer le compte' }));
    expect(screen.getByTestId('message-compte')).toHaveTextContent(MESSAGE_MOT_DE_PASSE_COURT);
    expect(etat.appels.some((a) => a.chemin.endsWith('api/compte'))).toBe(false);

    await utilisateur.type(screen.getByLabelText('Mot de passe'), 'h');
    await utilisateur.click(screen.getByRole('button', { name: 'Créer le compte' }));
    expect(await screen.findByText(MESSAGE_COMPTE_CREE)).toBeInTheDocument();
    expect(screen.getByTestId('compte-parent')).toHaveAttribute('data-mode', 'connexion');
    expect(screen.getByLabelText('E-mail')).toHaveValue(EMAIL);
    expect(etat.appels.find((a) => a.chemin.endsWith('api/compte')).corps).toEqual({ email: EMAIL, motDePasse: 'abcdefgh' });
  });

  it('serveur injoignable : progrès de cet appareil, compte signalé non vérifié', async () => {
    await passerControle(); // fetch hors ligne par défaut (test/setup.js)
    expect(await screen.findByTestId('compte-hors-connexion')).toHaveTextContent(MESSAGE_HORS_CONNEXION_COMPTE);
    expect(screen.getByRole('list', { name: 'Progrès par opération' })).toBeInTheDocument();
  });
});

describe('Envois sans session : gardés en attente, jamais perdus', () => {
  it('401 (compte pas encore connecté) = échec transitoire : la série reste en file', async () => {
    expect(echecTransitoire(401)).toBe(true);
    expect(echecTransitoire(400)).toBe(false);
    fetch.mockImplementation(() => reponse({}, 401));
    await enregistrerNiveau('addition', 1, { niveau: 1, bonnes: 3 });
    await waitFor(() => expect(fetch).toHaveBeenCalled());
    expect(envoisEnAttente()).toHaveLength(1);
  });
});

// Story #259 : session expirée alors que l'appareil connaissait le compte → « Reconnexion nécessaire », séries gardées,
// envoyées après la reconnexion.
describe('Mode parent : reconnexion nécessaire', () => {
  const COMPTE = '65a1b2c3d4e5f60718293a4b';
  function apiAvecCompte() {
    const etat = { connecte: false, recues: [] };
    fetch.mockImplementation((url, options = {}) => {
      const methode = options.method ?? 'GET';
      const chemin = String(url);
      if (chemin.endsWith('api/session') && methode === 'POST') {
        etat.connecte = true;
        return reponse({ email: EMAIL, compteId: COMPTE });
      }
      if (!etat.connecte) return reponse({ erreur: 'x' }, 401);
      if (chemin.endsWith('api/session')) return reponse({ email: EMAIL, compteId: COMPTE });
      if (chemin.endsWith('api/profils')) return reponse({ profils: [{ id: PROFIL_TEST, surnom: 'Lou', avatarId: 'chat' }], max: 6 });
      if (methode === 'PUT' && chemin.includes('/progression/')) etat.recues.push(JSON.parse(options.body));
      return reponse({});
    });
    return etat;
  }

  it('session expirée : message affiché, séries gardées puis envoyées après la connexion', async () => {
    localStorage.setItem('maths-en-jouant.compte', COMPTE); // parent déjà connecté une fois sur cet appareil
    const etat = apiAvecCompte();
    await enregistrerNiveau('addition', 1, { niveau: 1, bonnes: 4 }); // 401 : session expirée
    expect(envoisEnAttente()).toHaveLength(1);
    const utilisateur = await passerControle();
    const alerte = await screen.findByTestId('reconnexion-necessaire');
    expect(alerte).toHaveTextContent('Reconnexion nécessaire');
    expect(alerte).toHaveTextContent(MESSAGE_RECONNEXION);
    await remplir(utilisateur, EMAIL, MOT_DE_PASSE);
    await utilisateur.click(within(screen.getByRole('form', { name: 'Connexion' })).getByRole('button', { name: 'Se connecter' }));
    await waitFor(() => expect(envoisEnAttente()).toEqual([]));
    expect(etat.recues).toHaveLength(1);
    expect(etat.recues[0].serie).toMatchObject({ niveau: 1, bonnes: 4, numero: 1 });
    expect(screen.queryByTestId('reconnexion-necessaire')).toBeNull();
  });

  it('jamais connecté sur l’appareil : écran de connexion seul, sans « Reconnexion nécessaire »', async () => {
    apiAvecCompte();
    await passerControle();
    await screen.findByTestId('compte-parent');
    expect(screen.queryByTestId('reconnexion-necessaire')).toBeNull();
  });
});

// Story #282 : mot de passe oublié — lien à usage unique reçu par e-mail, puis nouveau mot de passe.
describe('Mode parent : mot de passe oublié', () => {
  const JETON = 'j'.repeat(43);

  it('demande du lien : message neutre, e-mail envoyé à l’API, aucun mot de passe demandé', async () => {
    const etat = simulerApi();
    const utilisateur = await passerControle();
    await screen.findByTestId('compte-parent');
    await utilisateur.click(screen.getByRole('button', { name: 'Mot de passe oublié' }));
    expect(screen.getByTestId('compte-parent')).toHaveAttribute('data-mode', 'oubli');
    const formulaire = screen.getByRole('form', { name: 'Mot de passe oublié' });
    expect(within(formulaire).queryByLabelText('Mot de passe')).toBeNull();
    await utilisateur.click(within(formulaire).getByRole('button', { name: 'Recevoir un lien' }));
    expect(screen.getByTestId('message-compte')).toHaveTextContent('Adresse e-mail invalide.');
    expect(etat.appels.some((a) => a.chemin.endsWith('reinitialisation'))).toBe(false);
    await utilisateur.type(screen.getByLabelText('E-mail'), EMAIL);
    await utilisateur.click(within(formulaire).getByRole('button', { name: 'Recevoir un lien' }));
    expect(await screen.findByText(MESSAGE_LIEN_ENVOYE)).toBeInTheDocument();
    expect(etat.appels.find((a) => a.chemin.endsWith('api/compte/reinitialisation')).corps).toEqual({ email: EMAIL });
  });

  it('lien ouvert : contrôle parental d’abord, puis nouveau mot de passe ; changé → connexion avec message', async () => {
    const etat = simulerApi();
    const utilisateur = await passerControle(`/parent?reinitialisation=${JETON}`);
    const formulaire = await screen.findByRole('form', { name: 'Nouveau mot de passe' });
    await utilisateur.type(within(formulaire).getByLabelText('Nouveau mot de passe'), 'court');
    await utilisateur.click(within(formulaire).getByRole('button', { name: 'Changer le mot de passe' }));
    expect(screen.getByTestId('message-compte')).toHaveTextContent(MESSAGE_MOT_DE_PASSE_COURT);
    expect(etat.appels.some((a) => a.chemin.endsWith('mot-de-passe'))).toBe(false);
    await utilisateur.type(within(formulaire).getByLabelText('Nouveau mot de passe'), MOT_DE_PASSE);
    await utilisateur.click(within(formulaire).getByRole('button', { name: 'Changer le mot de passe' }));
    expect(await screen.findByText(MESSAGE_MOT_DE_PASSE_CHANGE)).toBeInTheDocument();
    expect(screen.getByTestId('compte-parent')).toHaveAttribute('data-mode', 'connexion');
    expect(etat.appels.find((a) => a.chemin.endsWith('api/compte/mot-de-passe')).corps).toEqual({
      jeton: JETON,
      motDePasse: `court${MOT_DE_PASSE}`,
    });
  });

  it('lien expiré ou déjà utilisé : message, formulaire gardé ; « Annuler » revient à la connexion', async () => {
    simulerApi({ motDePasse: 400 });
    const utilisateur = await passerControle(`/parent?reinitialisation=${JETON}`);
    const formulaire = await screen.findByRole('form', { name: 'Nouveau mot de passe' });
    await utilisateur.type(within(formulaire).getByLabelText('Nouveau mot de passe'), MOT_DE_PASSE);
    await utilisateur.click(within(formulaire).getByRole('button', { name: 'Changer le mot de passe' }));
    expect(await screen.findByText(MESSAGE_LIEN_INVALIDE)).toBeInTheDocument();
    await utilisateur.click(screen.getByRole('button', { name: 'Annuler' }));
    expect(await screen.findByTestId('compte-parent')).toHaveAttribute('data-mode', 'connexion');
    expect(screen.queryByTestId('nouveau-mot-de-passe')).toBeNull();
  });
});
