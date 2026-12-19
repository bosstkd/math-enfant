// Anciens progrès de l'appareil (story #298) : l'ancien profil anonyme d'avant les comptes (identifiant + clé gardés
// par l'appareil), non rattaché par la migration du serveur, est rattaché par le parent au profil d'enfant choisi.
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { AIDE_SANS_CLE, MESSAGES_RATTACHEMENT, confirmationRattachement, messageRattaches } from '../src/components/AnciensProgres.jsx';
import { nombreEnLettres } from '../src/logique/controleParental.js';
import {
  CLE_ANCIEN_PROFIL, CLE_ANCIENNE_CLE, ancienProfilSansCle, anciensProgresDeLAppareil, rattacherAnciensProgres,
} from '../src/services/anciensProgres.js';
import { rendreApp } from './rendu.jsx';

const ANCIEN = '3f2b8c1e-5d4a-4b7c-9e1f-2a3b4c5d6e7f';
const CLE = 'ab'.repeat(32);
const PROFILS = [
  { id: 'id-lou', surnom: 'Lou', avatarId: 'chat' },
  { id: 'id-sam', surnom: 'Sam', avatarId: 'panda' },
];
const reponse = (corps, status = 200) =>
  Promise.resolve(new Response(JSON.stringify(corps), { status, headers: { 'Content-Type': 'application/json' } }));

function ancienAppareil() {
  localStorage.setItem(CLE_ANCIEN_PROFIL, ANCIEN);
  localStorage.setItem(CLE_ANCIENNE_CLE, CLE);
}

// API simulée : session connectée, deux profils ; `rattachement` = [statut, corps] de la route de rattachement.
function simulerApi({ rattachement = [200, { profilId: 'id-lou', bilan: { progressions: 2, albums: 1, reglages: 0 } }] } = {}) {
  const appels = [];
  fetch.mockImplementation((url, options = {}) => {
    const methode = options.method ?? 'GET';
    const chemin = String(url);
    appels.push({ methode, chemin, corps: options.body ? JSON.parse(options.body) : undefined });
    if (chemin.endsWith('api/session')) return reponse({ email: 'parent@exemple.fr', compteId: 'c1' });
    if (chemin.endsWith('api/profils')) return reponse({ profils: PROFILS, max: 6 });
    if (chemin.endsWith('/rattachement')) return reponse(rattachement[1], rattachement[0]);
    if (chemin.includes('/progression')) return reponse({ niveaux: { addition: 3 }, series: {}, totaux: {} });
    return reponse({});
  });
  return appels;
}

async function ouvrirParent() {
  const utilisateur = userEvent.setup();
  rendreApp('/parent');
  const enonce = screen.getByTestId('question-controle').textContent;
  const m = enonce.match(/^Combien font (.+) plus (.+) \?$/);
  const valeur = (texte) => Array.from({ length: 100 }, (_, n) => n).find((n) => nombreEnLettres(n) === texte);
  await utilisateur.type(screen.getByLabelText('Réponse'), String(valeur(m[1]) + valeur(m[2])));
  await utilisateur.click(screen.getByRole('button', { name: 'Valider' }));
  await waitFor(() => expect(screen.getByTestId('mes-enfants')).toHaveAttribute('data-etat', 'pret'));
  return utilisateur;
}

describe('Service : anciens progrès de l’appareil', () => {
  it('proposés seulement si l’appareil garde un identifiant ET une clé lisibles', () => {
    expect(anciensProgresDeLAppareil()).toBeNull();
    localStorage.setItem(CLE_ANCIEN_PROFIL, ANCIEN);
    expect(anciensProgresDeLAppareil()).toBeNull();
    localStorage.setItem(CLE_ANCIENNE_CLE, 'courte');
    expect(anciensProgresDeLAppareil()).toBeNull();
    localStorage.setItem(CLE_ANCIENNE_CLE, CLE);
    expect(anciensProgresDeLAppareil()).toEqual({ ancienProfil: ANCIEN, cle: CLE });
  });

  it.each([
    [200, {}, 'rattaches', true],
    [404, { code: 'aucune-donnee' }, 'aucun', true],
    [409, { code: 'profil-actuel' }, 'aucun', true],
    [403, { code: 'preuve-refusee' }, 'refuses', true],
    [403, { erreur: 'Ce profil n’appartient pas à votre compte' }, 'indisponible', false],
    [503, {}, 'indisponible', false],
    [429, {}, 'indisponible', false],
  ])('réponse %i → %s ; identifiant et clé effacés seulement si l’issue est définitive', async (statut, corps, attendu, efface) => {
    ancienAppareil();
    const appels = simulerApi({ rattachement: [statut, corps] });
    expect((await rattacherAnciensProgres('id-lou')).statut).toBe(attendu);
    expect(appels[0]).toMatchObject({ methode: 'POST', corps: { ancienProfil: ANCIEN, cle: CLE } });
    expect(appels[0].chemin).toMatch(/api\/profils\/id-lou\/rattachement$/);
    expect(anciensProgresDeLAppareil() === null).toBe(efface);
  });

  it('serveur injoignable : rien effacé ; 401 : déconnecté', async () => {
    ancienAppareil();
    fetch.mockImplementation(() => Promise.reject(new TypeError('réseau')));
    expect((await rattacherAnciensProgres('id-lou')).statut).toBe('indisponible');
    expect(anciensProgresDeLAppareil()).not.toBeNull();
    fetch.mockImplementation(() => reponse({}, 401));
    expect((await rattacherAnciensProgres('id-lou')).statut).toBe('deconnecte');
    expect(anciensProgresDeLAppareil()).not.toBeNull();
  });
});

