// @vitest-environment node
// Relecture automatique de tous les textes de l'espace enfant : chaque chaîne et chaque texte JSX
// des fichiers de l'espace enfant est contrôlé, y compris les textes ajoutés plus tard
// (inutile de penser à écrire un test pour chaque nouveau message).
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join, posix, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { FAMILLES_NEGATIVES, MOTS_NEGATIFS, NEGATIONS, estNegatif } from './motsNegatifs.js';
import { MOTS_RELUS } from './vocabulaireEnfant.js';

const src = join(dirname(fileURLToPath(import.meta.url)), '..', 'src');

// Classement automatique (aucune liste de fichiers à tenir à la main) :
// - espace parent = fichiers atteints, par leurs imports, uniquement depuis la page de la route `/parent`
//   (lue dans App.jsx) : un nouveau composant ou module parent est exclu d'office dès qu'il y est importé ;
// - `services/` = stockage et réseau, aucun texte affiché (vérifié : ni JSX, ni import d'écran ou de composant) ;
// - tout le reste (y compris un fichier encore importé nulle part) est relu comme un texte de l'espace enfant.
export const ROUTE_PARENT = '/parent';
export const DOSSIER_SANS_TEXTE = 'services/';

function fichiers(dossier) {
  return readdirSync(dossier, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? fichiers(join(dossier, e.name)) : /\.(js|jsx)$/.test(e.name) ? [join(dossier, e.name)] : [],
  );
}

// Sources de `src/` : Map chemin relatif (« pages/Accueil.jsx ») → code.
export function lireSources(dossier = src) {
  return new Map(fichiers(dossier).map((f) => [relative(dossier, f).replaceAll('\\', '/'), readFileSync(f, 'utf8')]));
}

