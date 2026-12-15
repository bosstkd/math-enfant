// Pilou, la mascotte (stories #187 et #238) : trois expressions selon le moment, jamais triste ; petite fête
// (confettis ; leur son = celui de l'événement, clochettes fusionnées, story #242) pour une bonne réponse ou un
// autocollant ; mouvement réduit ; bouton son.
import { act, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  CONFETTIS,
  CONTEXTES_MASCOTTE,
  DUREE_CONFETTI_MS,
  DUREE_MAX_CELEBRATION_MS,
  EXPRESSIONS,
  NOMBRE_FORMES,
  VAGUES_MS,
  celebrationAnimee,
  dureeCelebration,
  estCelebre,
  expressionDe,
  expressionValide,
} from '../src/logique/mascotte.js';
import { SONS, SONS_FETE } from '../src/logique/sons.js';

vi.mock('../src/services/sons.js', async (original) => {
  const vrai = await original();
  return { ...vrai, jouerSon: vi.fn(), demarrerSons: vi.fn(() => () => {}) };
});

const { creerServiceSon, jouerSon } = await import('../src/services/sons.js');
const { default: Feedback } = await import('../src/components/Feedback.jsx');
const { default: Exercice, MESSAGE_AUTOCOLLANT } = await import('../src/components/Exercice.jsx');
const { default: Mascotte } = await import('../src/components/Mascotte.jsx');
const { PRESENTATION_BOUTIQUE } = await import('../src/pages/Boutique.jsx');
const { PRESENTATION_DIZAINES } = await import('../src/pages/Dizaines.jsx');
const { CLE_PRESENTATIONS } = await import('../src/services/presentations.js');
const { trouverOperation } = await import('../src/data/operations.js');
const { AUTOCOLLANTS } = await import('../src/data/autocollants.js');
const { choisirSonEnfant, etatSonLocal } = await import('../src/services/preferenceSon.js');
const { enregistrerSons } = await import('../src/services/reglages.js');
const { rendreApp } = await import('./rendu.jsx');

const ici = dirname(fileURLToPath(import.meta.url));
const src = join(ici, '..', 'src');
const css = readFileSync(join(src, 'styles.css'), 'utf8');

const exercice = { operation: 'addition', a: 2, b: 3, resultat: 5, enonce: '2 + 3 = ?', propositions: [4, 5, 6] };
const serieFixe = () => Array.from({ length: 5 }, () => ({ ...exercice }));
const pilou = () => screen.getByTestId('mascotte');
const sonsJoues = () => jouerSon.mock.calls.map(([nom]) => nom);

// Préférence « réduire les animations » simulée (jsdom n'a pas matchMedia).
function mouvementReduit(reduit) {
  window.matchMedia = vi.fn((requete) => ({
    matches: reduit && requete.includes('prefers-reduced-motion: reduce'),
    media: requete,
    addEventListener() {},
    removeEventListener() {},
  }));
}

beforeEach(() => {
  jouerSon.mockClear();
});

afterEach(() => {
  delete window.matchMedia;
});

describe('Expressions de Pilou (logique pure)', () => {
  it('trois expressions : contente, encourageante, curieuse ; repos neutre ; inconnue → neutre', () => {
    expect(EXPRESSIONS).toEqual(['contente', 'encourageante', 'curieuse']);
    for (const e of ['triste', 'fachee', 'moqueuse', undefined]) expect(expressionValide(e)).toBe('neutre');
  });

  it.each([
    ['debutExercice', 'curieuse'],
    ['ouvertureJeu', 'curieuse'],
    ['bonneReponse', 'contente'],
    ['autocollantGagne', 'contente'],
    ['finSerie', 'contente'],
    ['reponseARevoir', 'encourageante'],
    ['accueil', 'neutre'],
  ])('contexte %s → %s', (contexte, attendue) => {
    expect(expressionDe(contexte)).toBe(attendue);
  });

  it('seules la bonne réponse et l’autocollant gagné sont fêtés', () => {
    expect(Object.keys(CONTEXTES_MASCOTTE).filter(estCelebre).sort()).toEqual(['autocollantGagne', 'bonneReponse']);
  });

  it('célébration courte (< 2 s, délais compris) ; jamais dessinée avec le mouvement réduit', () => {
    expect(dureeCelebration()).toBeLessThan(DUREE_MAX_CELEBRATION_MS);
    expect(DUREE_MAX_CELEBRATION_MS).toBe(2000);
    expect(CONFETTIS.length).toBeGreaterThan(0);
    for (const c of CONFETTIS) {
      expect(c.x).toBeGreaterThanOrEqual(0);
      expect(c.x).toBeLessThanOrEqual(100);
      expect(VAGUES_MS[c.vague]).toBeDefined();
      expect(c.forme).toBeLessThan(NOMBRE_FORMES);
    }
    expect(celebrationAnimee({ celebration: 'x', mouvementReduit: false })).toBe(true);
    expect(celebrationAnimee({ celebration: 'x', mouvementReduit: true })).toBe(false);
    expect(celebrationAnimee({ celebration: null, mouvementReduit: false })).toBe(false);
  });
});