describe('Espace parent : « Anciens progrès de cet appareil »', () => {
  it('absent si l’appareil ne garde aucun ancien profil', async () => {
    simulerApi();
    await ouvrirParent();
    expect(screen.queryByTestId('anciens-progres')).toBeNull();
  });

  it('l’enfant touché puis confirmé reçoit les anciens progrès ; la proposition disparaît ensuite', async () => {
    ancienAppareil();
    const appels = simulerApi();
    const utilisateur = await ouvrirParent();
    const bloc = await screen.findByTestId('anciens-progres');
    expect(bloc).toHaveAttribute('data-etat', 'propose');
    await utilisateur.click(within(bloc).getByRole('button', { name: 'Ajouter à Sam' }));
    const confirmation = within(bloc).getByRole('alertdialog');
    expect(confirmation).toHaveTextContent(confirmationRattachement('Sam'));
    await utilisateur.click(within(confirmation).getByRole('button', { name: 'Annuler' }));
    expect(appels.filter((a) => a.chemin.endsWith('/rattachement'))).toEqual([]);

    await utilisateur.click(within(bloc).getByRole('button', { name: 'Ajouter à Lou' }));
    const lectures = appels.filter((a) => a.chemin.includes('/progression')).length;
    await utilisateur.click(within(bloc).getByRole('button', { name: 'Oui, ajouter' }));
    await waitFor(() => expect(screen.getByTestId('anciens-progres')).toHaveAttribute('data-etat', 'rattaches'));
    expect(screen.getByTestId('message-anciens-progres')).toHaveTextContent(messageRattaches('Lou'));
    expect(appels.filter((a) => a.chemin.endsWith('/rattachement'))).toHaveLength(1);
    expect(screen.queryByRole('button', { name: /^Ajouter à/ })).toBeNull();
    // progrès relus du serveur (consultation remontée)
    await waitFor(() => expect(appels.filter((a) => a.chemin.includes('/progression')).length).toBeGreaterThan(lectures));
    expect(localStorage.getItem(CLE_ANCIENNE_CLE)).toBeNull();
  });

  it('rien à rattacher (404) : message, plus de proposition ; serveur injoignable : on peut réessayer', async () => {
    ancienAppareil();
    simulerApi({ rattachement: [503, {}] });
    const utilisateur = await ouvrirParent();
    const bloc = await screen.findByTestId('anciens-progres');
    await utilisateur.click(within(bloc).getByRole('button', { name: 'Ajouter à Lou' }));
    await utilisateur.click(within(bloc).getByRole('button', { name: 'Oui, ajouter' }));
    await waitFor(() => expect(bloc).toHaveAttribute('data-etat', 'indisponible'));
    expect(bloc).toHaveTextContent(MESSAGES_RATTACHEMENT.indisponible);
    simulerApi({ rattachement: [404, { code: 'aucune-donnee' }] });
    await utilisateur.click(within(bloc).getByRole('button', { name: 'Ajouter à Lou' }));
    await utilisateur.click(within(bloc).getByRole('button', { name: 'Oui, ajouter' }));
    await waitFor(() => expect(bloc).toHaveAttribute('data-etat', 'aucun'));
    expect(bloc).toHaveTextContent(MESSAGES_RATTACHEMENT.aucun);
    expect(within(bloc).queryByRole('button')).toBeNull();
  });
});

// Story #322 (dette « Anciens appareils sans clé non rattachables ») : sans clé, rien n'est envoyé à l'API ; le parent
// voit le code de l'ancien profil à transmettre à l'exploitant (`node src/anciensProgres.js rattacher …`).
describe('Appareil sans clé : code à transmettre à l’exploitant', () => {
  it('service : code seulement avec un identifiant lisible et sans clé lisible', () => {
    expect(ancienProfilSansCle()).toBeNull();
    localStorage.setItem(CLE_ANCIEN_PROFIL, 'illisible');
    expect(ancienProfilSansCle()).toBeNull();
    localStorage.setItem(CLE_ANCIEN_PROFIL, ANCIEN);
    expect(ancienProfilSansCle()).toBe(ANCIEN);
    localStorage.setItem(CLE_ANCIENNE_CLE, 'courte');
    expect(ancienProfilSansCle()).toBe(ANCIEN);
    localStorage.setItem(CLE_ANCIENNE_CLE, CLE);
    expect(ancienProfilSansCle()).toBeNull(); // rattachable depuis l'appareil
  });

  it('espace parent : code affiché, aucune requête de rattachement ; « Code transmis » le retire de l’appareil', async () => {
    localStorage.setItem(CLE_ANCIEN_PROFIL, ANCIEN);
    const appels = simulerApi();
    const utilisateur = await ouvrirParent();
    const bloc = await screen.findByTestId('anciens-progres');
    expect(bloc).toHaveAttribute('data-etat', 'sans-cle');
    expect(within(bloc).getByText(AIDE_SANS_CLE)).toBeInTheDocument();
    expect(within(bloc).getByTestId('code-ancien-profil')).toHaveTextContent(ANCIEN);
    expect(within(bloc).queryByRole('button', { name: /Ajouter à/ })).toBeNull();
    await utilisateur.click(within(bloc).getByRole('button', { name: 'Code transmis' }));
    expect(screen.queryByTestId('anciens-progres')).toBeNull();
    expect(localStorage.getItem(CLE_ANCIEN_PROFIL)).toBeNull();
    expect(appels.some((a) => a.chemin.endsWith('/rattachement'))).toBe(false);
  });
});
