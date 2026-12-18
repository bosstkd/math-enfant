// « Mes enfants » (story #256) : profils d'enfants du compte, dans le mode parent seulement (après le contrôle
// parental et la connexion) : surnom 1 à 20 caractères, avatar embarqué, 6 profils au plus, renommage, suppression
// confirmée.
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { IDS_AVATARS } from '../../partage/enfants.js';
import {
  AVATARS, MESSAGE_LIMITE, MESSAGE_SURNOM, confirmationSuppression,
} from '../src/components/MesEnfants.jsx';
import { nombreEnLettres } from '../src/logique/controleParental.js';
import { rendreApp } from './rendu.jsx';

const reponse = (corps, status = 200) =>
  Promise.resolve(new Response(status === 204 ? null : JSON.stringify(corps), { status, headers: { 'Content-Type': 'application/json' } }));

// API simulée : session connectée, profils tenus en mémoire (mêmes règles que le serveur pour la limite).
function simulerApi({ profils = [], connecte = true, ailleurs = [] } = {}) {
  const etat = { profils: profils.map((p) => ({ ...p })), appels: [], suivant: 1 };
  // `ailleurs` : profils créés depuis un autre appareil après le chargement de l'écran (ajoutés au 1er POST).
  let ajoutsAilleurs = ailleurs.map((p) => ({ ...p }));
  fetch.mockImplementation((url, options = {}) => {
    const methode = options.method ?? 'GET';
    const chemin = String(url);
    const corps = options.body ? JSON.parse(options.body) : undefined;
    etat.appels.push({ methode, chemin, corps });
    if (!connecte) return reponse({}, 401);
    if (chemin.endsWith('api/session')) return reponse({ email: 'parent@exemple.fr' });
    if (chemin.endsWith('api/profils') && methode === 'GET') return reponse({ profils: etat.profils, max: 6 });
    if (chemin.endsWith('api/profils') && methode === 'POST') {
      etat.profils.push(...ajoutsAilleurs);
      ajoutsAilleurs = [];
      if (etat.profils.length >= 6) return reponse({ erreur: 'Nombre maximal de profils atteint (6)', code: 'limite-profils' }, 409);
      const profil = { id: `id-${etat.suivant++}`, surnom: corps.surnom, avatarId: corps.avatarId };
      etat.profils.push(profil);
      return reponse(profil, 201);
    }
    const m = /api\/profils\/([^/]+)$/.exec(chemin);
    if (m && methode === 'PATCH') {
      const profil = etat.profils.find((p) => p.id === m[1]);
      Object.assign(profil, corps);
      return reponse(profil);
    }
    if (m && methode === 'DELETE') {
      etat.profils = etat.profils.filter((p) => p.id !== m[1]);
      return reponse(null, 204);
    }
    return reponse({});
  });
  return etat;
}

