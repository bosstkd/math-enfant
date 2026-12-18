// Story #258 : données de jeu rattachées au profil d'enfant actif.
// - Sélecteur de profil (avatars) du tableau de progression du mode parent : données et réglages du profil choisi.
// - Migration des données locales de l'appareil sans profil vers le premier profil du compte (une fois, rien effacé).
// - Deux profils jouent l'un après l'autre sur l'appareil : progression et album séparés.
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it } from 'vitest';
import { AIDE_SELECTEUR } from '../src/pages/ModeParent.jsx';
import { nombreEnLettres } from '../src/logique/controleParental.js';
import { profilSuivi } from '../src/logique/joueurs.js';
import { CLE_ALBUM, CLE_ENVOIS_ALBUM, albumLocal, gagnerAutocollant } from '../src/services/album.js';
import { listerProfils, supprimerProfil } from '../src/services/enfants.js';
import { joueurActif, oublierJoueurActif } from '../src/services/joueurs.js';
import { CLES_PAR_PROFIL, CLE_MIGRATION_PROFILS, migrerDonneesAppareil } from '../src/services/migrationAppareil.js';
import { CLE_MODE_DIZAINES, CLE_PARTIES } from '../src/services/parties.js';
import { CLE_SON_ENFANT } from '../src/services/preferenceSon.js';
import {
  CLE_ENVOIS, CLE_NIVEAUX, CLE_NUMERO_SERIE, CLE_SERIES, CLE_TOTAUX, enregistrerNiveau, niveauxLocaux, progressionLocale,
} from '../src/services/progression.js';
import { CLE_REGLAGES, operationsActivesLocales, sonsAutorisesLocaux } from '../src/services/reglages.js';
import { AUTRE_JOUEUR, JOUEUR_TEST, cle, jouerAvecProfil } from './joueurTest.js';
import { rendreApp } from './rendu.jsx';

const reponse = (corps, status = 200) =>
  Promise.resolve(new Response(status === 204 ? null : JSON.stringify(corps), { status, headers: { 'Content-Type': 'application/json' } }));

const LOU = JOUEUR_TEST;
const SAM = AUTRE_JOUEUR;
const TOUTES = ['addition', 'soustraction', 'multiplication', 'division'];

