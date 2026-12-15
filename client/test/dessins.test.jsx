// Illustrations en SVG (components/Dessin.jsx) : plus aucun émoji pour les autocollants, articles,
// objets à compter et enfants du partage (rendu identique sur tous les systèmes).
import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import Autocollant from '../src/components/Autocollant.jsx';
import Dessin, { DESSINS, NOMS_DESSINS } from '../src/components/Dessin.jsx';
import Etoiles from '../src/components/Etoiles.jsx';
import Feedback from '../src/components/Feedback.jsx';
import Partage, { VISAGES } from '../src/components/Partage.jsx';
import { AUTOCOLLANTS } from '../src/data/autocollants.js';
import { ARTICLES, OBJET_ARGENT, genererEnonceBoutique } from '../src/logique/boutique.js';
import { ICONES_MODES } from '../src/logique/dizaines.js';
import { OBJETS } from '../src/logique/feedback.js';
import { ICONES_NOTION } from '../src/logique/progression.js';

const EMOJI = /\p{Extended_Pictographic}/u;
// Icônes posées directement dans les pages et composants (anciens émojis).
const ICONES_ECRANS = ['maison', 'fleche-retour', 'boutique', 'trophee', 'briques', 'etoile', 'livre', 'cadenas', 'hibou', 'son', 'son-coupe'];
const SRC = join(dirname(fileURLToPath(import.meta.url)), '..', 'src');
const fichiersSource = (dossier = SRC) =>
  readdirSync(dossier, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? fichiersSource(join(dossier, e.name)) : /\.(jsx?|css|html)$/.test(e.name) ? [join(dossier, e.name)] : [],
  );
const lireSource = (f) => readFileSync(join(dirname(fileURLToPath(import.meta.url)), '..', 'src', f), 'utf8');

describe('Dessins SVG', () => {
  it('chaque illustration utilisée a son dessin', () => {
    const utilises = [
      ...AUTOCOLLANTS.map((a) => a.dessin),
      ...ARTICLES.map((a) => a.dessin),
      ...Object.values(OBJETS),
      OBJET_ARGENT,
      ...VISAGES,
      ...Object.values(ICONES_MODES),
      ...Object.values(ICONES_NOTION),
      ...ICONES_ECRANS,
    ];
    for (const nom of utilises) expect(NOMS_DESSINS, nom).toContain(nom);
    expect(new Set(VISAGES).size).toBe(5);
  });

  it.each(NOMS_DESSINS)('« %s » : SVG décoratif 64 × 64 non vide, sans texte', (nom) => {
    const { container } = render(<Dessin nom={nom} />);
    const svg = container.querySelector('svg');
    expect(svg).toHaveAttribute('viewBox', '0 0 64 64');
    expect(svg).toHaveAttribute('aria-hidden', 'true');
    expect(svg).toHaveAttribute('data-dessin', nom);
    expect(svg.classList.contains('dessin')).toBe(true);
    expect(svg.children.length).toBeGreaterThan(0);
    expect(svg.querySelector('text')).toBeNull();
    expect(typeof DESSINS[nom]).toBe('function');
  });

  it.each([
    'data/autocollants.js',
    'logique/boutique.js',
    'logique/feedback.js',
    'components/Dessin.jsx',
    'components/Autocollant.jsx',
    'components/Feedback.jsx',
    'components/Partage.jsx',
  ])('%s : aucun émoji', (fichier) => {
    expect(lireSource(fichier)).not.toMatch(EMOJI);
  });

  it('aucun émoji dans tout src/ (icônes des boutons comprises) : rendu identique sur tous les appareils', () => {
    const fichiers = fichiersSource();
    expect(fichiers.length).toBeGreaterThan(20);
    const avecEmoji = fichiers.filter((f) => EMOJI.test(readFileSync(f, 'utf8'))).map((f) => relative(SRC, f));
    expect(avecEmoji).toEqual([]);
  });

  it('aucun symbole dépendant des polices (étoiles, flèches, coches, formes) hors commentaires', () => {
    // Flèches, symboles techniques, formes géométriques, symboles divers, dingbats (★ ✓ ← ▶ ☆…) ; le signe
    // moins mathématique (−, U+2212) des opérations reste du texte.
    const SYMBOLES = /[\u2190-\u21FF\u2300-\u23FF\u25A0-\u27BF\u2B00-\u2BFF]/u;
    const sansCommentaires = (code) => code.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1');
    const avecSymbole = fichiersSource().filter((f) => SYMBOLES.test(sansCommentaires(readFileSync(f, 'utf8'))));
    expect(avecSymbole.map((f) => relative(SRC, f))).toEqual([]);
  });

  it('étoiles du niveau dessinées en SVG (pleines puis grisées)', () => {
    render(<Etoiles niveau={2} />);
    const niveau = screen.getByRole('img', { name: 'Niveau 2 sur 3' });
    expect(niveau.querySelectorAll('svg[data-dessin="etoile"]')).toHaveLength(3);
    expect(niveau.querySelectorAll('.niveau__etoile--pleine svg')).toHaveLength(2);
    expect(niveau.textContent).toBe('');
  });

  it('autocollant, objets de la correction et enfants du partage rendus en SVG', () => {
    const { container, unmount } = render(<Autocollant autocollant={AUTOCOLLANTS[0]} />);
    expect(screen.getByRole('img', { name: 'Soleil' }).querySelector('svg[data-dessin="soleil"]')).not.toBeNull();
    expect(container.textContent).toBe('');
    unmount();

    const correction = render(
      <Feedback exercice={{ operation: 'division', a: 6, b: 2, resultat: 3 }} correcte={false} aleatoire={() => 0} />,
    );
    const illustration = screen.getByTestId('illustration');
    expect(illustration.querySelectorAll('svg[data-dessin="bonbon"]')).toHaveLength(6);
    expect(illustration.textContent).not.toMatch(EMOJI);
    correction.unmount();

    const exercice = genererEnonceBoutique('division', 1, () => 0);
    render(<Partage exercice={exercice} onRepondre={() => {}} />);
    const enfants = screen.getAllByTestId('enfant');
    enfants.forEach((e, i) => expect(within(e).getByRole('button', { name: `Enfant ${i + 1}` }).querySelector(`svg[data-dessin="${VISAGES[i]}"]`)).not.toBeNull());
    expect(document.body.textContent).not.toMatch(EMOJI);
  });
});
