// Story #328 : dettes « Jeux joués sans profil après une déconnexion » et « Validation produit du comportement après
// déconnexion ».
// 1. Les jeux faits sans profil (données de l'appareil, jamais envoyées) peuvent être ajoutés par le parent connecté
//    aux progrès d'un enfant ; ils partent ensuite vers le serveur avec ceux de l'enfant.
// 2. Le comportement après une déconnexion volontaire est une décision unique (`APRES_DECONNEXION`) : ses deux
//    variantes sont prêtes et testées, le message annoncé au parent suit la décision.
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import {
  MESSAGE_DECONNEXION, MESSAGES_DECONNEXION,
} from '../src/components/CompteParent.jsx';
import { confirmationJeux, messageJeuxAjoutes, resumeJeux } from '../src/components/JeuxSansProfil.jsx';
import { nombreEnLettres } from '../src/logique/controleParental.js';
import {
  fusionnerAlbums, fusionnerCumuls, fusionnerDernieresSeries, fusionnerNiveaux, reprendreEnvois, resumeJeuxAppareil,
} from '../src/logique/jeuxAppareil.js';
import { APRES_DECONNEXION, ENTREES_APRES_DECONNEXION, etatEntree } from '../src/logique/joueurs.js';
import { CLE_ALBUM, CLE_ENVOIS_ALBUM, albumLocal, envoisAlbumEnAttente } from '../src/services/album.js';
import { seConnecter, seDeconnecter } from '../src/services/compte.js';
import { CLE_COMPTE, CLE_DECONNEXION, deconnexionVolontaire } from '../src/services/compteAppareil.js';
import { chargerEntree } from '../src/services/entree.js';
import { CLES_JEUX_APPAREIL, ajouterJeuxAppareil, jeuxDeLAppareil } from '../src/services/jeuxAppareil.js';
import { reinitialiserEntree } from '../src/services/joueurs.js';
import { CLE_MIGRATION_PROFILS } from '../src/services/migrationAppareil.js';
import {
  CLE_NIVEAUX, CLE_NUMERO_SERIE, CLE_TOTAUX, enregistrerNiveau, envoisEnAttente, niveauLocal, seriesLocales, totauxLocaux,
} from '../src/services/progression.js';
import { cleDuProfil } from '../src/services/stockage.js';
import { rendreApp } from './rendu.jsx';

const COMPTE = 'compte-a';
const LOU = { id: '0b5f0e2c-8a5d-4c3e-9f1a-2b3c4d5e6f70', surnom: 'Lou', avatarId: 'chat' };
const SAM = { id: '7c1e2d3f-4a5b-4c6d-8e7f-90a1b2c3d4e5', surnom: 'Sam', avatarId: 'panda' };
const UUID_1 = '11111111-1111-4111-8111-111111111111';
const UUID_2 = '22222222-2222-4222-8222-222222222222';
const UUID_3 = '33333333-3333-4333-8333-333333333333';
const vide = (status) => Promise.resolve(new Response(null, { status }));
const json = (corps, status = 200) => Promise.resolve(Response.json(corps, { status }));
const lireJson = (cle) => JSON.parse(localStorage.getItem(cle) ?? 'null');

// API simulée : session ouverte jusqu'au DELETE, deux profils ; PUT reçus notés.
function simulerApi({ connecte = true } = {}) {
  const etat = { connecte, horsLigne: false, appels: [] };
  fetch.mockImplementation((url, options = {}) => {
    const methode = options.method ?? 'GET';
    const chemin = String(url);
    if (etat.horsLigne) return Promise.reject(new TypeError('hors ligne'));
    etat.appels.push({ methode, chemin, corps: options.body ? JSON.parse(options.body) : undefined });
    if (chemin.endsWith('api/session') && methode === 'DELETE') {
      const ouverte = etat.connecte;
      etat.connecte = false;
      return vide(ouverte ? 204 : 401);
    }
    if (chemin.endsWith('api/session') && methode === 'POST') {
      etat.connecte = true;
      return json({ email: 'parent@exemple.fr', compteId: COMPTE });
    }
    if (!etat.connecte) return vide(401);
    if (chemin.endsWith('api/session')) return json({ email: 'parent@exemple.fr', compteId: COMPTE });
    if (chemin.endsWith('api/profils')) return json({ profils: [LOU, SAM], max: 6 });
    if (methode === 'PUT') return json({});
    if (chemin.endsWith('/progression')) return json({ niveaux: {}, series: {}, totaux: {} });
    if (chemin.endsWith('/album')) return json({ autocollants: {} });
    if (chemin.endsWith('/reglages')) return json({ operationsActives: ['addition', 'soustraction', 'multiplication', 'division'], sons: true, version: 1 });
    return vide(503);
  });
  return etat;
}

