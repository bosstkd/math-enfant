// Effets sonores de l'espace enfant (story #231) : fichiers, service unique, bon son pour chaque événement,
// aucun son avant le premier toucher, aucune adresse externe, équivalent visuel de chaque son.
import { act, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  DUREE_CLOCHETTES,
  DUREE_MAX,
  FREQUENCE,
  FREQUENCES_CLOCHETTES,
  NOMS_SONS,
  RECETTES,
  SONS_AVEC_CLOCHETTES,
  echantillons,
  genererWav,
  lireWav,
  partielsSousNyquist,
} from '../../scripts/generer-sons.mjs';
import { SONS, SONS_FETE, estPaiement, messagePaiement, sonReponse } from '../src/logique/sons.js';

vi.mock('../src/services/sons.js', async (original) => {
  const vrai = await original();
  return { ...vrai, jouerSon: vi.fn(), demarrerSons: vi.fn(() => () => {}) };
});

const { ATTRIBUT_SANS_SON, EVENEMENTS_DEBLOCAGE, FICHIERS_SONS, creerServiceSon, jouerSon } = await import('../src/services/sons.js');
const { default: Exercice, MESSAGE_AUTOCOLLANT } = await import('../src/components/Exercice.jsx');
const { default: Mascotte } = await import('../src/components/Mascotte.jsx');
const { default: PresentationJeu } = await import('../src/components/PresentationJeu.jsx');
const { trouverOperation } = await import('../src/data/operations.js');
const { rendreApp } = await import('./rendu.jsx');

const ici = dirname(fileURLToPath(import.meta.url));
const src = join(ici, '..', 'src');
const dossierSons = join(src, 'assets', 'sons');

beforeEach(() => {
  jouerSon.mockClear();
});

const sonsJoues = () => jouerSon.mock.calls.map(([nom]) => nom);