// API simulée : session connectée, deux profils, progression et réglages tenus par profil (comme le serveur).
function simulerApi({ profils = [LOU, SAM], progressions = {}, reglages = {} } = {}) {
  const etat = { appels: [], reglages: { ...reglages } };
  fetch.mockImplementation((url, options = {}) => {
    const methode = options.method ?? 'GET';
    const chemin = String(url);
    etat.appels.push({ methode, chemin, corps: options.body ? JSON.parse(options.body) : undefined });
    if (chemin.endsWith('api/session')) return reponse({ email: 'parent@exemple.fr' });
    if (chemin.endsWith('api/profils')) return reponse({ profils, max: 6 });
    const m = /api\/profils\/([^/]+)\/(progression|reglages|album)/.exec(chemin);
    if (!m) return reponse({});
    const [, profil, ressource] = m;
    if (!profils.some((p) => p.id === profil)) return reponse({ erreur: 'refusé' }, 403);
    if (ressource === 'progression' && methode === 'GET') return reponse({ profilId: profil, ...(progressions[profil] ?? {}) });
    if (ressource === 'reglages' && methode === 'PUT') {
      const actuel = etat.reglages[profil] ?? { version: 0 };
      etat.reglages[profil] = { ...JSON.parse(options.body), version: actuel.version + 1 };
      return reponse(etat.reglages[profil]);
    }
    if (ressource === 'reglages') return reponse(etat.reglages[profil] ?? { operationsActives: TOUTES, sons: true, version: 0 });
    return reponse({ autocollants: {} });
  });
  return etat;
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

const ligne = (notion) => screen.getByTestId(`parent-${notion}`);
const choix = () => screen.getAllByTestId('choix-profil');

describe('profilSuivi (règle pure du sélecteur)', () => {
  it('choisi s’il est encore là, sinon profil actif de l’appareil, sinon le premier ; aucun profil → null', () => {
    const liste = [LOU, SAM];
    expect(profilSuivi(liste, SAM.id, LOU.id)).toBe(SAM.id);
    expect(profilSuivi(liste, 'supprime', SAM.id)).toBe(SAM.id);
    expect(profilSuivi(liste, null, 'inconnu')).toBe(LOU.id);
    expect(profilSuivi([], LOU.id, LOU.id)).toBeNull();
    expect(profilSuivi(null)).toBeNull();
  });
});

describe('Mode parent : sélecteur de profil du tableau de progression', () => {
  it('un avatar par enfant ; le tableau affiche les données du profil choisi', async () => {
    simulerApi({
      progressions: {
        [LOU.id]: { niveaux: { addition: 3 }, totaux: { addition: { bonnes: 9, exercices: 10 } } },
        [SAM.id]: { niveaux: { division: 2 }, totaux: { division: { bonnes: 1, exercices: 5 } } },
      },
    });
    const utilisateur = await ouvrirParent();
    await waitFor(() => expect(choix()).toHaveLength(2));
    expect(screen.getByText(AIDE_SELECTEUR)).toBeInTheDocument();
    const selecteur = screen.getByRole('group', { name: 'Enfant suivi' });
    expect(within(selecteur).getByRole('button', { name: 'Lou' })).toHaveAttribute('aria-pressed', 'true');
    expect(within(selecteur).getByRole('button', { name: 'Sam' })).toHaveAttribute('aria-pressed', 'false');
    expect(choix().map((b) => b.getAttribute('data-avatar'))).toEqual(['chat', 'panda']);
    await waitFor(() => expect(within(ligne('addition')).getByTestId('niveau')).toHaveTextContent('Niveau 3 sur 3'));
    expect(within(ligne('addition')).getByTestId('taux')).toHaveTextContent('90 %');
    expect(within(ligne('division')).getByTestId('niveau')).toHaveTextContent('Niveau 1 sur 3');

    await utilisateur.click(within(selecteur).getByRole('button', { name: 'Sam' }));
    expect(within(selecteur).getByRole('button', { name: 'Sam' })).toHaveAttribute('aria-pressed', 'true');
    await waitFor(() => expect(within(ligne('division')).getByTestId('niveau')).toHaveTextContent('Niveau 2 sur 3'));
    expect(within(ligne('addition')).getByTestId('niveau')).toHaveTextContent('Niveau 1 sur 3');
    expect(within(ligne('addition')).getByTestId('taux')).toHaveTextContent('Pas encore pratiquée');
    // chaque profil est lu à sa propre adresse
    expect(niveauxLocaux(LOU.id).addition).toBe(3);
    expect(niveauxLocaux(SAM.id)).toMatchObject({ addition: 1, division: 2 });
  });

  it('profil actif de l’appareil choisi d’office ; opérations et sons réglés pour le profil choisi seulement', async () => {
    jouerAvecProfil(SAM);
    const api = simulerApi();
    const utilisateur = await ouvrirParent();
    await waitFor(() => expect(screen.getByRole('button', { name: 'Sam' })).toHaveAttribute('aria-pressed', 'true'));
    await utilisateur.click(within(ligne('division')).getByRole('checkbox'));
    await utilisateur.click(within(screen.getByTestId('reglage-sons')).getByRole('checkbox', { name: 'Sons' }));
    await waitFor(() => expect(api.reglages[SAM.id]).toMatchObject({ operationsActives: ['addition', 'soustraction', 'multiplication'], sons: false }));
    expect(api.reglages[LOU.id]).toBeUndefined();
    const puts = api.appels.filter((a) => a.methode === 'PUT');
    expect(puts.every((a) => a.chemin === `/api/profils/${SAM.id}/reglages`)).toBe(true);
    expect(operationsActivesLocales(SAM.id)).not.toContain('division');
    expect(sonsAutorisesLocaux(SAM.id)).toBe(false);
    expect(operationsActivesLocales(LOU.id)).toEqual(TOUTES);
    expect(sonsAutorisesLocaux(LOU.id)).toBe(true);

    // Lou choisie : ses cases à elle (toutes cochées, sons actifs)
    await utilisateur.click(screen.getByRole('button', { name: 'Lou' }));
    await waitFor(() => expect(within(ligne('division')).getByRole('checkbox')).toBeChecked());
    expect(within(screen.getByTestId('reglage-sons')).getByRole('checkbox', { name: 'Sons' })).toBeChecked();
    // l'espace enfant (profil actif Sam) applique les réglages de Sam
    expect(joueurActif().id).toBe(SAM.id);
    expect(operationsActivesLocales()).not.toContain('division');
  });

  it('compte sans profil d’enfant : aucun sélecteur, tableau des données de l’appareil', async () => {
    simulerApi({ profils: [] });
    localStorage.setItem(CLE_NIVEAUX, JSON.stringify({ addition: 2 }));
    await ouvrirParent();
    expect(screen.queryByTestId('selecteur-profil')).toBeNull();
    expect(within(ligne('addition')).getByTestId('niveau')).toHaveTextContent('Niveau 2 sur 3');
  });
});

describe('Migration des données locales de l’appareil (sans profil → premier profil du compte)', () => {
  const clesStockage = () => Object.keys(localStorage).filter((c) => c !== CLE_MIGRATION_PROFILS).sort();

  function donneesAppareil() {
    localStorage.setItem(CLE_NIVEAUX, JSON.stringify({ addition: 3 }));
    localStorage.setItem(CLE_SERIES, JSON.stringify({ addition: { niveau: 2, bonnes: 5, le: '2026-12-01T10:00:00.000Z' } }));
    localStorage.setItem(CLE_TOTAUX, JSON.stringify({ addition: { bonnes: 12, exercices: 15 } }));
    localStorage.setItem(CLE_ENVOIS, JSON.stringify([{ id: '11111111-2222-4333-8444-555555555555', operation: 'addition', niveau: 3 }]));
    localStorage.setItem(CLE_NUMERO_SERIE, '3');
    localStorage.setItem(CLE_ALBUM, JSON.stringify({ soleil: 2 }));
    localStorage.setItem(CLE_ENVOIS_ALBUM, JSON.stringify([]));
    localStorage.setItem(CLE_REGLAGES, JSON.stringify({ operationsActives: ['addition'], sons: false, version: 2, enAttente: false }));
    localStorage.setItem(CLE_SON_ENFANT, 'coupe');
    localStorage.setItem(CLE_PARTIES, JSON.stringify({ 'calcul-addition': { niveau: 1, serie: [], index: 2, premiers: [] } }));
    localStorage.setItem(CLE_MODE_DIZAINES, 'lire');
  }

  beforeEach(() => {
    oublierJoueurActif();
  });

  it('toutes les données de jeu sont rangées par profil (progression, album, réglages, son, parties en cours)', () => {
    expect([...CLES_PAR_PROFIL].sort()).toEqual(
      [
        CLE_NIVEAUX, CLE_SERIES, CLE_TOTAUX, CLE_ENVOIS, CLE_NUMERO_SERIE, CLE_ALBUM, CLE_ENVOIS_ALBUM, CLE_REGLAGES, CLE_SON_ENFANT,
        CLE_PARTIES, CLE_MODE_DIZAINES,
      ].sort(),
    );
  });

  it('rattachées au premier profil, une seule fois ; même nombre de clés ; relancée sans effet', () => {
    donneesAppareil();
    const avant = Object.keys(localStorage).length;
    expect(migrerDonneesAppareil([])).toEqual({ etat: 'en-attente', profil: null });
    const r = migrerDonneesAppareil([LOU, SAM]);
    expect(r).toMatchObject({ etat: 'faite', profil: LOU.id });
    expect(r.deplacees).toHaveLength(CLES_PAR_PROFIL.length);
    expect(Object.keys(localStorage).length).toBe(avant + 1); // + marqueur seulement
    expect(progressionLocale(LOU.id)).toMatchObject({ niveaux: { addition: 3 }, totaux: { addition: { bonnes: 12, exercices: 15 } } });
    expect(albumLocal(LOU.id)).toEqual({ soleil: 2 });
    expect(operationsActivesLocales(LOU.id)).toEqual(['addition']);
    expect(localStorage.getItem(cle(CLE_SON_ENFANT, LOU.id))).toBe('coupe');
    expect(progressionLocale(SAM.id).niveaux.addition).toBe(1);
    expect(localStorage.getItem(CLE_NIVEAUX)).toBeNull();

    // relancée (autre liste, autre ordre) : aucun effet
    const apres = clesStockage();
    expect(migrerDonneesAppareil([SAM, LOU])).toEqual({ etat: 'deja-faite', profil: LOU.id });
    expect(clesStockage()).toEqual(apres);
    expect(localStorage.getItem(CLE_MIGRATION_PROFILS)).toBe(LOU.id);
  });

  it('le profil cible a déjà sa propre valeur : la donnée de l’appareil est laissée telle quelle (rien d’écrasé)', () => {
    localStorage.setItem(CLE_NIVEAUX, JSON.stringify({ addition: 3 }));
    localStorage.setItem(cle(CLE_NIVEAUX, LOU.id), JSON.stringify({ division: 2 }));
    const avant = Object.keys(localStorage).length;
    migrerDonneesAppareil([LOU]);
    expect(Object.keys(localStorage).length).toBe(avant + 1);
    expect(niveauxLocaux(LOU.id)).toMatchObject({ addition: 1, division: 2 });
    expect(JSON.parse(localStorage.getItem(CLE_NIVEAUX))).toEqual({ addition: 3 });
  });

  it('faite à la première liste des profils lue pour le compte connecté ; les envois en attente partent pour ce profil', async () => {
    donneesAppareil();
    simulerApi();
    expect((await listerProfils()).profils).toHaveLength(2);
    expect(localStorage.getItem(CLE_MIGRATION_PROFILS)).toBe(LOU.id);
    jouerAvecProfil(LOU);
    fetch.mockClear();
    await enregistrerNiveau('addition', 3);
    const urls = fetch.mock.calls.map(([url]) => url);
    expect(urls).toEqual([`/api/profils/${LOU.id}/progression/addition`, `/api/profils/${LOU.id}/progression/addition`]);
  });

  it('profil supprimé par le parent : ses données locales sur l’appareil sont effacées, celles des autres gardées', async () => {
    simulerApi();
    jouerAvecProfil(SAM);
    await enregistrerNiveau('addition', 2, { niveau: 1, bonnes: 5 });
    jouerAvecProfil(LOU);
    await enregistrerNiveau('division', 2, { niveau: 1, bonnes: 5 });
    fetch.mockImplementation(() => reponse(null, 204));
    await supprimerProfil(SAM.id);
    expect(Object.keys(localStorage).some((c) => c.endsWith(SAM.id) && c !== 'maths-en-jouant.joueurs')).toBe(false);
    expect(niveauxLocaux(LOU.id).division).toBe(2);
  });
});

describe('Deux profils jouent l’un après l’autre sur l’appareil', () => {
  it('l’album et la progression de l’un ne changent pas ceux de l’autre', async () => {
    jouerAvecProfil(LOU);
    await enregistrerNiveau('addition', 2, { niveau: 1, bonnes: 5 });
    const gagneLou = gagnerAutocollant(() => 0);
    jouerAvecProfil(SAM);
    expect(albumLocal()).toEqual({});
    expect(niveauxLocaux().addition).toBe(1);
    gagnerAutocollant(() => 0.99);
    await enregistrerNiveau('soustraction', 1, { niveau: 1, bonnes: 1 });
    expect(albumLocal(LOU.id)).toEqual({ [gagneLou.id]: 1 });
    expect(Object.keys(albumLocal(SAM.id))).toHaveLength(1);
    expect(progressionLocale(LOU.id).totaux.soustraction).toEqual({ bonnes: 0, exercices: 0 });
    expect(progressionLocale(SAM.id).totaux.addition).toEqual({ bonnes: 0, exercices: 0 });
  });
});
