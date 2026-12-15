// @vitest-environment node
// Charte graphique de l'espace enfant (story #236) : un seul thème (src/theme.css) pour la palette, la police, les
// tailles de texte, les zones touchables, les espacements et les arrondis ; contrastes de chaque couleur de la palette ;
// police fournie avec l'application ; zones touchables ≥ 56 px ; rien qui déborde à 360 / 768 px ; mouvement réduit.
// jsdom ne calcule pas la mise en page : les mêmes critères sont mesurés dans les vrais navigateurs
// (e2e/miseEnPage.e2e.js et e2e/charte.e2e.js, 360 et 768 px).
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import Dessin from '../src/components/Dessin.jsx';
import { JEU_DIZAINES, NOTIONS, OPERATIONS } from '../src/data/operations.js';
import { ICONES_MODES } from '../src/logique/dizaines.js';

const racine = join(import.meta.dirname, '..');
const src = join(racine, 'src');
const lire = (...chemin) => readFileSync(join(racine, ...chemin), 'utf8');
const theme = lire('src', 'theme.css');
const styles = lire('src', 'styles.css');
const sansCommentaires = (css) => css.replace(/\/\*[\s\S]*?\*\//g, '');

// Variables du thème (bloc :root).
const blocRacine = /:root\s*\{([^}]*)\}/.exec(sansCommentaires(theme))[1];
const VARIABLES = Object.fromEntries([...blocRacine.matchAll(/(--[\w-]+):\s*([^;]+);/g)].map((m) => [m[1], m[2].trim()]));
const PALETTE = Object.fromEntries(Object.entries(VARIABLES).filter(([nom]) => nom.startsWith('--couleur-')));
const resoudre = (valeur) => {
  let v = valeur;
  for (let i = 0; i < 10 && /var\(--/.test(v); i += 1) v = v.replace(/var\((--[\w-]+)\)/g, (tout, nom) => VARIABLES[nom] ?? tout);
  return v;
};
const px = (valeur) => Number.parseFloat(resoudre(valeur));

// Contraste WCAG 2.x entre deux couleurs #rrggbb.
function luminance(hex) {
  const [r, g, b] = [1, 3, 5].map((i) => Number.parseInt(hex.slice(i, i + 2), 16) / 255)
    .map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
const longue = (hex) => (hex.length === 4 ? `#${[...hex.slice(1)].map((c) => c + c).join('')}` : hex).toLowerCase();
function contraste(a, b) {
  const [claire, sombre] = [luminance(longue(a)), luminance(longue(b))].sort((x, y) => y - x);
  return (claire + 0.05) / (sombre + 0.05);
}
const couleur = (nom) => {
  const v = PALETTE[`--couleur-${nom}`];
  if (!v) throw new Error(`--couleur-${nom} absente du thème`);
  return v;
};

const TEXTE = 4.5; // texte courant
const GROS = 3; // gros texte (≥ 24 px, ou ≥ 18,66 px gras) et icônes / bords de zones touchables

// Couples (couleur, fond, seuil) réellement employés par styles.css. Chaque couleur de la palette doit figurer dans au
// moins un couple : une couleur ajoutée au thème sans contrôle fait échouer le test.
const OPERATIONS_ET_JEUX = ['addition', 'soustraction', 'multiplication', 'division', 'dizaines'];
const COUPLES = [
  ['texte', 'surface', TEXTE],
  ['texte', 'surface-douce', TEXTE],
  ['texte', 'creme', TEXTE],
  ['texte', 'rose-pale', TEXTE],
  ['texte', 'beige', TEXTE],
  ['texte', 'silhouette', TEXTE],
  ['texte', 'or', TEXTE],
  ['texte', 'billet', TEXTE],
  ['texte-doux', 'surface', TEXTE],
  ['texte-doux', 'creme', TEXTE], // bouton « Parents » sur le fond de page
  ['texte-doux', 'rose-pale', TEXTE],
  ['texte-doux', 'beige', TEXTE],
  ['bordure', 'surface', GROS], // bord des zones touchables discrètes et des emplacements vides
  ['bordure', 'silhouette', GROS],
  ['accent', 'surface', TEXTE], // bouton « Présentation », contours de focus
  ['accent', 'creme', TEXTE], // titre de l'application
  ['accent', 'rose-pale', TEXTE],
  ['accent', 'accent-pale', TEXTE], // objet choisi
  ['sur-couleur', 'accent', TEXTE], // « Mes progrès », réponse choisie
  ['accent-fonce', 'accent-pale', TEXTE], // notion « À découvrir »
  ['surlignage', 'surface', GROS], // halo de la correction animée
  ['sur-couleur', 'vif', TEXTE], // « Mon album »
  ['vif', 'surface', TEXTE], // « Tu as gagné un autocollant ! »
  ['vif', 'creme', TEXTE],
  ['reussite', 'reussite-pale', TEXTE], // notion acquise, « Payé ! »
  ['attention', 'attention-pale', TEXTE], // notion « À revoir »
  ['attention', 'surface', TEXTE], // message du contrôle parental
  ['or-bord', 'surface', GROS], // bord des pièces
  ['or-bord', 'surface-douce', GROS],
  ['billet-bord', 'surface', GROS], // bord des billets
  ['billet-bord', 'surface-douce', GROS],
  // Couleur de chaque opération / jeu : fond des gros boutons à texte blanc, bords et titres sur la page.
  ...OPERATIONS_ET_JEUX.flatMap((op) => [
    ['sur-couleur', op, TEXTE],
    [op, 'surface', TEXTE],
    [op, 'surface-douce', TEXTE],
    [op, 'creme', GROS],
    [op, 'rose-pale', GROS],
  ]),
];

// Icônes des boutons de l'espace enfant (dessins SVG) et fond du bouton qui les porte.
const ICONES_BOUTONS = [
  ['maison', 'surface'], // Accueil
  ['fleche-retour', 'surface'], // retour à l'opération
  ['boutique', 'surface'], // carte « Petite boutique »
  ['etal', 'surface'], // carte « Le marché »
  ['panier', 'surface'], // carte « Le panier »
  ['grenouille', 'surface'], // carte « La grenouille », « Un saut »
  ['balance', 'surface'], // carte « La balance »
  ['hibou', 'surface'], // « Présentation »
  ['son', 'surface'], // bouton son
  ['son-coupe', 'surface'],
  ['son-coupe', 'beige'], // bouton son bloqué par les parents
  ['cadenas', 'beige'],
  ['cadenas', 'creme'], // « Parents »
  ['etoile', 'accent'], // « Mes progrès »
  ['livre', 'vif'], // « Mon album »
  ...Object.values(ICONES_MODES).map((icone) => [icone, 'surface']), // modes des dizaines
];

describe('Thème : un seul endroit pour la palette, la police et les tailles', () => {
  it('le thème définit palette, police, tailles de texte, zones touchables, espacements et arrondis', () => {
    expect(Object.keys(PALETTE).length).toBeGreaterThan(10);
    for (const v of Object.values(PALETTE)) expect(v).toMatch(/^#[0-9a-f]{6}$/);
    expect(VARIABLES['--police']).toMatch(/^'Andika',/);
    for (const prefixe of ['--texte-', '--touche', '--espace-', '--arrondi-']) {
      expect(Object.keys(VARIABLES).some((n) => n.startsWith(prefixe)), prefixe).toBe(true);
    }
    expect(VARIABLES['--touche-min']).toBe('56px');
    expect(px(VARIABLES['--touche'])).toBeGreaterThanOrEqual(56);
  });

  it('le thème est chargé avant les styles des écrans', () => {
    const main = lire('src', 'main.jsx');
    expect(main.indexOf("import './theme.css';")).toBeGreaterThan(-1);
    expect(main.indexOf("import './theme.css';")).toBeLessThan(main.indexOf("import './styles.css';"));
  });

  it('styles.css n’écrit aucune couleur, police ni taille de texte en dur : seulement les variables du thème', () => {
    const css = sansCommentaires(styles);
    expect(css.match(/#[0-9a-f]{3,8}\b/gi) ?? []).toEqual([]);
    expect(css.match(/\b(?:rgba?|hsla?)\(/g) ?? []).toEqual([]);
    for (const [, valeur] of css.matchAll(/font-family:\s*([^;]+);/g)) expect(['var(--police)', 'inherit']).toContain(valeur.trim());
    for (const [, valeur] of css.matchAll(/font-size:\s*([^;]+);/g)) {
      expect(valeur.trim()).toMatch(/^(?:var\(--texte-[a-z-]+\)|clamp\(var\(--texte-[a-z-]+\), [\d.]+vw, var\(--texte-[a-z-]+\)\))$/);
    }
    // Couleurs : variables du thème, ou --couleur locale posée par une page (= variable du thème de l'opération).
    for (const [, nom] of css.matchAll(/var\((--[\w-]+)\)/g)) {
      expect(nom === '--couleur' || nom in VARIABLES, `${nom} absente du thème`).toBe(true);
    }
    for (const [, propriete, valeur] of css.matchAll(/\n\s+((?:background|border|outline|color|box-shadow)[a-z-]*):\s*([^;]+);/g)) {
      expect(valeur.replace(/var\(--[\w-]+\)/g, ''), `${propriete}: ${valeur}`).not.toMatch(/\b(?:white|black|red|blue|green|yellow|pink|purple|orange|gray|grey)\b/);
    }
  });

  it('couleur des opérations et du jeu des dizaines = variable du thème', () => {
    for (const notion of [...NOTIONS, JEU_DIZAINES, ...OPERATIONS]) {
      expect(notion.couleur).toBe(`var(--couleur-${notion.id})`);
      expect(PALETTE[`--couleur-${notion.id}`]).toBeDefined();
    }
  });

  it('composants de l’espace enfant : aucune couleur en dur hors dessins d’illustration', () => {
    // Dessins SVG (illustrations avec contour sombre) : leurs propres couleurs, comme les autocollants.
    const ILLUSTRATIONS = ['components/Dessin.jsx', 'components/Mascotte.jsx', 'components/BarreDix.jsx', 'components/CubeUnite.jsx',
      'components/BandeauArgent.jsx', 'data/autocollants.js'];
    const fichiers = [];
    const parcourir = (d) => {
      for (const f of readdirSync(d)) {
        const p = join(d, f);
        if (statSync(p).isDirectory()) parcourir(p);
        else if (/\.(jsx?|css)$/.test(f) && !f.endsWith('.css')) fichiers.push(p);
      }
    };
    parcourir(src);
    for (const f of fichiers) {
      const chemin = relative(src, f).split('\\').join('/');
      if (ILLUSTRATIONS.includes(chemin)) continue;
      const code = readFileSync(f, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1');
      expect(code.match(/['"`]#[0-9a-f]{3,8}['"`]/gi) ?? [], chemin).toEqual([]);
    }
  });
});

describe('Contrastes de la palette', () => {
  it('chaque couleur de la palette est contrôlée', () => {
    const controlees = new Set(COUPLES.flatMap(([a, b]) => [`--couleur-${a}`, `--couleur-${b}`]));
    expect(Object.keys(PALETTE).filter((nom) => !controlees.has(nom))).toEqual([]);
  });

  it.each(COUPLES)('%s sur %s : contraste ≥ %s:1', (texte, fond, seuil) => {
    expect(contraste(couleur(texte), couleur(fond))).toBeGreaterThanOrEqual(seuil);
  });

  it.each(ICONES_BOUTONS)('icône « %s » sur %s : un contour ≥ 3:1', (icone, fond) => {
    const svg = renderToStaticMarkup(createElement(Dessin, { nom: icone }));
    const couleurs = [...svg.matchAll(/(?:fill|stroke)="(#[0-9a-f]{3,6})"/gi)].map((m) => m[1]);
    expect(couleurs.length, icone).toBeGreaterThan(0);
    expect(Math.max(...couleurs.map((c) => contraste(c, couleur(fond))))).toBeGreaterThanOrEqual(GROS);
  });

  it('calcul du contraste conforme à WCAG (noir sur blanc = 21:1, blanc sur blanc = 1:1)', () => {
    expect(contraste('#000000', '#ffffff')).toBeCloseTo(21, 5);
    expect(contraste('#fff', '#ffffff')).toBeCloseTo(1, 5);
  });
});

describe('Police très lisible, fournie avec l’application', () => {
  const faces = [...theme.matchAll(/@font-face\s*\{([^}]*)\}/g)].map((m) => m[1]);

  it('Andika normale et grasse, fichiers locaux présents (licence OFL jointe)', () => {
    expect(faces.map((f) => /font-weight:\s*(\d+)/.exec(f)[1]).sort()).toEqual(['400', '700']);
    for (const face of faces) {
      expect(face).toMatch(/font-family:\s*'Andika'/);
      const urls = [...face.matchAll(/url\('([^']+)'\)/g)].map((m) => m[1]);
      expect(urls.length).toBeGreaterThan(0);
      for (const url of urls) {
        expect(url).toMatch(/^\.\/assets\/polices\/[\w-]+\.woff2$/);
        expect(existsSync(join(src, url)), url).toBe(true);
      }
    }
    expect(existsSync(join(src, 'assets', 'polices', 'LICENCE-OFL.txt'))).toBe(true);
  });

  it('aucune adresse extérieure dans les feuilles de style ni dans la page', () => {
    for (const texte of [theme, styles, lire('index.html')]) {
      expect(sansCommentaires(texte)).not.toMatch(/https?:\/\/|url\(['"]?\/\/|@import/);
    }
  });

  it('toute la page emploie la police du thème', () => {
    expect(/\nbody\s*\{[^}]*font-family:\s*var\(--police\);/.test(styles)).toBe(true);
  });
});

describe('Zones touchables et débordement (360 px téléphone, 768 px tablette)', () => {
  const regle = (selecteur) => {
    const echappe = selecteur.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const m = new RegExp(`(?:^|\\n)${echappe}\\s*\\{([^}]*)\\}`).exec(styles);
    return m && Object.fromEntries([...m[1].matchAll(/([\w-]+):\s*([^;]+);/g)].map((d) => [d[1], d[2].trim()]));
  };

  // Classe principale (1re classe) de chaque <button> des composants et pages.
  function classesBoutons() {
    const classes = new Map();
    const parcourir = (d) => {
      for (const f of readdirSync(d)) {
        const p = join(d, f);
        if (statSync(p).isDirectory()) parcourir(p);
        else if (f.endsWith('.jsx')) {
          const code = readFileSync(p, 'utf8');
          for (const m of code.matchAll(/<button\b/g)) {
            const balise = code.slice(m.index + 7).split(/<[a-zA-Z/]/)[0];
            const classe = /className=(?:\{`|"|\{')([a-z0-9_-]+)/.exec(balise)?.[1];
            classes.set(classe ?? `(sans classe) ${relative(src, p)}`, relative(src, p));
          }
        }
      }
    };
    parcourir(src);
    return classes;
  }

  it('chaque bouton mesure au moins 56 × 56 px (--touche-min)', () => {
    const classes = classesBoutons();
    expect(classes.size).toBeGreaterThan(15);
    const min = px(VARIABLES['--touche-min']);
    for (const [classe, fichier] of classes) {
      const r = regle(`.${classe}`);
      expect(r, `${classe} (${fichier}) : règle CSS absente`).not.toBeNull();
      const largeur = Math.max(px(r['min-width'] ?? '0'), px(r.width ?? '0'));
      const hauteur = Math.max(px(r['min-height'] ?? '0'), px(r.height ?? '0'));
      expect(largeur, `${classe} : largeur`).toBeGreaterThanOrEqual(min);
      expect(hauteur, `${classe} : hauteur`).toBeGreaterThanOrEqual(min);
    }
  });

  it('les tailles touchables plus petites que --touche-min sont réservées à l’espace parent', () => {
    const petites = Object.entries(VARIABLES).filter(([n, v]) => n.startsWith('--touche') && px(v) < 56).map(([n]) => n);
    expect(petites).toEqual(['--touche-parent']);
    for (const m of styles.matchAll(/\n([^\n{]+)\{[^}]*var\(--touche-parent\)/g)) {
      expect(m[1].trim(), 'zone touchable de l’espace enfant sous 56 px').toMatch(/^\.(?:reglage-sons|tableau-parent)/);
    }
  });

  it.each([360, 768])('rien de plus large que l’écran de %s px', (ecran) => {
    const page = regle('.page');
    expect(page.width).toBe('100%');
    const contenu = Math.min(ecran, px(page['max-width'])) - 2 * px(page.padding);
    // Largeurs fixes (variables du thème comprises) : jamais plus larges que l'écran le plus étroit.
    for (const [, propriete, valeur] of styles.matchAll(/\n\s+((?:min-)?width):\s*([^;]+);/g)) {
      const v = resoudre(valeur);
      if (/^\d+(?:\.\d+)?px$/.test(v)) expect(px(v), `${propriete}: ${valeur}`).toBeLessThanOrEqual(360);
    }
    // Grilles à colonnes fixes : tiennent dans la largeur utile de la page.
    for (const m of styles.matchAll(/\n([^\n{]+)\{([^}]*)\}/g)) {
      const colonnes = /grid-template-columns:\s*([^;]+);/.exec(m[2])?.[1];
      if (!colonnes || /repeat\(auto|minmax\(0/.test(colonnes)) continue;
      const fixes = [...resoudre(colonnes).matchAll(/(?:^|\s)(\d+)px/g)].reduce((s, x) => s + Number(x[1]), 0);
      expect(fixes, `${m[1].trim()} : ${colonnes}`).toBeLessThanOrEqual(contenu);
    }
  });
});

describe('Mouvement réduit', () => {
  it('règle globale du thème : animations et transitions coupées partout', () => {
    const bloc = /@media \(prefers-reduced-motion: reduce\)\s*\{\s*\*,\s*\*::before,\s*\*::after\s*\{([^}]*)\}/.exec(theme);
    expect(bloc, 'règle globale absente').not.toBeNull();
    expect(bloc[1]).toMatch(/animation:\s*none !important;/);
    expect(bloc[1]).toMatch(/transition:\s*none !important;/);
  });

  it('chaque élément animé a pour état de base son état final (« simple changement d’image » si coupé)', () => {
    // animation-fill-mode both (ou backwards) : l'état initial ne vaut que pendant l'animation ; une fois coupée,
    // l'élément s'affiche dans son état de base. Aucune animation infinie.
    const css = sansCommentaires(styles);
    expect(css).not.toMatch(/infinite/);
    expect(css).not.toMatch(/animation-fill-mode:\s*forwards/);
  });
});
