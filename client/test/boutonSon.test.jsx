// Bouton son de l'enfant et réglage « Sons » du parent (story #232) : actif par défaut, choix de l'enfant
// mémorisé sur l'appareil, réglage du parent prioritaire (aucun son, bouton bloqué avec cadenas), choix de
// l'enfant retrouvé quand le parent remet les sons.
import { act, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi, beforeEach } from 'vitest';
import { LIBELLES_SON } from '../src/components/BoutonSon.jsx';
import { nombreEnLettres } from '../src/logique/controleParental.js';
import { SONS, etatSon } from '../src/logique/sons.js';
import { CLE_SON_ENFANT, choisirSonEnfant, etatSonLocal, sonEnfantLocal } from '../src/services/preferenceSon.js';
import { CLE_REGLAGES, enregistrerSons, sonsAutorisesLocaux, synchroniserReglages } from '../src/services/reglages.js';
import { creerServiceSon } from '../src/services/sons.js';
import { rendreApp } from './rendu.jsx';
import { PROFIL_TEST, cle, jouerAvecProfil } from './joueurTest.js';

// Story #258 : données de jeu du profil d'enfant actif (envoyées pour ce profil).
beforeEach(() => {
  jouerAvecProfil();
});

const bouton = () => screen.getByTestId('bouton-son');
const parentCoupe = () => localStorage.setItem(cle(CLE_REGLAGES), JSON.stringify({ operationsActives: ['addition'], sons: false, version: 1 }));

// Écrans de l'espace enfant (toutes les routes sauf /parent).
const ECRANS_ENFANT = [
  '/',
  '/operation/addition',
  '/operation/addition/boutique',
  '/operation/addition/marche',
  '/operation/multiplication/panier',
  '/dizaines',
  '/progression',
  '/album',
];

describe('Règle du son (logique pure)', () => {
  it('défaut : son actif ; le choix de l’enfant coupe ; le réglage du parent prime et bloque', () => {
    expect(etatSon()).toEqual({ actif: true, bloque: false });
    expect(etatSon({ parent: true, enfant: false })).toEqual({ actif: false, bloque: false });
    expect(etatSon({ parent: false, enfant: true })).toEqual({ actif: false, bloque: true });
    expect(etatSon({ parent: false, enfant: false })).toEqual({ actif: false, bloque: true });
  });
});

describe('Défaut actif et mémorisation sur l’appareil', () => {
  it('premier lancement : sons autorisés par le parent et actifs pour l’enfant', () => {
    expect(localStorage.getItem(cle(CLE_SON_ENFANT))).toBeNull();
    expect(sonsAutorisesLocaux()).toBe(true);
    expect(sonEnfantLocal()).toBe(true);
    expect(etatSonLocal()).toEqual({ actif: true, bloque: false });
  });

  it.each(ECRANS_ENFANT)('%s : gros bouton son visible, actif par défaut', (chemin) => {
    rendreApp(chemin);
    expect(bouton()).toHaveAccessibleName(LIBELLES_SON.actif);
    expect(bouton()).toHaveAttribute('data-etat', 'actif');
    expect(bouton()).toHaveAttribute('aria-pressed', 'true');
    expect(bouton()).toBeEnabled();
    expect(bouton().querySelector('[data-dessin="son"]')).not.toBeNull();
  });

  // Story #235 : bouton dans la bande du haut, hors du cadre qui défile ; il reste à portée pendant un jeu long.
  it.each(ECRANS_ENFANT)('%s : bouton dans la bande du haut, page dans le cadre qui défile', (chemin) => {
    const { container } = rendreApp(chemin);
    const bande = container.querySelector('.espace-enfant > .espace-enfant__bande');
    const contenu = container.querySelector('.espace-enfant > .espace-enfant__contenu');
    expect(bande.contains(bouton())).toBe(true);
    expect(contenu.contains(bouton())).toBe(false);
    expect(contenu.querySelector('button')).not.toBeNull();
  });

  it('nouvel écran : le cadre qui défile repart du haut', async () => {
    const { container } = rendreApp('/');
    const contenu = container.querySelector('.espace-enfant__contenu');
    contenu.scrollTop = 300;
    await userEvent.click(screen.getByRole('button', { name: /mon album/i }));
    expect(await screen.findAllByTestId(/^autocollant-/)).toHaveLength(24);
    expect(contenu.scrollTop).toBe(0);
  });

  it('absent de l’espace parent', () => {
    rendreApp('/parent');
    expect(screen.queryByTestId('bouton-son')).toBeNull();
  });

  it('toucher le bouton coupe le son ; choix retrouvé après fermeture et réouverture, sans donnée personnelle', async () => {
    const utilisateur = userEvent.setup();
    const { unmount } = rendreApp('/');
    await utilisateur.click(bouton());
    expect(bouton()).toHaveAccessibleName(LIBELLES_SON.coupe);
    expect(bouton()).toHaveAttribute('data-etat', 'coupe');
    expect(bouton().querySelector('[data-dessin="son-coupe"]')).not.toBeNull();
    // seule une valeur fixe est gardée sur l'appareil, jamais envoyée au serveur
    expect(localStorage.getItem(cle(CLE_SON_ENFANT))).toBe('coupe');
    expect(fetch.mock.calls.some(([, o]) => /son/.test(o?.body ?? ''))).toBe(false);
    unmount();

    rendreApp('/operation/addition');
    expect(bouton()).toHaveAccessibleName(LIBELLES_SON.coupe);
    await utilisateur.click(bouton());
    expect(bouton()).toHaveAccessibleName(LIBELLES_SON.actif);
    expect(localStorage.getItem(cle(CLE_SON_ENFANT))).toBe('actif');
  });

  it('valeur illisible : son actif', () => {
    localStorage.setItem(cle(CLE_SON_ENFANT), 'n’importe quoi');
    expect(sonEnfantLocal()).toBe(true);
  });
});

