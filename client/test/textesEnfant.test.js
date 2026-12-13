// @vitest-environment node
// Relecture automatique de tous les textes de l'espace enfant : chaque chaîne et chaque texte JSX
// des fichiers de l'espace enfant est contrôlé, y compris les textes ajoutés plus tard
// (inutile de penser à écrire un test pour chaque nouveau message).
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { FAMILLES_NEGATIVES, MOTS_NEGATIFS, NEGATIONS, estNegatif } from './motsNegatifs.js';
import { MOTS_RELUS } from './vocabulaireEnfant.js';

const src = join(dirname(fileURLToPath(import.meta.url)), '..', 'src');

// Espace parent (derrière la question de contrôle) et code sans texte affiché : exclus.
const HORS_ESPACE_ENFANT = [
  'components/ControleParental.jsx',
  'components/TableauParent.jsx',
  'pages/ModeParent.jsx',
  'logique/controleParental.js',
  'logique/reglages.js',
  'services/progression.js',
  'services/reglages.js',
];

function fichiers(dossier) {
  return readdirSync(dossier, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? fichiers(join(dossier, e.name)) : /\.(js|jsx)$/.test(e.name) ? [join(dossier, e.name)] : [],
  );
}

export function fichiersEspaceEnfant() {
  return fichiers(src).filter((f) => !HORS_ESPACE_ENFANT.includes(relative(src, f).replaceAll('\\', '/')));
}

// Chaînes littérales ('…', "…", `…`) et textes JSX (>texte<), commentaires retirés.
export function textesDuSource(code) {
  const sansCommentaires = code.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"`])\/\/.*$/gm, '$1');
  const lignes = sansCommentaires.split('\n').filter((l) => !/^\s*(import|export \* from)\b/.test(l)).join('\n');
  const textes = [];
  for (const m of lignes.matchAll(/'((?:[^'\\\n]|\\.)*)'|"((?:[^"\\\n]|\\.)*)"|`((?:[^`\\]|\\.)*)`/g)) {
    textes.push((m[1] ?? m[2] ?? m[3]).replace(/\$\{[^}]*\}/g, ' '));
  }
  for (const m of lignes.matchAll(/>([^<>{}]*\p{L}[^<>{}]*)</gu)) textes.push(m[1]);
  // Texte JSX seul sur sa ligne (entre une balise ouvrante et une balise fermante).
  for (const m of lignes.matchAll(/>\s*\n\s*([\p{L}][^<>{}=;]*)\n\s*</gu)) textes.push(m[1]);
  return textes.map((t) => t.trim()).filter((t) => /\p{L}/u.test(t));
}

// Mots (minuscules) d'un texte ; couleurs hexadécimales (#ffadad) ignorées.
export function motsDuTexte(texte) {
  return [...texte.replace(/#[0-9a-f]{3,8}(?![0-9a-z])/gi, ' ').toLowerCase().matchAll(/\p{L}+/gu)].map((m) => m[0]);
}

function vocabulaireEspaceEnfant() {
  const mots = new Map();
  for (const f of fichiersEspaceEnfant()) {
    for (const t of textesDuSource(readFileSync(f, 'utf8'))) {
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
  });

  it('chaque mot des textes de l’espace enfant a été relu (un mot inconnu doit être relu avant d’être montré)', () => {
    const relus = new Set(MOTS_RELUS);
    const nouveaux = [...vocabulaireEspaceEnfant()].filter(([mot]) => !relus.has(mot)).map(([mot, ou]) => `${mot} (${ou})`);
    expect(nouveaux, 'Mot nouveau : relire puis l’ajouter à MOTS_RELUS (test/vocabulaireEnfant.js), ou à FAMILLES_NEGATIVES s’il décourage').toEqual([]);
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