// Fichiers de `src/` importés par un source (imports statiques et dynamiques, réexportations), chemins relatifs à src.
export function importsDuSource(chemin, code, sources) {
  const cibles = [];
  for (const m of code.matchAll(/\b(?:import|export)\s*(?:[^'"`;]*?\sfrom\s*)?\(?\s*['"](\.{1,2}\/[^'"]+)['"]/g)) {
    const cible = posix.normalize(posix.join(posix.dirname(chemin), m[1]));
    if (sources.has(cible)) cibles.push(cible);
  }
  return cibles;
}

// Fichiers atteints depuis `depart` en suivant les imports, sans entrer dans `exclus` (fichiers ou dossier services/).
function atteints(depart, sources, exclus = new Set()) {
  const vus = new Set();
  const pile = depart.filter((f) => !exclus.has(f));
  while (pile.length > 0) {
    const f = pile.pop();
    if (vus.has(f) || exclus.has(f) || f.startsWith(DOSSIER_SANS_TEXTE)) continue;
    vus.add(f);
    pile.push(...importsDuSource(f, sources.get(f), sources));
  }
  return vus;
}

// Page affichée par la route `/parent` (d'après App.jsx et ses imports).
export function pageParent(sources) {
  const app = sources.get('App.jsx') ?? '';
  const element = new RegExp(`path=["']${ROUTE_PARENT}["']\\s+element=\\{<(\\w+)`).exec(app)?.[1];
  const chemin = element && new RegExp(`import\\s+${element}\\s+from\\s+['"](\\.[^'"]+)['"]`).exec(app)?.[1];
  return chemin ? posix.normalize(chemin) : null;
}

// Classement de chaque fichier de src : 'enfant' | 'parent' | 'sans-texte'.
export function classerFichiers(sources) {
  const parent = pageParent(sources);
  if (!parent || !sources.has(parent)) throw new Error(`Route ${ROUTE_PARENT} introuvable dans App.jsx`);
  const racines = [...sources.keys()].filter((f) => ['main.jsx', 'App.jsx'].includes(f));
  const enfant = atteints(racines, sources, new Set([parent]));
  const parentSeul = [...atteints([parent], sources)].filter((f) => !enfant.has(f));
  return new Map(
    [...sources.keys()].map((f) => [f, f.startsWith(DOSSIER_SANS_TEXTE) ? 'sans-texte' : parentSeul.includes(f) ? 'parent' : 'enfant']),
  );
}

export function fichiersEspaceEnfant(sources = lireSources()) {
  return [...classerFichiers(sources)].filter(([, c]) => c === 'enfant').map(([f]) => join(src, f));
}

// Attributs DOM/SVG standard (et clés de style) dont la valeur n'est jamais affichée : classes, rôles, identifiants,
// attributs de test, tracés et styles SVG ; comparaisons (`=== 'string'`, `case 'x':`). Les props propres aux
// composants (ex. `nom="une unité"`, affiché) restent relues.
const ATTRIBUTS_TECHNIQUES =
  /(?:\b(?:className|role|type|key|id|htmlFor|focusable|d|points|transform|viewBox|fill|stroke|strokeLinecap|strokeLinejoin|fontWeight|textAnchor|dominantBaseline|xmlns)|\bdata-[\w-]+|\baria-(?:hidden|pressed|live|current|checked))\s*[:=]\s*\{?\s*$/;
const COMPARAISON = /(?:===|!==|\bcase|getElementById\()\s*$/;
// Forme technique : identifiant (camelCase, snake_case, clé pointée, `enfant-1`), chemin, tracé ou transformation SVG.
// Un mot composé (« porte-monnaie ») peut être affiché : seul le contexte (className…) le dit technique.
const IDENTIFIANT =
  /^(?:[a-z]+[A-Z][A-Za-z0-9]*|[A-Za-z0-9-]*[A-Za-z0-9](?:[_./:][A-Za-z0-9:-]+)+|[a-z]+(?:-[a-z]+)*-\d+|\.{0,2}\/[\w/:.-]*|(?=[^\n]*\d)[MLQCAZHVS][\dMLQCAZHVSmlqcazhvs\s.,-]*|(?:rotate|translate|scale)\([^)]*\))$/;

// Vrai si la chaîne est technique (jamais montrée à l'enfant) d'après son contexte ou sa forme.
export function estTechnique(texte, avant = '') {
  return ATTRIBUTS_TECHNIQUES.test(avant) || COMPARAISON.test(avant) || IDENTIFIANT.test(texte.trim());
}

// Chaînes littérales ('…', "…", `…`) et textes JSX (>texte<), commentaires retirés.
// `techniques: false` écarte les chaînes techniques (estTechnique) : sert au vocabulaire fermé ; la recherche de
// mots négatifs, elle, relit toutes les chaînes.
export function textesDuSource(code, { techniques = true } = {}) {
  const sansCommentaires = code.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"`])\/\/.*$/gm, '$1');
  const lignes = sansCommentaires.split('\n').filter((l) => !/^\s*(import|export \* from)\b/.test(l)).join('\n');
  const textes = [];
  for (const m of lignes.matchAll(/'((?:[^'\\\n]|\\.)*)'|"((?:[^"\\\n]|\\.)*)"|`((?:[^`\\]|\\.)*)`/g)) {
    const texte = (m[1] ?? m[2] ?? m[3]).replace(/\$\{[^}]*\}/g, ' ');
    if (techniques || !estTechnique(texte, lignes.slice(Math.max(0, m.index - 80), m.index))) textes.push(texte);
  }
  // Texte JSX (>texte<). Pour le vocabulaire : `>` d'une balise (pas `=>`, `->`, `>=`) suivi d'un `<` ouvrant une
  // balise, code (&&, ===, ;) écarté ; pour les mots négatifs : tout passage entre `>` et `<`.
  const entreChevrons = techniques ? />([^<>{}]*\p{L}[^<>{}]*)</gu : /(?<![=-])>(?!=)([^<>{}]*\p{L}[^<>{}]*)<(?=[/\p{L}])/gu;
  const jsx = [
    ...lignes.matchAll(entreChevrons),
    // Texte JSX seul sur sa ligne (entre une balise ouvrante et une balise fermante).
    ...lignes.matchAll(/>\s*\n\s*([\p{L}][^<>{}=;]*)\n\s*</gu),
  ].map((m) => m[1]);
  textes.push(...(techniques ? jsx : jsx.filter((t) => !/&&|\|\||[=;]/.test(t))));
  return textes.map((t) => t.trim()).filter((t) => /\p{L}/u.test(t));
}