// Faux Web Audio minimal : noms des sons joués.
function fauxAudio() {
  const joues = [];
  class FauxContexte {
    state = 'running';
    destination = {};
    createBuffer() {
      return {};
    }
    createBufferSource() {
      return { buffer: null, connect() {}, start() { if (this.buffer?.nom) joues.push(this.buffer.nom); } };
    }
    decodeAudioData(brut, ok) {
      const tampon = { nom: new TextDecoder().decode(brut) };
      ok?.(tampon);
      return Promise.resolve(tampon);
    }
  }
  const cibles = new EventTarget();
  const fenetre = {
    AudioContext: FauxContexte,
    navigator: {},
    addEventListener: (...a) => cibles.addEventListener(...a),
    removeEventListener: (...a) => cibles.removeEventListener(...a),
    dispatchEvent: (e) => cibles.dispatchEvent(e),
  };
  return { fenetre, joues };
}

async function serviceDebloque() {
  const { fenetre, joues } = fauxAudio();
  const service = creerServiceSon({
    fichiers: Object.fromEntries(SONS.map((s) => [s, `${s}.wav`])),
    charger: (url) => Promise.resolve(new TextEncoder().encode(url.replace('.wav', '')).buffer),
    autorise: () => etatSonLocal().actif,
  });
  const arreter = service.demarrer(fenetre, document);
  fenetre.dispatchEvent(new Event('click'));
  await act(async () => {});
  return { service, joues, arreter };
}