async function ouvrir() {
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

const profilsAffiches = () => screen.queryAllByTestId('profil-enfant').map((li) => [within(li).getByTestId('surnom-enfant').textContent, li.dataset.avatar]);

describe('Mes enfants : accès', () => {
  it('jamais affiché avant le contrôle parental ; aucune requête de profils avant lui', () => {
    const etat = simulerApi();
    rendreApp('/parent');
    expect(screen.queryByTestId('mes-enfants')).toBeNull();
    expect(etat.appels.filter((a) => a.chemin.includes('api/profils'))).toEqual([]);
  });

  it('sans session : écran du compte, pas de profils', async () => {
    simulerApi({ connecte: false });
    const utilisateur = userEvent.setup();
    rendreApp('/parent');
    const enonce = screen.getByTestId('question-controle').textContent;
    const m = enonce.match(/^Combien font (.+) plus (.+) \?$/);
    const valeur = (texte) => Array.from({ length: 100 }, (_, n) => n).find((n) => nombreEnLettres(n) === texte);
    await utilisateur.type(screen.getByLabelText('Réponse'), String(valeur(m[1]) + valeur(m[2])));
    await utilisateur.click(screen.getByRole('button', { name: 'Valider' }));
    await screen.findByTestId('compte-parent');
    expect(screen.queryByTestId('mes-enfants')).toBeNull();
  });

  it('absent de l’espace enfant (accueil)', () => {
    simulerApi();
    rendreApp('/');
    expect(screen.queryByTestId('mes-enfants')).toBeNull();
  });
});

describe('Mes enfants : création, renommage, suppression', () => {
  it('création : surnom sans espaces autour + avatar choisi ; seuls surnom et avatar envoyés', async () => {
    const etat = simulerApi();
    const u = await ouvrir();
    await u.click(screen.getByRole('button', { name: 'Ajouter un enfant' }));
    const formulaire = screen.getByRole('form', { name: 'Nouveau profil' });
    const avatars = within(formulaire).getByRole('group', { name: 'Avatar' });
    expect(within(avatars).getAllByRole('button')).toHaveLength(IDS_AVATARS.length);
    expect(within(avatars).getByRole('button', { name: AVATARS[0].nom })).toHaveAttribute('aria-pressed', 'true');
    await u.type(within(formulaire).getByLabelText('Surnom'), '  Lou  ');
    await u.click(within(avatars).getByRole('button', { name: 'Panda' }));
    expect(within(avatars).getByRole('button', { name: 'Panda' })).toHaveAttribute('aria-pressed', 'true');
    await u.click(within(formulaire).getByRole('button', { name: 'Enregistrer' }));
    await waitFor(() => expect(profilsAffiches()).toEqual([['Lou', 'panda']]));
    expect(etat.appels.find((a) => a.methode === 'POST').corps).toEqual({ surnom: 'Lou', avatarId: 'panda' });
    // aucun champ de nom réel, d'âge ni de photo
    expect(document.querySelectorAll('input[type=file], input[type=date], input[type=number]')).toHaveLength(0);
  });

  it('surnom vide ou de plus de 20 caractères : refusé à l’écran, rien n’est envoyé ; 20 caractères acceptés', async () => {
    const etat = simulerApi();
    const u = await ouvrir();
    await u.click(screen.getByRole('button', { name: 'Ajouter un enfant' }));
    const champ = screen.getByLabelText('Surnom');
    await u.type(champ, '   ');
    await u.click(screen.getByRole('button', { name: 'Enregistrer' }));
    expect(screen.getByTestId('message-profil')).toHaveTextContent(MESSAGE_SURNOM);
    expect(champ).toHaveAttribute('aria-invalid', 'true');
    await u.clear(champ);
    await u.type(champ, 'a'.repeat(21));
    await u.click(screen.getByRole('button', { name: 'Enregistrer' }));
    expect(screen.getByTestId('message-profil')).toHaveTextContent(MESSAGE_SURNOM);
    expect(etat.appels.filter((a) => a.methode === 'POST')).toEqual([]);
    await u.clear(champ);
    await u.type(champ, 'b'.repeat(20));
    await u.click(screen.getByRole('button', { name: 'Enregistrer' }));
    await waitFor(() => expect(profilsAffiches()).toEqual([['b'.repeat(20), IDS_AVATARS[0]]]));
  });

  it('6 profils : « Ajouter un enfant » désactivé et limite expliquée ; un de moins : réactivé', async () => {
    simulerApi({ profils: Array.from({ length: 6 }, (_, i) => ({ id: `p${i}`, surnom: `Enfant ${i}`, avatarId: 'chat' })) });
    const u = await ouvrir();
    expect(screen.getAllByTestId('profil-enfant')).toHaveLength(6);
    expect(screen.getByRole('button', { name: 'Ajouter un enfant' })).toBeDisabled();
    expect(screen.getByTestId('limite-profils')).toHaveTextContent(MESSAGE_LIMITE);
    await u.click(screen.getByRole('button', { name: 'Supprimer Enfant 0' }));
    await u.click(screen.getByRole('button', { name: 'Oui, supprimer' }));
    await waitFor(() => expect(screen.getAllByTestId('profil-enfant')).toHaveLength(5));
    expect(screen.getByRole('button', { name: 'Ajouter un enfant' })).toBeEnabled();
    expect(screen.queryByTestId('limite-profils')).toBeNull();
  });

  it('7e profil refusé par le serveur sans que l’écran l’ait vu venir : la limite est expliquée, jamais le surnom', async () => {
    const etat = simulerApi({
      profils: Array.from({ length: 5 }, (_, i) => ({ id: `p${i}`, surnom: `Enfant ${i}`, avatarId: 'chat' })),
      ailleurs: [{ id: 'p5', surnom: 'Tablette', avatarId: 'chat' }],
    });
    const u = await ouvrir();
    expect(screen.getByRole('button', { name: 'Ajouter un enfant' })).toBeEnabled();
    await u.click(screen.getByRole('button', { name: 'Ajouter un enfant' }));
    await u.type(screen.getByLabelText('Surnom'), 'Lou');
    await u.click(screen.getByRole('button', { name: 'Enregistrer' }));
    await waitFor(() => expect(screen.getByTestId('limite-profils')).toHaveTextContent(MESSAGE_LIMITE));
    expect(screen.queryByText(MESSAGE_SURNOM)).toBeNull();
    expect(screen.queryByRole('form', { name: 'Nouveau profil' })).toBeNull();
    expect(screen.getAllByTestId('profil-enfant')).toHaveLength(6); // liste relue : profil créé ailleurs affiché
    expect(screen.getByRole('button', { name: 'Ajouter un enfant' })).toBeDisabled();
    expect(etat.appels.filter((a) => a.methode === 'GET' && a.chemin.endsWith('api/profils'))).toHaveLength(2);
  });

  it('7e profil refusé et liste illisible ensuite : le formulaire affiche la limite', async () => {
    const etat = simulerApi({ profils: Array.from({ length: 5 }, (_, i) => ({ id: `p${i}`, surnom: `Enfant ${i}`, avatarId: 'chat' })) });
    const u = await ouvrir();
    etat.profils.push({ id: 'p5', surnom: 'Tablette', avatarId: 'chat' });
    const normal = fetch.getMockImplementation();
    fetch.mockImplementation((url, options = {}) =>
      String(url).endsWith('api/profils') && (options.method ?? 'GET') === 'GET' ? Promise.reject(new TypeError('hors ligne')) : normal(url, options));
    await u.click(screen.getByRole('button', { name: 'Ajouter un enfant' }));
    await u.type(screen.getByLabelText('Surnom'), 'Lou');
    await u.click(screen.getByRole('button', { name: 'Enregistrer' }));
    await waitFor(() => expect(screen.getByTestId('message-profil')).toHaveTextContent(MESSAGE_LIMITE));
    expect(screen.getByLabelText('Surnom')).toHaveAttribute('aria-invalid', 'false');
  });

  it('renommage et changement d’avatar : visibles aussitôt', async () => {
    const etat = simulerApi({ profils: [{ id: 'p1', surnom: 'Lou', avatarId: 'chat' }] });
    const u = await ouvrir();
    await u.click(screen.getByRole('button', { name: 'Modifier Lou' }));
    const formulaire = screen.getByRole('form', { name: 'Modifier le profil' });
    const champ = within(formulaire).getByLabelText('Surnom');
    expect(champ).toHaveValue('Lou');
    expect(within(formulaire).getByRole('button', { name: 'Chat' })).toHaveAttribute('aria-pressed', 'true');
    await u.clear(champ);
    await u.type(champ, 'Loulou');
    await u.click(within(formulaire).getByRole('button', { name: 'Licorne' }));
    await u.click(within(formulaire).getByRole('button', { name: 'Enregistrer' }));
    await waitFor(() => expect(profilsAffiches()).toEqual([['Loulou', 'licorne']]));
    expect(etat.appels.find((a) => a.methode === 'PATCH')).toMatchObject({ chemin: expect.stringMatching(/api\/profils\/p1$/), corps: { surnom: 'Loulou', avatarId: 'licorne' } });
  });

  it('suppression : confirmation explicite ; « Annuler » ne supprime rien ; confirmée → profil retiré', async () => {
    const etat = simulerApi({ profils: [{ id: 'p1', surnom: 'Lou', avatarId: 'chat' }, { id: 'p2', surnom: 'Sam', avatarId: 'chien' }] });
    const u = await ouvrir();
    await u.click(screen.getByRole('button', { name: 'Supprimer Lou' }));
    const dialogue = screen.getByRole('alertdialog');
    expect(dialogue).toHaveTextContent('Supprimer Lou et toute sa progression ?');
    expect(confirmationSuppression('Lou')).toBe('Supprimer Lou et toute sa progression ?');
    await u.click(within(dialogue).getByRole('button', { name: 'Annuler' }));
    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(etat.appels.filter((a) => a.methode === 'DELETE')).toEqual([]);
    await u.click(screen.getByRole('button', { name: 'Supprimer Lou' }));
    await u.click(screen.getByRole('button', { name: 'Oui, supprimer' }));
    await waitFor(() => expect(profilsAffiches()).toEqual([['Sam', 'chien']]));
    expect(etat.appels.filter((a) => a.methode === 'DELETE').map((a) => a.chemin)).toEqual([expect.stringMatching(/api\/profils\/p1$/)]);
  });

  it('avatars embarqués : dessins SVG de l’application, aucune image chargée depuis une adresse', async () => {
    simulerApi({ profils: [{ id: 'p1', surnom: 'Lou', avatarId: 'chat' }] });
    const u = await ouvrir();
    await u.click(screen.getByRole('button', { name: 'Ajouter un enfant' }));
    const section = screen.getByTestId('mes-enfants');
    expect(section.querySelectorAll('img, image, [src], [href]')).toHaveLength(0);
    expect(section.querySelectorAll('svg.dessin').length).toBeGreaterThanOrEqual(IDS_AVATARS.length + 1);
  });
});