// Mots (minuscules) d'un texte ; couleurs hexadécimales (#ffadad) et variables du thème (var(--couleur-addition),
// story #236) ignorées.
export function motsDuTexte(texte) {
  return [...texte.replace(/#[0-9a-f]{3,8}(?![0-9a-z])/gi, ' ').replace(/var\(--[\w-]+\)/g, ' ').toLowerCase().matchAll(/\p{L}+/gu)].map((m) => m[0]);
}

function vocabulaireEspaceEnfant() {
  const mots = new Map();
  for (const f of fichiersEspaceEnfant()) {
    for (const t of textesDuSource(readFileSync(f, 'utf8'), { techniques: false })) {
      for (const m of motsDuTexte(t)) if (!mots.has(m)) mots.set(m, `${relative(src, f)} : « ${t} »`);
    }
  }
  return mots;
}

describe('Relecture automatique des textes de l’espace enfant', () => {
  it('le détecteur reconnaît chaque famille (pluriel, féminin, majuscules, accents)', () => {
    for (const m of [
      'C’est faux', 'Nul !', 'Raté…', 'raté', 'Mauvaise réponse', 'Erreur', 'Non', 'échec', 'Tu t’es trompé',
      'Perdu !', 'Quelle bêtise', 'Trop lent', 'Plus vite !', 'Tu as triché', 'C’est loupé', 'Zéro', 'Hélas',
      'Tu as échoué', 'Réponse incorrecte', 'Raté encore', 'Tu errais',
    ]) {
      expect(estNegatif(m), m).toBe(true);
    }
    expect(FAMILLES_NEGATIVES.length).toBeGreaterThanOrEqual(30);
  });

  it('les tournures négatives sont détectées même sans mot listé', () => {
    for (const m of ['Ce n’est pas ça', 'Tu ne sais pas', 'Ce n\'est plus possible', 'Pas bon !', 'Pas juste']) {
      expect(m).toMatch(NEGATIONS);
    }
  });

  it('pas de faux positif sur les messages bienveillants', () => {
    for (const m of ['Bravo, c’est juste !', 'Presque ! Regardons ensemble.', 'Tu progresses ! Regarde bien.', 'Malin !', 'Normal', 'Nulle']) {
      expect(estNegatif(m), m).toBe(m === 'Nulle');
    }
  });

  it('l’extraction trouve les chaînes et les textes JSX d’un source', () => {
    const code = `import x from './a.js';\n// C'est faux (commentaire)\nconst m = 'Bravo !';\nconst t = \`Tu as \${n} étoiles\`;\nreturn <p>Super</p>;\n<button>\n  Mes progrès\n</button>`;
    const textes = textesDuSource(code);
    expect(textes).toEqual(expect.arrayContaining(['Bravo !', 'Tu as   étoiles', 'Super', 'Mes progrès']));
    expect(textes.join(' ')).not.toMatch(MOTS_NEGATIFS);
  });

  it('les fichiers de l’espace enfant sont bien parcourus', () => {
    const noms = fichiersEspaceEnfant().map((f) => relative(src, f).replaceAll('\\', '/'));
    expect(noms).toEqual(expect.arrayContaining(['components/Feedback.jsx', 'logique/feedback.js', 'pages/Accueil.jsx', 'components/Exercice.jsx']));
    expect(noms).not.toContain('components/ControleParental.jsx');
  });

  it('classement automatique : espace parent déduit de la route /parent, sans liste tenue à la main', () => {
    const classes = classerFichiers(lireSources());
    expect(pageParent(lireSources())).toBe('pages/ModeParent.jsx');
    for (const f of ['pages/ModeParent.jsx', 'components/ControleParental.jsx', 'components/TableauParent.jsx', 'logique/controleParental.js']) {
      expect(classes.get(f), f).toBe('parent');
    }
    // Partagés avec l'espace enfant : relus.
    for (const f of ['components/IconeOperation.jsx', 'data/operations.js', 'logique/progression.js', 'App.jsx']) {
      expect(classes.get(f), f).toBe('enfant');
    }
    expect(classes.get('services/progression.js')).toBe('sans-texte');
    expect(readFileSync(new URL(import.meta.url), 'utf8')).not.toMatch(/HORS_ESPACE_ENFANT\s*=\s*\[/);
  });

  it('un nouveau fichier parent est exclu d’office ; un nouveau fichier enfant (ou importé nulle part) est relu', () => {
    const sources = new Map([
      ['main.jsx', "import App from './App.jsx';"],
      [
        'App.jsx',
        "import Accueil from './pages/Accueil.jsx';\nimport Reglages from './pages/Reglages.jsx';\n" +
          '<Route path="/" element={<Accueil />} />\n<Route path="/parent" element={<Reglages />} />',
      ],
      ['pages/Accueil.jsx', "import Bouton from '../components/Bouton.jsx';\nimport { lire } from '../services/donnees.js';"],
      ['pages/Reglages.jsx', "import {\n  Statistiques,\n} from '../components/Statistiques.jsx';\nimport Bouton from '../components/Bouton.jsx';"],
      ['components/Statistiques.jsx', "export { calculer } from '../logique/statistiques.js';"],
      ['logique/statistiques.js', ''],
      ['components/Bouton.jsx', ''],
      ['components/Nouveau.jsx', ''],
      ['services/donnees.js', "import { x } from '../logique/statistiques.js';"],
    ]);
    expect(Object.fromEntries(classerFichiers(sources))).toEqual({
      'main.jsx': 'enfant',
      'App.jsx': 'enfant',
      'pages/Accueil.jsx': 'enfant',
      'pages/Reglages.jsx': 'parent',
      'components/Statistiques.jsx': 'parent',
      'logique/statistiques.js': 'parent',
      'components/Bouton.jsx': 'enfant', // partagé : relu
      'components/Nouveau.jsx': 'enfant', // importé nulle part : relu par prudence
      'services/donnees.js': 'sans-texte',
    });
    expect(() => classerFichiers(new Map([['App.jsx', '']]))).toThrow(/parent/);
  });

  it('services/ : aucun texte affiché (ni JSX, ni import d’écran ou de composant)', () => {
    for (const [f, code] of lireSources()) {
      if (!f.startsWith(DOSSIER_SANS_TEXTE)) continue;
      expect(f).toMatch(/\.js$/);
      expect(code, f).not.toMatch(/<[A-Za-z][\w.]*[\s/>]/);
      expect(importsDuSource(f, code, lireSources()).filter((c) => /^(components|pages)\//.test(c)), f).toEqual([]);
    }
  });

  it('aucun texte de l’espace enfant ne contient de mot ou de tournure négative', () => {
    const fautifs = [];
    for (const f of fichiersEspaceEnfant()) {
      for (const t of textesDuSource(readFileSync(f, 'utf8'))) if (estNegatif(t)) fautifs.push(`${relative(src, f)} : « ${t} »`);
    }
    expect(fautifs).toEqual([]);
  });

  it('les nouvelles familles décourageantes sont reconnues (tristesse, reproche, difficulté, temps)', () => {
    for (const m of [
      'Ne pleure pas', 'Tu es triste ?', 'Je suis déçu', 'Une faute', 'Pilou est fâché', 'C’est difficile',
      'Impossible !', 'Trop dur', 'Dépêche-toi !', 'Chrono lancé', 'Temps écoulé', 'Trop tard', 'Tu es en retard',
      'Aïe !', 'Pfff…', 'Bof', 'Paresseux', 'Dernière place', 'Classement', 'Insuffisant', 'C’est ridicule',
    ]) {
      expect(estNegatif(m), m).toBe(true);
    }
    expect(FAMILLES_NEGATIVES.length).toBeGreaterThanOrEqual(60);
  });
});

describe('Vocabulaire relu de l’espace enfant (liste fermée)', () => {
  it('extraction des mots : minuscules, accents gardés, couleurs ignorées', () => {
    expect(motsDuTexte('Bravo, Réessayer ! #ffadad #FFF')).toEqual(['bravo', 'réessayer']);
    expect(motsDuTexte('Bravo var(--couleur-addition)')).toEqual(['bravo']);
  });

  it('chaque mot des textes de l’espace enfant a été relu (un mot inconnu doit être relu avant d’être montré)', () => {
    const relus = new Set(MOTS_RELUS);
    const nouveaux = [...vocabulaireEspaceEnfant()].filter(([mot]) => !relus.has(mot)).map(([mot, ou]) => `${mot} (${ou})`);
    expect(nouveaux, 'Mot nouveau : relire puis l’ajouter à MOTS_RELUS (test/vocabulaireEnfant.js), ou à FAMILLES_NEGATIVES s’il décourage').toEqual([]);
  });

  it('chaque mot relu apparaît encore dans un texte affiché (ni mot périmé, ni identifiant technique)', () => {
    const vus = vocabulaireEspaceEnfant();
    const perimes = MOTS_RELUS.filter((m) => !vus.has(m));
    expect(perimes, 'Mot absent de tout texte de l’espace enfant : le retirer de MOTS_RELUS (test/vocabulaireEnfant.js)').toEqual([]);
  });

  it('chaînes techniques écartées du vocabulaire, textes affichés (même dans une prop de composant) relus', () => {
    for (const [texte, avant] of [
      ['bouton-reponse bouton', '<button className='],
      ['group', '<div role='],
      ['autocollant-gagne', 'data-testid='],
      ['true', 'aria-hidden='],
      ['round', 'strokeLinecap: '],
      ['string', "typeof x === "],
      ['regroupement', 'case '],
      ['root', 'document.getElementById('],
      ['setSolutionVue', ''],
      ['maths-en-jouant.album', ''],
      ['/operation/:id/boutique', ''],
      ['../logique/dizaines.js', ''],
      ['enfant-3', ''],
      ['M12 30 Q14 10 32 10 Z', ''],
      ['rotate(30 16 50)', 'transform={rieur ? '],
    ]) {
      expect(estTechnique(texte, avant), texte).toBe(true);
    }
    for (const [texte, avant] of [
      ['une unité', '<Compteur nom='],
      ['Porte-monnaie', 'aria-label='],
      ['Va', ''],
      ['La', ''],
      ['porte-monnaie', ''],
      ['Mes progrès', '<button>'],
      ['C’est parti !', 'const MESSAGE = '],
      ['Valider', '<button className="bouton-valider">'],
    ]) {
      expect(estTechnique(texte, avant), texte).toBe(false);
    }
    const code = `<p className="titre-app" role="status" aria-label="Porte-monnaie">Bravo</p>;\nif (x === 'string' && n >= 0 && k < 3) f();`;
    expect(textesDuSource(code, { techniques: false })).toEqual(['Porte-monnaie', 'Bravo']);
    // la recherche de mots négatifs relit tout, chaînes techniques comprises
    expect(textesDuSource(code)).toEqual(expect.arrayContaining(['titre-app', 'status', 'string', 'Bravo']));
  });

  it('aucun mot relu n’est décourageant', () => {
    expect(MOTS_RELUS.filter((m) => estNegatif(m))).toEqual([]);
  });

  it('un mot décourageant absent de FAMILLES_NEGATIVES serait quand même arrêté', () => {
    const relus = new Set(MOTS_RELUS);
    const inconnus = motsDuTexte('Tu es lambin, quelle calamité').filter((m) => !relus.has(m));
    expect(inconnus).toEqual(['lambin', 'quelle', 'calamité']);
    expect(estNegatif('lambin calamité')).toBe(false);
  });

  it('liste triée, sans doublon', () => {
    expect(new Set(MOTS_RELUS).size).toBe(MOTS_RELUS.length);
    expect(MOTS_RELUS).toEqual([...MOTS_RELUS].sort((a, b) => a.localeCompare(b, 'fr')));
  });
});