describe('Priorité du réglage parent', () => {
  it('service sonore : joue si actif, rien si l’enfant coupe, rien si le parent coupe (même enfant actif)', async () => {
    const { service, joues, arreter } = await serviceDebloque();
    expect(service.jouer('bravo')).toBe(true);
    choisirSonEnfant(false);
    expect(service.jouer('bravo')).toBe(false);
    choisirSonEnfant(true);
    parentCoupe();
    expect(service.jouer('bravo')).toBe(false);
    // aucun « clic » de bouton non plus
    document.body.innerHTML = '<button id="b">Ok</button>';
    document.getElementById('b').click();
    expect(joues).toEqual(['bravo']);
    document.body.innerHTML = '';
    arreter();
  });

  it('sons coupés par le parent : bouton visible, bloqué sur « son coupé », avec cadenas, sur chaque écran', async () => {
    choisirSonEnfant(true);
    parentCoupe();
    for (const chemin of ['/', '/operation/addition', '/album']) {
      const { unmount } = rendreApp(chemin);
      expect(bouton()).toHaveAccessibleName(LIBELLES_SON.bloque);
      expect(bouton()).toBeDisabled();
      expect(bouton()).toHaveAttribute('data-etat', 'coupe');
      expect(bouton()).toHaveAttribute('data-bloque', 'true');
      expect(bouton().querySelector('[data-dessin="cadenas"]')).not.toBeNull();
      expect(bouton().querySelector('[data-dessin="son-coupe"]')).not.toBeNull();
      unmount();
    }
    // le toucher ne change rien
    await userEvent.setup().click(rendreApp('/').getByTestId('bouton-son'));
    expect(localStorage.getItem(cle(CLE_SON_ENFANT))).toBe('actif');
  });

  it.each([
    [true, LIBELLES_SON.actif],
    [false, LIBELLES_SON.coupe],
  ])('le parent remet les sons : le choix mémorisé de l’enfant (actif : %s) s’applique de nouveau', async (enfant, libelle) => {
    choisirSonEnfant(enfant);
    parentCoupe();
    rendreApp('/');
    expect(bouton()).toBeDisabled();
    await act(() => enregistrerSons(true));
    expect(bouton()).toBeEnabled();
    expect(bouton()).toHaveAccessibleName(libelle);
    expect(etatSonLocal()).toEqual({ actif: enfant, bloque: false });
  });

  it('réglage reçu du serveur (autre appareil) : appliqué au bouton', async () => {
    rendreApp('/');
    expect(bouton()).toBeEnabled();
    fetch.mockImplementation(() =>
      Promise.resolve(new Response(JSON.stringify({ operationsActives: ['addition'], sons: false, version: 4 }), { status: 200 })),
    );
    await act(() => synchroniserReglages());
    expect(sonsAutorisesLocaux()).toBe(false);
    expect(bouton()).toBeDisabled();
  });
});

describe('Réglage « Sons » du mode parent', () => {
  async function ouvrirConsultation() {
    const utilisateur = userEvent.setup();
    rendreApp('/parent');
    const enonce = screen.getByTestId('question-controle').textContent;
    const m = enonce.match(/^Combien font (.+) plus (.+) \?$/);
    const valeur = (texte) => Array.from({ length: 100 }, (_, n) => n).find((n) => nombreEnLettres(n) === texte);
    await utilisateur.type(screen.getByLabelText('Réponse'), String(valeur(m[1]) + valeur(m[2])));
    await utilisateur.click(screen.getByRole('button', { name: 'Valider' }));
    return utilisateur;
  }

  it('protégé par le contrôle parental : invisible avant la bonne réponse', () => {
    rendreApp('/parent');
    expect(screen.queryByTestId('reglage-sons')).toBeNull();
  });

  it('case « Sons » cochée par défaut ; décochée → enregistrée avec les autres réglages (local + API)', async () => {
    fetch.mockImplementation(() => Promise.resolve(new Response(JSON.stringify({ version: 1 }), { status: 200 })));
    const utilisateur = await ouvrirConsultation();
    const caseSons = within(screen.getByTestId('reglage-sons')).getByRole('checkbox', { name: 'Sons' });
    expect(caseSons).toBeChecked();
    await utilisateur.click(caseSons);
    expect(caseSons).not.toBeChecked();
    expect(sonsAutorisesLocaux()).toBe(false);
    const appel = fetch.mock.calls.find(([url, o]) => /\/reglages$/.test(url) && o?.method === 'PUT');
    expect(JSON.parse(appel[1].body)).toEqual({ operationsActives: ['addition', 'soustraction', 'multiplication', 'division'], sons: false });
    await vi.waitFor(() => expect(JSON.parse(localStorage.getItem(cle(CLE_REGLAGES)))).toMatchObject({ sons: false, version: 1, enAttente: false }));

    // retour dans l'espace enfant : bouton bloqué
    await utilisateur.click(screen.getByRole('button', { name: /accueil/i }));
    expect(bouton()).toBeDisabled();
    expect(bouton()).toHaveAccessibleName(LIBELLES_SON.bloque);
  });

  it('hors ligne : le réglage s’applique tout de suite et reste en attente d’envoi', async () => {
    const utilisateur = await ouvrirConsultation();
    await utilisateur.click(within(screen.getByTestId('reglage-sons')).getByRole('checkbox'));
    expect(JSON.parse(localStorage.getItem(cle(CLE_REGLAGES)))).toMatchObject({ sons: false, enAttente: true });
    expect(etatSonLocal()).toEqual({ actif: false, bloque: true });
  });
});