describe('Dessins des expressions', () => {
  it.each([
    ['neutre', 'yeux-ronds'],
    ['contente', 'yeux-rieurs'],
    ['encourageante', 'yeux-doux'],
    ['curieuse', 'yeux-curieux'],
  ])('%s : dessin dédié (%s) et classe d’animation', (expression, trait) => {
    render(<Mascotte message="Coucou" expression={expression} />);
    expect(pilou().dataset.expression).toBe(expression);
    expect(pilou()).toHaveClass(`mascotte--${expression}`);
    expect(pilou().querySelector(`[data-trait="${trait}"]`)).not.toBeNull();
  });

  it('jamais triste, fâchée ni moqueuse : chaque bouche dessinée est un sourire', () => {
    for (const expression of EXPRESSIONS) {
      const { unmount } = render(<Mascotte message="Coucou" expression={expression} />);
      const bouche = pilou().querySelector('.mascotte__bouche');
      expect(bouche, expression).not.toBeNull();
      const [x1, y1, , yc, x2, y2] = bouche.getAttribute('d').match(/-?[\d.]+/g).map(Number);
      expect(x2).toBeGreaterThan(x1);
      expect(yc, expression).toBeGreaterThan(Math.max(y1, y2)); // creux vers le bas = sourire
      unmount();
    }
    const code = readFileSync(join(src, 'components', 'Mascotte.jsx'), 'utf8');
    expect(code).not.toMatch(/['"](triste|fachee|fâchée|moqueuse|colere|colère)['"]/);
  });

  it('un seul composant de mascotte : le hibou n’est dessiné que par components/Mascotte.jsx', () => {
    const fichiers = readdirSync(src, { recursive: true }).filter((f) => /\.(js|jsx)$/.test(f));
    const dessinateurs = fichiers.filter((f) => readFileSync(join(src, f), 'utf8').includes('Pilou, la mascotte hibou'));
    expect(dessinateurs.map((f) => f.replaceAll('\\', '/'))).toEqual(['components/Mascotte.jsx']);
    // Les jeux passent tous par <Exercice> (donc par la même mascotte), jamais par un dessin propre.
    for (const page of ['EspaceOperation', 'Boutique', 'Marche', 'Panier', 'Dizaines']) {
      const code = readFileSync(join(src, 'pages', `${page}.jsx`), 'utf8');
      expect(code, page).toMatch(/<Exercice\b/);
    }
  });
});

describe('Expression affichée selon le moment de jeu', () => {
  it('ouverture d’un exercice : curieuse, sans fête', () => {
    render(<Exercice operation={trouverOperation('addition')} generer={serieFixe} gagner={() => null} />);
    expect(pilou().dataset.expression).toBe('curieuse');
    expect(screen.queryByTestId('celebration')).toBeNull();
  });

  it('bonne réponse : contente + confettis + un seul son (bravo, clochettes comprises), l’enfant continue tout de suite', async () => {
    const utilisateur = userEvent.setup();
    render(<Exercice operation={trouverOperation('addition')} generer={serieFixe} gagner={() => null} />);
    await utilisateur.click(screen.getByRole('button', { name: '5' }));
    expect(pilou().dataset.expression).toBe('contente');
    const fete = screen.getByTestId('celebration');
    expect(fete).toHaveAttribute('aria-hidden', 'true');
    expect(within(fete).queryAllByRole('button')).toHaveLength(0);
    expect(fete.querySelectorAll('.celebration__confetti')).toHaveLength(CONFETTIS.length);
    expect(sonsJoues()).toEqual(['bravo']); // story #242 : plus de second son superposé
    // Rien à attendre : « Suivant » est disponible et mène au calcul suivant, où Pilou redevient curieux.
    await utilisateur.click(screen.getByRole('button', { name: 'Suivant' }));
    expect(pilou().dataset.expression).toBe('curieuse');
  });

  it('réponse à revoir : encourageante, sans fête, la correction expliquée reste visible (indice puis solution)', async () => {
    const utilisateur = userEvent.setup();
    render(<Exercice operation={trouverOperation('addition')} generer={serieFixe} gagner={() => null} />);
    await utilisateur.click(screen.getByRole('button', { name: '4' }));
    expect(pilou().dataset.expression).toBe('encourageante');
    expect(screen.queryByTestId('celebration')).toBeNull();
    expect(sonsJoues()).toEqual(['encourage']);
    const correction = screen.getByRole('region', { name: 'Correction' });
    expect(within(correction).getByText('2 + 3 = ?')).toBeInTheDocument();
    expect(within(correction).getByRole('button', { name: 'Réessayer' })).toBeInTheDocument();
    await utilisateur.click(screen.getByRole('button', { name: 'Solution' }));
    expect(pilou().dataset.expression).toBe('encourageante');
    expect(within(correction).getByRole('button', { name: 'Suivant' })).toBeInTheDocument();
  });

  it('autocollant gagné : contente + confettis + célébration ; sans autocollant : contente sans fête', async () => {
    const utilisateur = userEvent.setup();
    for (const [gagne, fete] of [
      [AUTOCOLLANTS[0], true],
      [null, false],
    ]) {
      const { unmount } = render(<Exercice operation={trouverOperation('addition')} generer={serieFixe} gagner={() => gagne} />);
      for (let i = 0; i < 5; i += 1) {
        await utilisateur.click(screen.getByRole('button', { name: '5' }));
        await utilisateur.click(screen.getByRole('button', { name: 'Suivant' }));
      }
      jouerSon.mockClear();
      expect(pilou().dataset.expression).toBe('contente');
      expect(screen.queryByTestId('celebration') !== null).toBe(fete);
      if (fete) expect(within(screen.getByTestId('autocollant-gagne')).getByText(MESSAGE_AUTOCOLLANT)).toBeInTheDocument();
      unmount();
    }
  });

  // Story #242 : les confettis n'ont plus de son propre (il se superposait à bravo, caisse ou fanfare).
  it('confettis sans son propre : aucun son joué par Mascotte pour une fête, quel que soit le nombre de rendus', () => {
    const { rerender } = render(<Mascotte message="Bravo" expression="contente" celebration="a" />);
    rerender(<Mascotte message="Bravo !" expression="contente" celebration="a" />);
    rerender(<Mascotte message="Bravo" expression="contente" celebration="b" />);
    rerender(<Mascotte message="Bravo" expression="encourageante" celebration={null} />);
    expect(sonsJoues()).toEqual([]);
  });

  it.each([
    ['Petite boutique', '/operation/addition/boutique', 'boutique', PRESENTATION_BOUTIQUE],
    ['Dizaines et unités', '/dizaines', 'dizaines', PRESENTATION_DIZAINES],
  ])('%s : présenté par Pilou curieux à la première ouverture, puis à la demande', async (_nom, chemin, jeu, message) => {
    const utilisateur = userEvent.setup();
    const premiere = rendreApp(chemin);
    const presentation = screen.getByTestId('presentation');
    expect(presentation).toHaveTextContent(message);
    expect(presentation.querySelector('[data-expression]').dataset.expression).toBe('curieuse');
    expect(JSON.parse(localStorage.getItem(CLE_PRESENTATIONS))[jeu]).toBe(true);
    await utilisateur.click(screen.getByRole('button', { name: 'C’est parti !' }));
    expect(screen.queryByTestId('presentation')).toBeNull();
    premiere.unmount();

    rendreApp(chemin);
    expect(screen.queryByTestId('presentation')).toBeNull();
    await utilisateur.click(screen.getByRole('button', { name: /Présentation/ }));
    expect(screen.getByTestId('presentation')).toHaveTextContent(message);
  });

  it('message d’une seule phrase courte', () => {
    for (const m of [PRESENTATION_BOUTIQUE, PRESENTATION_DIZAINES]) {
      expect(m.split(/[.!?]/).filter((p) => p.trim()).length).toBe(1);
      expect(m.length).toBeLessThanOrEqual(90);
    }
  });

  it.each([
    ['monde Addition', '/operation/addition'],
    ['Petite boutique', '/operation/division/boutique'],
    ['Le panier', '/operation/multiplication/panier'],
    ['Dizaines et unités', '/dizaines'],
  ])('%s : même mascotte, curieuse à l’ouverture de l’exercice', (_nom, chemin) => {
    localStorage.setItem(
      CLE_PRESENTATIONS,
      JSON.stringify({ boutique: true, marche: true, monnaie: true, 'panier-sachets': true, 'panier-partage': true, dizaines: true }),
    );
    rendreApp(chemin);
    const mascottes = screen.getAllByTestId('mascotte');
    expect(mascottes).toHaveLength(1);
    expect(mascottes[0].dataset.expression).toBe('curieuse');
  });

  it('le marché : même mascotte, curieuse une fois l’étal choisi', async () => {
    const utilisateur = userEvent.setup();
    localStorage.setItem(CLE_PRESENTATIONS, JSON.stringify({ marche: true }));
    rendreApp('/operation/addition/marche');
    await utilisateur.click(screen.getByTestId('etal-fruits'));
    expect(pilou().dataset.expression).toBe('curieuse');
  });
});

describe('Mouvement réduit', () => {
  it('l’expression change par simple changement d’image, sans confettis (le son suit le bouton son)', async () => {
    mouvementReduit(true);
    const utilisateur = userEvent.setup();
    render(<Exercice operation={trouverOperation('addition')} generer={serieFixe} gagner={() => null} />);
    expect(pilou().dataset.expression).toBe('curieuse');
    expect(pilou().querySelector('[data-trait="yeux-curieux"]')).not.toBeNull();
    await utilisateur.click(screen.getByRole('button', { name: '5' }));
    expect(pilou().dataset.expression).toBe('contente');
    expect(pilou().querySelector('[data-trait="yeux-rieurs"]')).not.toBeNull();
    expect(screen.queryByTestId('celebration')).toBeNull();
  });

  it('sans préférence : confettis dessinés', () => {
    mouvementReduit(false);
    render(<Mascotte message="Bravo" expression="contente" celebration />);
    expect(screen.getByTestId('celebration')).toBeInTheDocument();
  });

  it('CSS : confettis courts, une seule fois, calque sans pointeur ; coupés avec le mouvement réduit', () => {
    const regle = (s) => new RegExp(`(?:^|\\n)${s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')} \\{([^}]*)\\}`).exec(css)?.[1];
    const calque = regle('.celebration');
    expect(calque).toContain('pointer-events: none;');
    expect(calque).toContain('position: absolute;');
    expect(calque).toContain('overflow: hidden;');
    const confetti = regle('.celebration__confetti');
    expect(confetti).toContain('animation-name: confetti-tomber;');
    expect(confetti).toContain('animation-iteration-count: 1;');
    expect(Number.parseFloat(/animation-duration: ([\d.]+)s/.exec(confetti)[1]) * 1000).toBe(DUREE_CONFETTI_MS);
    expect(confetti).toContain('opacity: 0;'); // état de base = état final : rien ne reste à l'écran
    expect(regle('.mascotte__scene')).toContain('position: relative;');
    VAGUES_MS.forEach((ms, vague) => {
      if (vague === 0) return;
      expect(regle(`.celebration__confetti[data-vague="${vague}"]`)).toContain(`animation-delay: ${ms / 1000}s;`);
    });
    expect(css).toMatch(/@media \(prefers-reduced-motion: reduce\) \{\s*\.celebration \{\s*display: none;/);
    expect(css).toMatch(/@media \(prefers-reduced-motion: reduce\)\s*\{\s*\.mascotte \* \{\s*animation: none;/);
  });
});

// Faux Web Audio minimal : enregistre les sons réellement lus.
function fauxAudio() {
  const joues = [];
  class FauxContexte {
    constructor() {
      this.state = 'running';
      this.destination = {};
    }
    resume() {
      return Promise.resolve();
    }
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

describe('Son de célébration : service centralisé, muet selon le bouton son', () => {
  async function serviceDebloque() {
    const { fenetre, joues } = fauxAudio();
    const service = creerServiceSon({
      fichiers: Object.fromEntries(SONS.map((s) => [s, `${s}.wav`])),
      charger: (url) => Promise.resolve(new TextEncoder().encode(url.replace('.wav', '')).buffer),
      autorise: () => etatSonLocal().actif, // même règle que le service de l'application
    });
    const arreter = service.demarrer(fenetre, document);
    fenetre.dispatchEvent(new Event('click'));
    await act(async () => {});
    return { service, joues, arreter };
  }

  it('confettis : plus de son « celebration » à part ; les sons fêtés passent par le service centralisé', () => {
    expect(SONS).not.toContain('celebration');
    expect(SONS_FETE.every((nom) => SONS.includes(nom))).toBe(true);
    const code = readFileSync(join(src, 'components', 'Mascotte.jsx'), 'utf8');
    expect(code).toMatch(/import \{ jouerSon \} from '\.\.\/services\/sons\.js'/);
    expect([...code.matchAll(/jouerSon\(([^)]*)\)/g)].map((m) => m[1])).toEqual(["'mascotte'"]); // toucher de Pilou seulement
    expect(code).not.toMatch(/AudioContext|new Audio/);
  });

  it('son actif : joué ; bouton son coupé par l’enfant : muet ; sons coupés par le parent : muet', async () => {
    const { service, joues, arreter } = await serviceDebloque();
    expect(service.jouer('fanfare')).toBe(true);
    choisirSonEnfant(false);
    expect(service.jouer('fanfare')).toBe(false);
    choisirSonEnfant(true);
    expect(service.jouer('fanfare')).toBe(true);
    await act(() => enregistrerSons(false));
    expect(service.jouer('fanfare')).toBe(false);
    expect(joues).toEqual(['fanfare', 'fanfare']);
    arreter();
  });
});