const puts = (etat) => etat.appels.filter((a) => a.methode === 'PUT');

// Appareil déjà relié au compte (1re migration faite vers Lou), jeux faits ensuite sans profil (clés de base).
async function jeuxSansProfilApresDeconnexion(etat) {
  localStorage.setItem(CLE_COMPTE, COMPTE);
  localStorage.setItem(CLE_MIGRATION_PROFILS, LOU.id);
  expect(await seDeconnecter()).toEqual({ statut: 204 });
  await enregistrerNiveau('addition', 2, { niveau: 1, bonnes: 5 }, null);
  await enregistrerNiveau('soustraction', 1, { niveau: 1, bonnes: 2 }, null);
  localStorage.setItem(CLE_ALBUM, JSON.stringify({ chat: 1 }));
  localStorage.setItem(CLE_ENVOIS_ALBUM, JSON.stringify([{ id: UUID_3, autocollant: 'chat', profil: null, compte: null }]));
  expect(puts(etat)).toEqual([]); // jamais envoyés sans profil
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

describe('Règles pures : jeux de l’appareil ajoutés à un profil', () => {
  it('rien à proposer sans calcul, autocollant, niveau gagné ni envoi', () => {
    expect(resumeJeuxAppareil({})).toBeNull();
    expect(resumeJeuxAppareil({ niveaux: { addition: 1 }, totaux: { addition: { bonnes: 0, exercices: 0 } }, album: {} })).toBeNull();
    expect(resumeJeuxAppareil({ totaux: { addition: { bonnes: 3, exercices: 5 }, division: { bonnes: 5, exercices: 10 } }, album: { chat: 2 } }))
      .toEqual({ calculs: 15, autocollants: 2 });
    expect(resumeJeuxAppareil({ niveaux: { addition: 2 } })).toEqual({ calculs: 0, autocollants: 0 });
  });

  it('rien n’est écrasé : niveau le plus haut, cumuls et albums additionnés, dernière série de l’appareil', () => {
    expect(fusionnerNiveaux({ addition: 3, soustraction: 1 }, { addition: 2, soustraction: 2 })).toEqual({ addition: 3, soustraction: 2 });
    expect(fusionnerCumuls({ addition: { bonnes: 4, exercices: 5 } }, { addition: { bonnes: 1, exercices: 5 }, division: { bonnes: 2, exercices: 5 } }))
      .toEqual({ addition: { bonnes: 5, exercices: 10 }, division: { bonnes: 2, exercices: 5 } });
    expect(fusionnerAlbums({ chat: 1 }, { chat: 2, panda: 1 })).toEqual({ chat: 3, panda: 1 });
    const ancienne = { niveau: 1, bonnes: 2, le: '2026-12-01T10:00:00.000Z' };
    const recente = { niveau: 2, bonnes: 5, le: '2026-12-02T10:00:00.000Z' };
    expect(fusionnerDernieresSeries({ addition: ancienne, division: ancienne }, { addition: recente }))
      .toEqual({ addition: recente, division: ancienne });
  });

  it('envois repris : profil et compte du profil, numéros de série qui suivent ceux du profil', () => {
    const envois = [
      { id: UUID_1, profil: null, compte: null, operation: 'addition', niveau: 2, serie: { niveau: 1, bonnes: 5, numero: 1, le: 'x' } },
      { id: UUID_2, profil: null, compte: null, operation: 'addition', niveau: 2 },
      { id: UUID_3, profil: null, compte: null, operation: 'division', niveau: 1, serie: { niveau: 1, bonnes: 1, numero: 2 } },
    ];
    const r = reprendreEnvois(envois, { profil: LOU.id, compte: COMPTE, dernierNumero: 7 });
    expect(r.dernierNumero).toBe(9);
    expect(r.envois.map((e) => [e.id, e.profil, e.compte, e.serie?.numero])).toEqual([
      [UUID_1, LOU.id, COMPTE, 8],
      [UUID_2, LOU.id, COMPTE, undefined],
      [UUID_3, LOU.id, COMPTE, 9],
    ]);
    expect(envois[0].serie.numero).toBe(1); // entrée inchangée
    expect(reprendreEnvois([], { profil: LOU.id, compte: COMPTE }).dernierNumero).toBe(0);
  });
});

describe('Service : jeux faits sans profil après une déconnexion', () => {
  it('pas proposés avant la 1re migration de l’appareil (elle les range d’elle-même)', async () => {
    await enregistrerNiveau('addition', 1, { niveau: 1, bonnes: 3 }, null);
    expect(jeuxDeLAppareil()).toBeNull();
    localStorage.setItem(CLE_MIGRATION_PROFILS, LOU.id);
    expect(jeuxDeLAppareil()).toEqual({ calculs: 5, autocollants: 0 });
  });

  it('ajoutés au profil choisi : rien d’écrasé, clés de l’appareil vidées, envoyés sous le profil', async () => {
    const etat = simulerApi();
    await jeuxSansProfilApresDeconnexion(etat);
    expect(jeuxDeLAppareil()).toEqual({ calculs: 10, autocollants: 1 });
    // Le profil de Lou a déjà ses progrès (une série en attente numérotée 4).
    localStorage.setItem(cleDuProfil(CLE_NIVEAUX, LOU.id), JSON.stringify({ addition: 1, multiplication: 3 }));
    localStorage.setItem(cleDuProfil(CLE_TOTAUX, LOU.id), JSON.stringify({ addition: { bonnes: 4, exercices: 5 } }));
    localStorage.setItem(cleDuProfil(CLE_NUMERO_SERIE, LOU.id), '4');
    localStorage.setItem(cleDuProfil(CLE_ALBUM, LOU.id), JSON.stringify({ chat: 2 }));

    // Sans compte connu sur l'appareil : rien n'est ajouté (une file sans compte partirait sous n'importe quel compte).
    expect(await ajouterJeuxAppareil(LOU.id)).toEqual({ statut: 'deconnecte' });
    expect(jeuxDeLAppareil()).toEqual({ calculs: 10, autocollants: 1 });
    // Compte connu, serveur injoignable : l'ajout est fait sur l'appareil, l'envoi attend le réseau.
    localStorage.setItem(CLE_COMPTE, COMPTE);
    etat.horsLigne = true;
    expect(await ajouterJeuxAppareil(LOU.id)).toEqual({ statut: 'ajoutes' });
    expect(niveauLocal('addition', LOU.id)).toBe(2);
    expect(niveauLocal('multiplication', LOU.id)).toBe(3);
    expect(totauxLocaux(LOU.id).addition).toEqual({ bonnes: 9, exercices: 10 });
    expect(totauxLocaux(LOU.id).soustraction).toEqual({ bonnes: 2, exercices: 5 });
    expect(seriesLocales(LOU.id).soustraction).toEqual(expect.objectContaining({ niveau: 1, bonnes: 2 }));
    expect(albumLocal(LOU.id)).toEqual({ chat: 3 });
    expect(envoisEnAttente(LOU.id).map((e) => [e.operation, e.compte, e.serie.numero])).toEqual([
      ['addition', COMPTE, 5],
      ['soustraction', COMPTE, 6],
    ]);
    expect(localStorage.getItem(cleDuProfil(CLE_NUMERO_SERIE, LOU.id))).toBe('6');
    expect(envoisAlbumEnAttente(LOU.id)).toEqual([expect.objectContaining({ id: UUID_3, profil: LOU.id, compte: COMPTE })]);
    for (const base of CLES_JEUX_APPAREIL) expect(localStorage.getItem(base)).toBeNull();
    expect(jeuxDeLAppareil()).toBeNull();
    expect(puts(etat)).toEqual([]);
    expect(await ajouterJeuxAppareil(LOU.id)).toEqual({ statut: 'aucun' });
  });

  it('le parent connecté : ils partent vers le serveur sous le profil, avec des numéros nouveaux', async () => {
    const etat = simulerApi();
    await jeuxSansProfilApresDeconnexion(etat);
    await seConnecter('parent@exemple.fr', ['essai', 'parent', 'fictif'].join('-'));
    localStorage.setItem(cleDuProfil(CLE_NUMERO_SERIE, SAM.id), '9');
    expect(await ajouterJeuxAppareil(SAM.id)).toEqual({ statut: 'ajoutes' });
    await waitFor(() => expect(envoisEnAttente(SAM.id)).toEqual([]));
    await waitFor(() => expect(envoisAlbumEnAttente(SAM.id)).toEqual([]));
    // Files de progression et d'album vidées en parallèle : chacune dans son ordre.
    expect(puts(etat).map((a) => [a.chemin, a.corps.serie?.numero ?? a.corps.id]).sort()).toEqual([
      [`/api/profils/${SAM.id}/album/chat`, UUID_3],
      [`/api/profils/${SAM.id}/progression/addition`, 10],
      [`/api/profils/${SAM.id}/progression/soustraction`, 11],
    ]);
    expect(lireJson(cleDuProfil('maths-en-jouant.profils-comptes', null))).toEqual(expect.objectContaining({ [SAM.id]: COMPTE }));
  });
});

describe('Espace parent : « Jeux faits sans profil sur cet appareil »', () => {
  it('proposés après la reconnexion, ajoutés à l’enfant choisi après confirmation', async () => {
    const etat = simulerApi();
    await jeuxSansProfilApresDeconnexion(etat);
    await seConnecter('parent@exemple.fr', ['essai', 'parent', 'fictif'].join('-'));
    const utilisateur = await ouvrirParent();
    const bloc = await screen.findByTestId('jeux-sans-profil');
    expect(bloc).toHaveAttribute('data-etat', 'propose');
    expect(within(bloc).getByTestId('resume-jeux-sans-profil')).toHaveTextContent(resumeJeux({ calculs: 10, autocollants: 1 }));

    await utilisateur.click(within(bloc).getByRole('button', { name: 'Ajouter les jeux à Sam' }));
    expect(bloc).toHaveAttribute('data-etat', 'confirmation');
    expect(within(bloc).getByRole('alertdialog')).toHaveTextContent(confirmationJeux('Sam'));
    await utilisateur.click(within(bloc).getByRole('button', { name: 'Annuler' }));
    expect(bloc).toHaveAttribute('data-etat', 'propose');

    await utilisateur.click(within(bloc).getByRole('button', { name: 'Ajouter les jeux à Sam' }));
    await utilisateur.click(within(bloc).getByRole('button', { name: 'Oui, ajouter' }));
    await waitFor(() => expect(bloc).toHaveAttribute('data-etat', 'ajoutes'));
    expect(within(bloc).getByTestId('message-jeux-sans-profil')).toHaveTextContent(messageJeuxAjoutes('Sam'));
    await waitFor(() => expect(puts(etat).some((a) => a.chemin === `/api/profils/${SAM.id}/progression/addition`)).toBe(true));
    expect(jeuxDeLAppareil()).toBeNull();
  });

  it('rien à proposer : bloc absent', async () => {
    const etat = simulerApi();
    localStorage.setItem(CLE_COMPTE, COMPTE);
    localStorage.setItem(CLE_MIGRATION_PROFILS, LOU.id);
    await ouvrirParent();
    expect(screen.queryByTestId('jeux-sans-profil')).toBeNull();
    expect(puts(etat)).toEqual([]);
  });
});

describe('Décision produit après une déconnexion volontaire (APRES_DECONNEXION)', () => {
  it('choix appliqué : jeux ouverts sans profil, message annoncé au parent qui suit la décision', () => {
    expect(APRES_DECONNEXION).toBe('jeuxSansProfil');
    expect(ENTREES_APRES_DECONNEXION[APRES_DECONNEXION]).toBe('entreeLibre');
    expect(Object.keys(MESSAGES_DECONNEXION).sort()).toEqual(Object.keys(ENTREES_APRES_DECONNEXION).sort());
    expect(MESSAGE_DECONNEXION).toBe(MESSAGES_DECONNEXION[APRES_DECONNEXION]);
    expect(MESSAGE_DECONNEXION).toMatch(/ajouter/);
  });

  it('les deux variantes de etatEntree, sans toucher l’appareil jamais relié ni la session expirée', () => {
    const base = { session: 'deconnecte' };
    expect(etatEntree({ ...base, deconnexion: true })).toEqual({ etat: 'entreeLibre', profils: [] });
    expect(etatEntree({ ...base, deconnexion: true, apresDeconnexion: 'modeParent' })).toEqual({ etat: 'connexion', profils: [] });
    // Appareil jamais relié à un compte (story #268) : jeux sans profil quelle que soit la décision.
    expect(etatEntree({ ...base, apresDeconnexion: 'modeParent' })).toEqual({ etat: 'entreeLibre', profils: [] });
    expect(etatEntree({ ...base, reconnexion: true })).toEqual({ etat: 'connexion', profils: [] });
    // Serveur injoignable : la déconnexion n'entre pas en jeu.
    expect(etatEntree({ session: 'indisponible', deconnexion: true, apresDeconnexion: 'modeParent' })).toEqual({ etat: 'entreeLibre', profils: [] });
  });

  it('« Se déconnecter » marque l’appareil ; le retour d’un compte efface la marque', async () => {
    const etat = simulerApi();
    localStorage.setItem(CLE_COMPTE, COMPTE);
    expect(deconnexionVolontaire()).toBe(false);
    await seDeconnecter();
    expect(localStorage.getItem(CLE_DECONNEXION)).toBe('1');
    expect(deconnexionVolontaire()).toBe(true);
    sessionStorage.clear();
    reinitialiserEntree();
    expect(await chargerEntree()).toEqual({ etat: ENTREES_APRES_DECONNEXION[APRES_DECONNEXION], profils: [] });
    await seConnecter('parent@exemple.fr', ['essai', 'parent', 'fictif'].join('-'));
    expect(localStorage.getItem(CLE_DECONNEXION)).toBeNull();
    expect(deconnexionVolontaire()).toBe(false);
    expect(etat.connecte).toBe(true);
  });
});