describe('Les 8 sons : ressources de l’application', () => {
  it('huit sons, un fichier chacun, tous fabriqués par scripts/generer-sons.mjs (identiques à l’octet)', () => {
    expect([...SONS].sort()).toEqual([...NOMS_SONS].sort());
    expect(SONS).toHaveLength(8);
    expect(readdirSync(dossierSons).sort()).toEqual(SONS.map((s) => `${s}.wav`).sort());
    for (const nom of SONS) expect(readFileSync(join(dossierSons, `${nom}.wav`)).equals(genererWav(nom)), nom).toBe(true);
  });

  it.each(SONS)('%s : court (< 1,5 s), WAV PCM mono 16 bits, léger et doux', (nom) => {
    const fichier = readFileSync(join(dossierSons, `${nom}.wav`));
    const wav = lireWav(fichier);
    expect(wav).toMatchObject({ format: 1, canaux: 1, bits: 16, frequence: 16000 });
    expect(wav.duree).toBeGreaterThan(0);
    expect(wav.duree).toBeLessThan(DUREE_MAX);
    expect(wav.crete).toBeLessThanOrEqual(0.61);
    expect(fichier.length).toBeLessThan(50_000);
  });

  it('aucune adresse externe : chaque son est une ressource locale importée', () => {
    expect(Object.keys(FICHIERS_SONS).sort()).toEqual([...SONS].sort());
    for (const url of Object.values(FICHIERS_SONS)) {
      expect(url).not.toMatch(/^(?:[a-z]+:)?\/\//i);
      expect(url).toMatch(/assets\/sons\/\w+\.wav$|^data:audio\//);
    }
    for (const f of ['services/sons.js', 'logique/sons.js']) {
      const code = readFileSync(join(src, f), 'utf8');
      expect(code, f).not.toMatch(/https?:\/\/|['"`]\/\//);
      for (const m of code.matchAll(/from '([^']+\.wav)'/g)) expect(m[1]).toMatch(/^\.\.\/assets\/sons\/\w+\.wav$/);
    }
  });

  it('aucune musique de fond : ni élément audio, ni lecture en boucle, dans tout src/', () => {
    const fichiers = readdirSync(src, { recursive: true }).filter((f) => /\.(js|jsx)$/.test(f));
    for (const f of fichiers) {
      const code = readFileSync(join(src, f), 'utf8');
      expect(code, f).not.toMatch(/<audio|new Audio\(|\.loop\s*=\s*true|\bloop\b\s*[:=]/);
    }
  });

  it('service unique : seul services/sons.js crée le contexte audio ; les jeux n’appellent jamais le service', () => {
    const fichiers = readdirSync(src, { recursive: true })
      .filter((f) => /\.(js|jsx)$/.test(f))
      .map((f) => f.replaceAll('\\', '/'));
    const contexte = fichiers.filter((f) => /AudioContext/.test(readFileSync(join(src, f), 'utf8')));
    expect(contexte).toEqual(['services/sons.js']);
    const appelants = fichiers.filter((f) => /import[^;]*['\"][./]*services\/sons\.js['\"]/.test(readFileSync(join(src, f), 'utf8'))).sort();
    expect(appelants).toEqual(
      ['App.jsx', 'components/Exercice.jsx', 'components/LigneNumerique.jsx', 'components/Mascotte.jsx', 'components/PorteMonnaie.jsx', 'components/PresentationJeu.jsx'].sort(),
    );
  });
});

describe('Quel son pour quelle réponse (logique pure)', () => {
  const boutique = { operation: 'addition', articles: [{ prix: 3 }], resultat: 3 };
  it('bonne réponse : joie ; paiement juste : tiroir-caisse ; à revoir : son doux', () => {
    expect(sonReponse({ operation: 'addition', a: 1, b: 2 }, true)).toBe('bravo');
    expect(sonReponse(boutique, true)).toBe('caisse');
    expect(sonReponse(boutique, false)).toBe('encourage');
    expect(sonReponse({ operation: 'division' }, false)).toBe('encourage');
  });

  it('paiement = réponse composée avec le porte-monnaie (boutique et marché), jamais le partage ni le panier', () => {
    expect(estPaiement(boutique)).toBe(true);
    expect(estPaiement({ operation: 'soustraction', contexte: 'marche', articles: [] })).toBe(true);
    expect(estPaiement({ operation: 'multiplication', contexte: 'boutique', articles: [] })).toBe(true);
    expect(estPaiement({ operation: 'division', contexte: 'boutique', articles: [] })).toBe(false);
    expect(estPaiement({ operation: 'multiplication', contexte: 'panier' })).toBe(false);
    expect(messagePaiement({ operation: 'soustraction' })).toBe('Monnaie rendue !');
    expect(messagePaiement({ operation: 'addition' })).toBe('Payé !');
  });
});

// Faux Web Audio : enregistre les contextes créés, les sons joués et les décodages.
function fauxAudio({ decodageEchoue = false, etat = 'suspended' } = {}) {
  const contextes = [];
  class FauxContexte {
    constructor() {
      this.state = etat;
      this.joues = [];
      this.destination = {};
      this.resume = vi.fn(() => {
        this.state = 'running';
        return Promise.resolve();
      });
      contextes.push(this);
    }
    createBuffer() {
      return { vide: true };
    }
    createBufferSource() {
      const ctx = this;
      return { buffer: null, connect() {}, start() { ctx.joues.push(this.buffer?.nom ?? 'vide'); } };
    }
    decodeAudioData(brut, ok, ko) {
      const nom = new TextDecoder().decode(brut);
      if (decodageEchoue) {
        ko?.(new Error('illisible'));
        return Promise.reject(new Error('illisible'));
      }
      ok?.({ nom });
      return Promise.resolve({ nom });
    }
  }
  const cibles = new EventTarget();
  const fenetre = {
    AudioContext: FauxContexte,
    navigator: { audioSession: { type: 'auto' } },
    addEventListener: (...a) => cibles.addEventListener(...a),
    removeEventListener: (...a) => cibles.removeEventListener(...a),
    dispatchEvent: (e) => cibles.dispatchEvent(e),
  };
  return { fenetre, contextes };
}

const fichiersFactices = Object.fromEntries(SONS.map((s) => [s, `/assets/sons/${s}.wav`]));
const chargerFactice = vi.fn((url) => Promise.resolve(new TextEncoder().encode(/(\w+)\.wav$/.exec(url)[1]).buffer));
const attendre = () => act(async () => {});

describe('Service sonore : préchargement, premier toucher, lecture', () => {
  it('aucun son ni contexte audio avant le premier toucher ; fichiers seulement préchargés', async () => {
    const { fenetre, contextes } = fauxAudio();
    const service = creerServiceSon({ fichiers: fichiersFactices, charger: chargerFactice });
    const arreter = service.demarrer(fenetre, document);
    expect(chargerFactice).toHaveBeenCalledTimes(SONS.length);
    for (const nom of SONS) expect(service.jouer(nom)).toBe(false);
    expect(contextes).toHaveLength(0);
    expect(service.estDebloque()).toBe(false);
    arreter();
  });

  it.each(EVENEMENTS_DEBLOCAGE)('premier toucher (%s) : audio débloqué, sortie déverrouillée, chaque son joué tel quel', async (type) => {
    const { fenetre, contextes } = fauxAudio();
    const service = creerServiceSon({ fichiers: fichiersFactices, charger: chargerFactice });
    const arreter = service.demarrer(fenetre, document);
    fenetre.dispatchEvent(new Event(type));
    expect(contextes).toHaveLength(1);
    const [ctx] = contextes;
    expect(ctx.joues).toEqual(['vide']); // tampon vide de déverrouillage (Safari iOS)
    expect(ctx.resume).toHaveBeenCalled();
    expect(fenetre.navigator.audioSession.type).toBe('ambient'); // respecte le mode silencieux
    await attendre();
    for (const nom of SONS) expect(service.jouer(nom), nom).toBe(true);
    expect(ctx.joues.slice(1)).toEqual(SONS);
    // un seul déblocage
    fenetre.dispatchEvent(new Event('touchend'));
    expect(contextes).toHaveLength(1);
    arreter();
  });

  it('navigateur sans Web Audio : aucun téléchargement, aucun son, aucune erreur', () => {
    const charger = vi.fn();
    const service = creerServiceSon({ fichiers: fichiersFactices, charger });
    const arreter = service.demarrer({ addEventListener() {}, removeEventListener() {} }, document);
    expect(service.debloquer()).toBe(false);
    expect(service.jouer('bravo')).toBe(false);
    expect(charger).not.toHaveBeenCalled();
    arreter();
  });

  it('fichier introuvable ou illisible : silence, rien dans la console', async () => {
    const consoles = [vi.spyOn(console, 'error'), vi.spyOn(console, 'warn')];
    const { fenetre } = fauxAudio({ decodageEchoue: true });
    const service = creerServiceSon({ fichiers: fichiersFactices, charger: () => Promise.reject(new Error('404')) });
    service.demarrer(fenetre, document);
    fenetre.dispatchEvent(new Event('touchend'));
    await attendre();
    expect(service.jouer('bravo')).toBe(false);
    const service2 = creerServiceSon({ fichiers: fichiersFactices, charger: chargerFactice });
    service2.demarrer(fenetre, document);
    fenetre.dispatchEvent(new Event('click'));
    await attendre();
    expect(service2.jouer('bravo')).toBe(false);
    for (const c of consoles) expect(c).not.toHaveBeenCalled();
  });

  it('boutons : « clic » au toucher, sauf si le geste a son propre son ou en mode parent', async () => {
    const { fenetre, contextes } = fauxAudio({ etat: 'running' });
    const service = creerServiceSon({ fichiers: fichiersFactices, charger: chargerFactice });
    const arreter = service.demarrer(fenetre, document);
    document.body.innerHTML = `<button id="simple">Ok</button><button id="propre">Juste</button>
      <div ${ATTRIBUT_SANS_SON}><button id="parent">Valider</button></div><p id="texte">Texte</p>`;
    document.getElementById('propre').addEventListener('click', () => service.jouer('bravo'));
    fenetre.dispatchEvent(new Event('click')); // premier toucher : audio débloqué
    await attendre();
    const ctx = contextes[0];
    ctx.joues.length = 0;
    document.getElementById('simple').click();
    document.getElementById('propre').click();
    document.getElementById('parent').click();
    document.getElementById('texte').click();
    expect(ctx.joues).toEqual(['clic', 'bravo']);
    arreter();
    document.getElementById('simple').click();
    expect(ctx.joues).toEqual(['clic', 'bravo']);
    document.body.innerHTML = '';
  });
});

// Part de l'énergie d'un extrait à la fréquence `f` (Goertzel) : ≈ 0,5 pour une sinusoïde pure, ≈ 0 sans elle.
function partFrequence(t, f, debut, duree) {
  const d = Math.floor(debut * FREQUENCE);
  const extrait = t.slice(d, d + Math.floor(duree * FREQUENCE));
  const w = (2 * Math.PI * f) / FREQUENCE;
  let [s1, s2] = [0, 0];
  for (const x of extrait) [s1, s2] = [x + 2 * Math.cos(w) * s1 - s2, s1];
  const puissance = s1 * s1 + s2 * s2 - 2 * Math.cos(w) * s1 * s2;
  const energie = extrait.reduce((e, x) => e + x * x, 0) || 1;
  return (2 * puissance) / (extrait.length * energie);
}

// Story #242 : les clochettes des confettis étaient un son à part (« celebration »), joué en même temps que bravo,
// caisse ou fanfare. Elles sont fusionnées dans ces trois sons : un seul son par événement fêté.
describe('Clochettes de la célébration fusionnées dans le son de l’événement (story #242)', () => {
  it('les sons fêtés sont exactement ceux qui portent les clochettes ; plus de fichier « celebration »', () => {
    expect([...SONS_AVEC_CLOCHETTES].sort()).toEqual([...SONS_FETE].sort());
    expect(NOMS_SONS).not.toContain('celebration');
    expect(readdirSync(dossierSons)).not.toContain('celebration.wav');
  });

  it('chaque événement fêté joue un son à clochettes, une réponse à revoir jamais', () => {
    const calcul = { operation: 'addition', a: 2, b: 3, resultat: 5 };
    const paiement = { ...calcul, articles: [{ prix: 2 }, { prix: 3 }] };
    expect(SONS_FETE).toContain(sonReponse(calcul, true));
    expect(SONS_FETE).toContain(sonReponse(paiement, true));
    expect(SONS_FETE).not.toContain(sonReponse(calcul, false));
    expect(SONS_FETE).toContain('fanfare'); // autocollant gagné (Exercice)
  });

  it.each(SONS_FETE)('%s : clochettes audibles à leur place, entières dans la durée du son', (nom) => {
    const { duree, clochettes } = RECETTES[nom];
    expect(clochettes + DUREE_CLOCHETTES).toBeLessThanOrEqual(duree + 1e-9);
    const t = echantillons(nom);
    // 4e clochette (do aigu) : présente dans sa fenêtre, absente avant les clochettes.
    const aigu = FREQUENCES_CLOCHETTES[3];
    const fenetre = clochettes + 3 * 0.07;
    expect(partFrequence(t, aigu, fenetre, 0.08), `${nom} : clochette`).toBeGreaterThan(0.05);
    expect(partFrequence(t, aigu, Math.max(0, clochettes - 0.1), 0.08), `${nom} : avant`).toBeLessThan(0.01);
  });

  it.each(SONS.filter((n) => !SONS_FETE.includes(n) && RECETTES[n].duree >= 0.3))('%s : sans clochettes', (nom) => {
    const t = echantillons(nom);
    expect(partFrequence(t, FREQUENCES_CLOCHETTES[3], 0.1, 0.08)).toBeLessThan(0.01);
  });

  it('partiels des clochettes sous la fréquence de Nyquist (aucun repli parasite)', () => {
    for (const f of FREQUENCES_CLOCHETTES) {
      const gardes = partielsSousNyquist([{ rapport: 1 }, { rapport: 2.76 }, { rapport: 5.4 }], f);
      expect(gardes.length).toBeGreaterThan(0);
      for (const p of gardes) expect(p.rapport * f).toBeLessThan(FREQUENCE / 2);
    }
  });
});

// Série d'additions fixe : 2 + 3 = 5.
const serieFixe = () =>
  Array.from({ length: 5 }, () => ({ operation: 'addition', a: 2, b: 3, resultat: 5, enonce: '2 + 3 = ?', propositions: [4, 5, 6] }));

describe('Composants partagés : bon son et son équivalent visuel', () => {
  it('bonne réponse → joie (Pilou joyeux + message) ; à revoir → son doux (encouragement + indice)', async () => {
    const utilisateur = userEvent.setup();
    render(<Exercice operation={trouverOperation('addition')} generer={serieFixe} gagner={() => null} />);
    await utilisateur.click(screen.getByRole('button', { name: '4' }));
    expect(sonsJoues()).toEqual(['encourage']);
    expect(screen.getByTestId('mascotte').dataset.expression).toBe('encourageante');
    expect(screen.queryByTestId('celebration')).toBeNull();
    expect(screen.getByRole('button', { name: 'Réessayer' })).toBeInTheDocument();
    await utilisateur.click(screen.getByRole('button', { name: 'Réessayer' }));
    await utilisateur.click(screen.getByRole('button', { name: '5' }));
    expect(sonsJoues()).toEqual(['encourage', 'bravo']); // un seul son par réponse (story #242)
    expect(screen.getByTestId('mascotte').dataset.expression).toBe('contente');
    expect(screen.getByTestId('celebration')).toBeInTheDocument();
    expect(screen.queryByTestId('paiement-valide')).toBeNull();
  });

  it('série terminée → fanfare avec l’autocollant qui apparaît ; rien si aucun autocollant', async () => {
    const utilisateur = userEvent.setup();
    const { AUTOCOLLANTS } = await import('../src/data/autocollants.js');
    for (const [gagne, attendu] of [
      [AUTOCOLLANTS[0], true],
      [null, false],
    ]) {
      jouerSon.mockClear();
      const { unmount } = render(<Exercice operation={trouverOperation('addition')} generer={serieFixe} gagner={() => gagne} />);
      for (let i = 0; i < 5; i += 1) {
        await utilisateur.click(screen.getByRole('button', { name: '5' }));
        await utilisateur.click(screen.getByRole('button', { name: 'Suivant' }));
      }
      expect(sonsJoues().includes('fanfare')).toBe(attendu);
      if (attendu) {
        expect(sonsJoues().slice(-2)).toEqual(['bravo', 'fanfare']); // dernière réponse, puis fin de série : jamais au même toucher
        expect(screen.getByTestId('celebration')).toBeInTheDocument();
        expect(within(screen.getByTestId('autocollant-gagne')).getByText(MESSAGE_AUTOCOLLANT)).toBeInTheDocument();
      } else expect(screen.queryByTestId('autocollant-gagne')).toBeNull();
      unmount();
    }
  });

  it('Petite boutique : pièce posée → son de pièce (argent qui tombe) ; paiement juste → tiroir-caisse + « Payé ! »', async () => {
    const utilisateur = userEvent.setup();
    rendreApp('/operation/addition/boutique');
    await utilisateur.click(screen.getByRole('button', { name: 'C’est parti !' }));
    const total = screen.getAllByTestId('prix').reduce((s, p) => s + Number.parseInt(p.textContent, 10), 0);
    let reste = total;
    for (const v of [50, 20, 10, 5, 2, 1]) {
      while (reste >= v) {
        await utilisateur.click(screen.getByRole('button', { name: `Poser ${v} €` }));
        reste -= v;
      }
    }
    expect(sonsJoues().length).toBeGreaterThan(0);
    expect(new Set(sonsJoues())).toEqual(new Set(['piece']));
    // équivalent visuel : l'argent posé est sur le plateau (animation CSS argent-tomber)
    expect(within(screen.getByTestId('plateau')).getAllByRole('button').length).toBe(sonsJoues().length);
    await utilisateur.click(screen.getByRole('button', { name: 'Valider' }));
    expect(sonsJoues().slice(-2)).toEqual(['piece', 'caisse']);
    expect(screen.getByTestId('paiement-valide')).toHaveTextContent('Payé !');
  });

  it('Rendre la monnaie (marché) juste → tiroir-caisse + « Monnaie rendue ! »', async () => {
    const { default: Feedback } = await import('../src/components/Feedback.jsx');
    const { genererEnonceMonnaie } = await import('../src/logique/marche.js');
    const exercice = genererEnonceMonnaie('fruits', 1, () => 0.3);
    render(<Feedback exercice={exercice} correcte onReessayer={() => {}} onSuivant={() => {}} />);
    expect(screen.getByTestId('paiement-valide')).toHaveTextContent('Monnaie rendue !');
    expect(sonReponse(exercice, true)).toBe('caisse');
  });

  it('toucher Pilou → son de la mascotte et Pilou qui salue (rejoué à chaque toucher)', async () => {
    const utilisateur = userEvent.setup();
    render(<Mascotte message="Coucou" />);
    const mascotte = screen.getByTestId('mascotte');
    expect(mascotte).not.toHaveClass('mascotte--coucou');
    await utilisateur.click(screen.getByRole('img', { name: 'Pilou, la mascotte hibou' }));
    expect(sonsJoues()).toEqual(['mascotte']);
    expect(mascotte).toHaveClass('mascotte--coucou');
    await utilisateur.click(screen.getByRole('img', { name: 'Pilou, la mascotte hibou' }));
    expect(sonsJoues()).toEqual(['mascotte', 'mascotte']);
    expect(mascotte.dataset.coucou).toBe('2');
  });

  it('« Présentation » → Pilou revient présenter le jeu avec son son', async () => {
    const utilisateur = userEvent.setup();
    localStorage.setItem('maths-en-jouant.presentations', JSON.stringify({ essai: true }));
    render(<PresentationJeu jeu="essai" message="Bienvenue" />);
    await utilisateur.click(screen.getByRole('button', { name: /Présentation/ }));
    expect(sonsJoues()).toEqual(['mascotte']);
    expect(screen.getByTestId('mascotte').dataset.expression).toBe('curieuse');
  });

  it('les jeux n’ont aucun son au rendu (rien avant un geste de l’enfant)', () => {
    rendreApp('/operation/addition/boutique');
    rendreApp('/operation/addition/marche');
    rendreApp('/operation/multiplication/panier');
    expect(jouerSon).not.toHaveBeenCalled();
  });
});

describe('Équivalents visuels (CSS)', () => {
  const css = readFileSync(join(src, 'styles.css'), 'utf8');
  it.each([
    ['.porte-monnaie__plateau .argent', 'argent-tomber'],
    ['.feedback__paiement', 'son-apparaitre'],
    ['.gain .autocollant', 'son-apparaitre'],
    ['.mascotte--coucou .mascotte__corps', 'mascotte-sauter'],
  ])('%s animé (%s), court, coupé si mouvement réduit', (selecteur, animation) => {
    const echappe = selecteur.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const regle = new RegExp(`(?:^|\\n)${echappe} \\{([^}]*)\\}`).exec(css)?.[1];
    expect(regle, selecteur).toBeDefined();
    expect(regle).toContain(`animation-name: ${animation};`);
    expect(Number.parseFloat(/animation-duration: ([\d.]+)s/.exec(regle)[1])).toBeLessThanOrEqual(1);
    if (!selecteur.startsWith('.mascotte'))
      expect(css).toMatch(new RegExp(`@media \\(prefers-reduced-motion: reduce\\) \\{\\s*${echappe} \\{\\s*animation: none;`));
  });
});
