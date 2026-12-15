#!/usr/bin/env node
// Règles par défaut de gitleaks rejouées en JavaScript (story #220).
// Le binaire gitleaks embarque sa configuration par défaut (TOML, ~220 règles). Ce module :
//  - l'extrait du binaire (extraireConfigDefaut) → server/test/defaut.gitleaks.toml (versionné, recopie exacte
//    précédée d'un en-tête de version ; son nom finit par « gitleaks.toml » : gitleaks lui-même l'ignore) ;
//  - la lit (lireToml, sous-ensemble TOML de ce fichier) et la réduit aux champs de détection (reglesDepuisConfig) ;
//  - traduit chaque expression Go (RE2) en RegExp JavaScript à drapeau u (traduireRegex : options i, s, m, U globales
//    ou par groupe, \z, \A, [[:alnum:]], (?P<nom>…), \Q…\E, \p{…}/\P{…}, \x{…}) ; seule une construction sans
//    équivalent (\C, octal…) échoue, avec un message explicite (la régénération s'arrête alors) ;
//  - détecte comme gitleaks 8.30.1 (creerDetecteur) : mots-clés, chemin, groupe du secret, entropie, listes
//    d'exceptions, décodage récursif percent/hex/base64 (profondeur 5), commentaires gitleaks:allow ;
//  - fusionne la configuration du projet (.gitleaks.toml, [extend] useDefault) : generic-api-key et l'exception du
//    marqueur des tests rejouées (chargerReglesProjet) ;
//  - construit un exemple reconnu par chaque règle (exempleRegle), assemblé à l'exécution.
// Ainsi Vitest (server/test/secrets.test.js) cherche TOUS les formats de jetons connus de gitleaks, même sans le binaire.
// Mise à jour (nouvelle VERSION_GITLEAKS de scripts/gitleaks.sh) :
//   node scripts/regles-gitleaks.mjs <binaire gitleaks> <version> [sortie]
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const FICHIER_REGLES = fileURLToPath(new URL('../server/test/defaut.gitleaks.toml', import.meta.url));
const DEBUT_CONFIG = '# This file has been auto-generated';
const REPERE_CONFIG = 'title = "gitleaks config"';
const EN_TETE = /^# gitleaks (\S+) : configuration par défaut extraite du binaire[^\n]*\n/;

/** En-tête du fichier versionné : version de gitleaks dont la configuration est extraite. */
export const enTete = (version) =>
  `# gitleaks ${version} : configuration par défaut extraite du binaire par scripts/regles-gitleaks.mjs (ne pas modifier).\n`;

/** Texte TOML de la configuration par défaut embarquée dans le binaire gitleaks (Buffer). */
export function extraireConfigDefaut(binaire) {
  const repere = binaire.indexOf(REPERE_CONFIG);
  if (repere < 0) throw new Error('Configuration par défaut introuvable dans le binaire gitleaks');
  const debut = binaire.lastIndexOf(DEBUT_CONFIG, repere);
  if (debut < 0) throw new Error('Début de la configuration par défaut introuvable');
  const nul = binaire.indexOf(0, repere);
  const texte = binaire.subarray(debut, nul < 0 ? binaire.length : nul).toString('utf8');
  // La configuration se termine sur une ligne complète (« keywords = [...] ») : on coupe ce qui suit.
  const fin = texte.lastIndexOf(']\n');
  return texte.slice(0, fin + 2);
}

/** { version, config (texte TOML d'origine) } lus depuis le fichier versionné. */
export function lireFichierRegles(texte) {
  const m = EN_TETE.exec(texte);
  if (!m) throw new Error('En-tête de version absent du fichier des règles gitleaks');
  return { version: m[1], config: texte.slice(m[0].length) };
}

/** Données de détection { version, exception, regles } du fichier versionné (FICHIER_REGLES par défaut). */
export function chargerRegles(fichier = FICHIER_REGLES) {
  const { version, config } = lireFichierRegles(readFileSync(fichier, 'utf8'));
  return reglesDepuisConfig(lireToml(config), version);
}

/** Configuration du projet (.gitleaks.toml, passée à gitleaks par scripts/gitleaks.sh et le job CI « secrets »). */
export const FICHIER_PROJET = fileURLToPath(new URL('../.gitleaks.toml', import.meta.url));

/**
 * Configuration TOML du projet fusionnée avec la configuration par défaut, comme gitleaks ([extend] useDefault) :
 * une règle de même id complète la règle par défaut (champs fournis remplacés, mots-clés et exceptions ajoutés),
 * une règle nouvelle s'ajoute. Toute autre forme d'extension → erreur explicite.
 */
export function fusionnerConfig(defaut, projet) {
  const extension = projet.extend ?? {};
  const autres = Object.keys(extension).filter((c) => c !== 'useDefault');
  if (autres.length || extension.useDefault !== true) {
    throw new Error(`Extension gitleaks non prise en charge : ${autres.join(', ') || 'useDefault absent'}`);
  }
  const globales = ['allowlist', 'allowlists'].filter((c) => projet[c] !== undefined);
  if (globales.length) throw new Error(`Exception globale du projet non prise en charge : ${globales.join(', ')}`);
  const regles = defaut.rules.map((r) => ({ ...r }));
  for (const r of projet.rules ?? []) {
    const existante = regles.find((x) => x.id === r.id);
    if (!existante) { regles.push({ ...r }); continue; }
    for (const [champ, valeur] of Object.entries(r)) {
      if (champ === 'allowlists') existante.allowlists = [...(existante.allowlists ?? []), ...valeur];
      else if (champ === 'keywords') existante.keywords = [...new Set([...(existante.keywords ?? []), ...valeur])];
      else existante[champ] = valeur;
    }
  }
  return { ...defaut, rules: regles };
}

/** Données de détection du projet : règles par défaut + .gitleaks.toml (exception du marqueur de generic-api-key). */
export function chargerReglesProjet(fichierProjet = FICHIER_PROJET, fichierDefaut = FICHIER_REGLES) {
  const { version, config } = lireFichierRegles(readFileSync(fichierDefaut, 'utf8'));
  return reglesDepuisConfig(fusionnerConfig(lireToml(config), lireToml(readFileSync(fichierProjet, 'utf8'))), version);
}

// ---------------------------------------------------------------------------------------------------------------
// TOML : sous-ensemble employé par la configuration de gitleaks (tables, tableaux de tables, chaînes "…", '…',
// '''…''', nombres, booléens, tableaux éventuellement sur plusieurs lignes). Toute autre forme → erreur.

function valeurToml(texte, i) {
  const reste = texte.slice(i);
  let m;
  if (reste.startsWith("'''")) {
    const fin = texte.indexOf("'''", i + 3);
    if (fin < 0) throw new Error('Chaîne TOML littérale non fermée');
    let debut = i + 3;
    if (texte[debut] === '\n') debut += 1;
    return [texte.slice(debut, fin), fin + 3];
  }
  if (reste.startsWith('"""')) throw new Error('Chaîne TOML multiligne non prise en charge');
  if (reste[0] === "'") {
    const fin = texte.indexOf("'", i + 1);
    return [texte.slice(i + 1, fin), fin + 1];
  }
  if (reste[0] === '"') {
    let j = i + 1;
    let s = '';
    while (texte[j] !== '"') {
      if (j >= texte.length || texte[j] === '\n') throw new Error('Chaîne TOML non fermée');
      if (texte[j] === '\\') {
        const c = texte[j + 1];
        const simples = { n: '\n', t: '\t', r: '\r', '"': '"', '\\': '\\', b: '\b', f: '\f' };
        if (c in simples) { s += simples[c]; j += 2; continue; }
        if (c === 'u' || c === 'U') {
          const n = c === 'u' ? 4 : 8;
          s += String.fromCodePoint(parseInt(texte.slice(j + 2, j + 2 + n), 16));
          j += 2 + n;
          continue;
        }
        throw new Error(`Échappement TOML inconnu : \\${c}`);
      }
      s += texte[j];
      j += 1;
    }
    return [s, j + 1];
  }
  if (reste[0] === '[') {
    const liste = [];
    let j = i + 1;
    for (;;) {
      j = sauterBlancs(texte, j);
      if (texte[j] === ']') return [liste, j + 1];
      const [v, k] = valeurToml(texte, j);
      liste.push(v);
      j = sauterBlancs(texte, k);
      if (texte[j] === ',') j += 1;
      else if (texte[j] !== ']') throw new Error('Tableau TOML mal formé');
    }
  }
  if ((m = /^(true|false)\b/.exec(reste))) return [m[1] === 'true', i + m[1].length];
  if ((m = /^[+-]?\d+(\.\d+)?/.exec(reste))) return [Number(m[0]), i + m[0].length];
  throw new Error(`Valeur TOML non prise en charge : ${reste.slice(0, 20)}`);
}

/** Saute espaces, fins de ligne et commentaires (dans un tableau). */
function sauterBlancs(texte, i) {
  for (;;) {
    while (/\s/.test(texte[i] ?? '')) i += 1;
    if (texte[i] !== '#') return i;
    while (i < texte.length && texte[i] !== '\n') i += 1;
  }
}

/** Objet JavaScript lu depuis le texte TOML. */
export function lireToml(texte) {
  const racine = {};
  let courant = racine;
  let i = 0;
  const chemin = (nom) => nom.split('.').map((s) => s.trim());
  while ((i = sauterBlancs(texte, i)) < texte.length) {
    const ligne = texte.slice(i, texte.indexOf('\n', i) < 0 ? texte.length : texte.indexOf('\n', i));
    let m;
    if ((m = /^\[\[([\w.-]+)\]\]/.exec(ligne))) {
      const parties = chemin(m[1]);
      let o = racine;
      for (const p of parties.slice(0, -1)) o = Array.isArray(o[p]) ? o[p].at(-1) : (o[p] ??= {});
      const nom = parties.at(-1);
      (o[nom] ??= []).push((courant = {}));
      i += m[0].length;
    } else if ((m = /^\[([\w.-]+)\]/.exec(ligne))) {
      let o = racine;
      for (const p of chemin(m[1])) o = Array.isArray(o[p]) ? o[p].at(-1) : (o[p] ??= {});
      courant = o;
      i += m[0].length;
    } else if ((m = /^([\w-]+)\s*=\s*/.exec(ligne))) {
      const [valeur, fin] = valeurToml(texte, i + m[0].length);
      courant[m[1]] = valeur;
      i = fin;
    } else {
      throw new Error(`Ligne TOML non prise en charge : ${ligne}`);
    }
  }
  return racine;
}

// ---------------------------------------------------------------------------------------------------------------
// Données versionnées : seulement ce qui sert à la détection (aucune description).

const CHAMPS_REGLE = ['id', 'regex', 'path', 'keywords', 'entropy', 'secretGroup'];
const CHAMPS_EXCEPTION = ['condition', 'regexTarget', 'regexes', 'stopwords', 'paths'];
const garder = (objet, champs) => Object.fromEntries(champs.filter((c) => objet[c] !== undefined).map((c) => [c, objet[c]]));

/** { version, exception, regles } réduits depuis la configuration TOML lue. */
export function reglesDepuisConfig(config, version) {
  const inconnus = config.rules.flatMap((r) => Object.keys(r)
    .filter((c) => ![...CHAMPS_REGLE, 'description', 'allowlists'].includes(c)).map((c) => `${r.id}.${c}`));
  if (inconnus.length) throw new Error(`Champs de règle gitleaks non pris en charge : ${inconnus.join(', ')}`);
  const exception = (a) => {
    const autres = Object.keys(a).filter((c) => ![...CHAMPS_EXCEPTION, 'description'].includes(c));
    if (autres.length) throw new Error(`Champs d'exception gitleaks non pris en charge : ${autres.join(', ')}`);
    return garder(a, CHAMPS_EXCEPTION);
  };
  return {
    version,
    exception: exception(config.allowlist ?? {}),
    regles: config.rules.map((r) => ({
      ...garder(r, CHAMPS_REGLE),
      ...(r.allowlists ? { exceptions: r.allowlists.map(exception) } : {}),
    })),
  };
}

// ---------------------------------------------------------------------------------------------------------------
// Traduction Go (RE2) → JavaScript (drapeau u). Les options i, s, m et U se suivent par groupe : les lettres
// sous i deviennent [aA], les classes reçoivent l'autre casse ; « . » devient [^\n] ([\s\S] sous s) ; ^ et $ sous m
// visent aussi les fins de ligne ; sous U les répétitions sont paresseuses (et « ? » les rend gourmandes).
// \Q…\E (texte littéral), \pL, \p{Greek}, \p{^L}, \PL (propriétés Unicode), \x{…} sont traduits. Seules les
// constructions sans équivalent (\C, octal, options inconnues…) échouent, avec un message explicite.

const POSIX = {
  alnum: 'A-Za-z0-9', alpha: 'A-Za-z', digit: '0-9', lower: 'a-z', upper: 'A-Z', space: '\\t\\n\\v\\f\\r ',
  xdigit: '0-9A-Fa-f', word: '\\w', punct: '!-\\/:-@\\[-`{-~', blank: '\\t ', cntrl: '\\x00-\\x1f\\x7f',
  print: ' -~', graph: '!-~', ascii: '\\x00-\\x7f',
};
/** Caractères à échapper en JavaScript (drapeau u) hors classe et dans une classe. */
const SYNTAXE = '^$\\.*+?()[]{}|/';
const SYNTAXE_CLASSE = `${SYNTAXE}-`;
const estLettre = (c) => /^[A-Za-z]$/.test(c);
const autreCasse = (c) => (c === c.toLowerCase() ? c.toUpperCase() : c.toLowerCase());
/** Catégories générales Unicode (\p{L}, \p{Lu}…) ; tout autre nom de Go est un script (\p{Greek}). */
const CATEGORIES = /^(?:[CLMNPSZ]|C[cfos]|L[lmotu]|M[cen]|N[dlo]|P[cdefios]|S[ckmo]|Z[lps])$/;

/** Caractère littéral en JavaScript (drapeau u), hors classe ; lettre doublée de son autre casse sous i. */
function litteral(c, insensible) {
  if (insensible && estLettre(c)) return `[${c.toLowerCase()}${c.toUpperCase()}]`;
  return SYNTAXE.includes(c) ? `\\${c}` : c;
}

/** Propriété Unicode Go à la position i (sur « \p » ou « \P ») → [source JS, fin]. */
function proprieteUnicode(go, i, insensible) {
  let nie = go[i + 1] === 'P';
  let nom;
  let fin;
  if (go[i + 2] === '{') {
    fin = go.indexOf('}', i);
    if (fin < 0) throw new Error('Propriété Unicode Go non fermée');
    nom = go.slice(i + 3, fin);
    fin += 1;
  } else {
    nom = go[i + 2] ?? '';
    fin = i + 3;
  }
  if (nom.startsWith('^')) { nie = !nie; nom = nom.slice(1); }
  if (!/^[A-Za-z_]+$/.test(nom)) throw new Error(`Propriété Unicode Go non prise en charge : ${go.slice(i, fin)}`);
  // Sous i, Go replie la casse : majuscules, minuscules et titres se confondent (lettres ayant une casse).
  if (insensible && ['Lu', 'Ll', 'Lt'].includes(nom)) nom = 'LC';
  const propriete = nom === 'Any' || nom === 'LC' || CATEGORIES.test(nom) ? nom : `Script=${nom}`;
  const source = `\\${nie ? 'P' : 'p'}{${propriete}}`;
  try { new RegExp(source, 'u'); } catch { throw new Error(`Propriété Unicode Go non prise en charge : ${go.slice(i, fin)}`); }
  return [source, fin];
}

/** Lit un élément de classe à la position i (échappement ou caractère) → [source JS, caractère littéral|null, fin]. */
function elementClasse(go, i, insensible = false) {
  if (go[i] !== '\\') return [SYNTAXE_CLASSE.includes(go[i]) ? `\\${go[i]}` : go[i], go[i], i + 1];
  const c = go[i + 1];
  if (c === 'x') {
    if (go[i + 2] === '{') {
      const fin = go.indexOf('}', i);
      const code = parseInt(go.slice(i + 3, fin), 16);
      return [`\\u{${code.toString(16)}}`, String.fromCodePoint(code), fin + 1];
    }
    const code = parseInt(go.slice(i + 2, i + 4), 16);
    return [`\\x${go.slice(i + 2, i + 4)}`, String.fromCharCode(code), i + 4];
  }
  if ('dDsSwW'.includes(c)) return [`\\${c}`, null, i + 2];
  if (c === 'p' || c === 'P') {
    const [js, fin] = proprieteUnicode(go, i, insensible);
    return [js, null, fin];
  }
  const controles = { n: '\n', r: '\r', t: '\t', f: '\f', v: '\v', a: '\x07' };
  if (c in controles) return [`\\${c === 'a' ? 'x07' : c}`, controles[c], i + 2];
  if (c === undefined) throw new Error('Échappement Go incomplet');
  if (/[A-Za-z0-9]/.test(c)) throw new Error(`Échappement Go non pris en charge dans une classe : \\${c}`);
  return [SYNTAXE_CLASSE.includes(c) ? `\\${c}` : c, c, i + 2];
}

/** Classe Go à la position i (après « [ ») → [source JS, fin]. */
function traduireClasse(go, i, insensible) {
  let source = '[';
  if (go[i] === '^') { source += '^'; i += 1; }
  const ajouts = new Set();
  let premier = true;
  while (go[i] !== ']' || premier) {
    if (i >= go.length) throw new Error('Classe Go non fermée');
    premier = false;
    const posix = /^\[:(\^?)([a-z]+):\]/.exec(go.slice(i));
    if (posix) {
      if (posix[1] || !(posix[2] in POSIX)) throw new Error(`Classe POSIX non prise en charge : ${posix[0]}`);
      source += POSIX[posix[2]];
      i += posix[0].length;
      continue;
    }
    const [js, car, fin] = elementClasse(go, i, insensible);
    if (go[fin] === '-' && go[fin + 1] !== ']' && car === null) {
      throw new Error(`Intervalle Go non pris en charge : ${go.slice(i, fin + 2)}`);
    }
    if (go[fin] === '-' && go[fin + 1] !== ']') {
      const [js2, car2, fin2] = elementClasse(go, fin + 1, insensible);
      if (car2 === null) throw new Error(`Intervalle Go non pris en charge : ${go.slice(i, fin2)}`);
      source += `${js}-${js2}`;
      if (insensible) {
        for (let k = car.codePointAt(0); k <= car2.codePointAt(0); k += 1) {
          const c = String.fromCodePoint(k);
          if (estLettre(c)) ajouts.add(autreCasse(c));
        }
      }
      i = fin2;
    } else {
      source += js;
      if (insensible && car && estLettre(car)) ajouts.add(autreCasse(car));
      i = fin;
    }
  }
  source += [...ajouts].sort().join('');
  return [`${source}]`, i + 1];
}

/** { source, flags } JavaScript équivalents à l'expression Go. */
export function traduireRegex(go) {
  let options = { i: false, s: false, m: false, U: false };
  const pile = [];
  let source = '';
  let i = 0;
  const appliquer = (drapeaux, base) => {
    const o = { ...base };
    const [oui, non = ''] = drapeaux.split('-');
    for (const c of oui) { if (!(c in o)) throw new Error(`Option Go non prise en charge : ${c}`); o[c] = true; }
    for (const c of non) { if (!(c in o)) throw new Error(`Option Go non prise en charge : ${c}`); o[c] = false; }
    return o;
  };
  while (i < go.length) {
    const c = go[i];
    const reste = go.slice(i);
    let m;
    if ((m = /^\(\?([a-zA-Z-]+)\)/.exec(reste))) {
      options = appliquer(m[1], options); // jusqu'à la fin du groupe courant
      i += m[0].length;
    } else if ((m = /^\(\?([a-zA-Z-]*):/.exec(reste))) {
      pile.push(options);
      options = appliquer(m[1], options);
      source += '(?:';
      i += m[0].length;
    } else if ((m = /^\(\?P?<([A-Za-z_]\w*)>/.exec(reste))) {
      pile.push(options);
      source += `(?<${m[1]}>`;
      i += m[0].length;
    } else if (c === '(') {
      if (go[i + 1] === '?') throw new Error(`Groupe Go non pris en charge : ${reste.slice(0, 6)}`);
      pile.push(options);
      source += '(';
      i += 1;
    } else if (c === ')') {
      if (!pile.length) throw new Error('Parenthèse fermante sans ouvrante');
      options = pile.pop();
      source += ')';
      i += 1;
    } else if ((m = /^(?:[*+?]|\{\d+(?:,\d*)?\})/.exec(reste))) {
      // Répétition ; « ? » qui suit = paresseuse (gourmande sous U, où l'option inverse le sens).
      i += m[0].length;
      const paresseuse = go[i] === '?';
      if (paresseuse) i += 1;
      source += m[0] + (paresseuse !== options.U ? '?' : '');
    } else if (c === '[') {
      const [js, fin] = traduireClasse(go, i + 1, options.i);
      source += js;
      i = fin;
    } else if (c === '\\') {
      const e = go[i + 1];
      if (e === 'Q') {
        // Texte littéral jusqu'à \E (ou la fin de l'expression).
        const fin = go.indexOf('\\E', i + 2);
        const texte = go.slice(i + 2, fin < 0 ? go.length : fin);
        source += [...texte].map((x) => litteral(x, options.i)).join('');
        i = fin < 0 ? go.length : fin + 2;
        continue;
      }
      if (e === 'E') { i += 2; continue; } // \E sans \Q : ignoré, comme Go
      if (e === 'p' || e === 'P') {
        const [js, fin] = proprieteUnicode(go, i, options.i);
        source += js;
        i = fin;
        continue;
      }
      if (e === 'x' || 'nrtfva'.includes(e)) {
        const [js, , fin] = elementClasse(go, i);
        source += js;
        i = fin;
        continue;
      }
      if (e === undefined) throw new Error('Échappement Go incomplet');
      if (e === 'z') source += '$';
      else if (e === 'A') source += '^';
      else if ('dDsSwWbB'.includes(e)) source += `\\${e}`;
      else if (/[A-Za-z0-9]/.test(e)) throw new Error(`Échappement Go non pris en charge : \\${e}`);
      else source += litteral(e, false);
      i += 2;
    } else if (c === '^') {
      source += options.m ? '(?:^|(?<=\\n))' : '^';
      i += 1;
    } else if (c === '$') {
      source += options.m ? '(?:$|(?=\\n))' : '$';
      i += 1;
    } else if (c === '.') {
      source += options.s ? '[\\s\\S]' : '[^\\n]'; // Go : « . » accepte \r (JavaScript non)
      i += 1;
    } else if (c === '|') {
      source += '|';
      i += 1;
    } else {
      // Tout autre caractère est littéral (« { » hors répétition, « } », « ] », « / »…).
      source += litteral(c, options.i);
      i += c.length;
    }
  }
  if (pile.length) throw new Error('Groupe Go non fermé');
  return { source, flags: 'u' };
}

/** RegExp JavaScript équivalente à l'expression Go (g : toutes les occurrences). */
export function regexGo(go, flags = '') {
  const t = traduireRegex(go);
  return new RegExp(t.source, t.flags + flags);
}

// ---------------------------------------------------------------------------------------------------------------
// Détection, comme detect/detect.go de gitleaks 8.30.1 : règles, décodage récursif (percent, hex, base64 ; profondeur 5
// = --max-decode-depth par défaut) et commentaires gitleaks:allow. Comportement relevé sur le vrai binaire et comparé
// à lui par server/test/secrets.test.js quand il est présent.

/** Profondeur de décodage par défaut de gitleaks (--max-decode-depth). */
export const PROFONDEUR_DECODAGE = 5;
/** Commentaire qui fait ignorer une ligne par gitleaks (sauf --ignore-gitleaks-allow). */
export const COMMENTAIRE_AUTORISATION = ['gitleaks', 'allow'].join(':');

/** Texte si tous les octets sont de l'ASCII imprimable (tabulation et fins de ligne comprises), sinon null. */
function texteImprimable(octets) {
  return octets.length && octets.every((b) => b === 9 || b === 10 || b === 13 || (b >= 32 && b <= 126))
    ? octets.toString('latin1') : null;
}

/** Encodages reconnus par gitleaks, par ordre de priorité quand deux segments se chevauchent. */
export const ENCODAGES = [
  {
    nom: 'percent',
    motif: /%[0-9A-Fa-f]{2}(?:[^\n]*%[0-9A-Fa-f]{2})?/g,
    decoder: (s) => texteImprimable(Buffer.from(s.replace(/%([0-9A-Fa-f]{2})/g, (_, h) => String.fromCharCode(parseInt(h, 16))), 'latin1')),
  },
  {
    nom: 'hex',
    motif: /[0-9A-Fa-f]{32,}/g,
    decoder: (s) => (s.length % 2 ? null : texteImprimable(Buffer.from(s, 'hex'))),
  },
  {
    nom: 'base64',
    motif: /[\w/+-]{16,}={0,2}/g,
    // Base64 standard complet (longueur multiple de 4), sinon base64url sans remplissage ; rien d'autre. Comme
    // gitleaks, un segment sans aucun chiffre n'est pas décodé (constaté sur le binaire 8.30.1).
    decoder: (s) => {
      if (!/\d/.test(s)) return null;
      if (/^[A-Za-z0-9+/]+={0,2}$/.test(s) && s.length % 4 === 0) return texteImprimable(Buffer.from(s, 'base64'));
      if (/^[A-Za-z0-9_-]+$/.test(s) && s.length % 4 !== 1) return texteImprimable(Buffer.from(s, 'base64url'));
      return null;
    },
  },
];

const chevauche = (a, b) => a.debut < b.fin && b.debut < a.fin;

/**
 * Un passage de décodage : segments encodés (non chevauchants ; au-delà du premier passage, seulement ceux qui
 * touchent un segment décodé au passage précédent) remplacés par leur valeur décodée.
 * → { texte, plages: [{ debut, fin, encodage }] } (plages dans le nouveau texte) ; plages vide si rien à décoder.
 */
export function decoderUnPassage(texte, precedentes = null) {
  const candidats = [];
  ENCODAGES.forEach((e, priorite) => {
    for (const m of texte.matchAll(e.motif)) {
      const segment = { debut: m.index, fin: m.index + m[0].length, encodage: e.nom, priorite };
      if (precedentes && !precedentes.some((p) => chevauche(p, segment))) continue;
      const decode = e.decoder(m[0]);
      if (decode !== null) candidats.push({ ...segment, decode });
    }
  });
  candidats.sort((a, b) => a.priorite - b.priorite || a.debut - b.debut);
  const retenus = [];
  for (const c of candidats) if (!retenus.some((r) => chevauche(r, c))) retenus.push(c);
  retenus.sort((a, b) => a.debut - b.debut);
  let nouveau = '';
  let position = 0;
  const plages = [];
  for (const r of retenus) {
    nouveau += texte.slice(position, r.debut);
    plages.push({ debut: nouveau.length, fin: nouveau.length + r.decode.length, encodage: r.encodage });
    nouveau += r.decode;
    position = r.fin;
  }
  return { texte: nouveau + texte.slice(position), plages };
}

/** Entropie de Shannon (bits par caractère), comme gitleaks. */
export function entropie(texte) {
  if (!texte) return 0;
  const n = new Map();
  for (const c of texte) n.set(c, (n.get(c) ?? 0) + 1);
  let e = 0;
  for (const k of n.values()) { const p = k / texte.length; e -= p * Math.log2(p); }
  return e;
}

function compilerException(a) {
  return {
    et: a.condition === 'AND',
    cible: a.regexTarget ?? 'secret',
    regexes: (a.regexes ?? []).map((r) => regexGo(r)),
    stopwords: (a.stopwords ?? []).map((s) => s.toLowerCase()),
    paths: (a.paths ?? []).map((r) => regexGo(r)),
  };
}

/** Vrai si l'exception couvre ce résultat. */
function exceptionCouvre(a, { secret, correspondance, ligne, chemin }) {
  const cible = a.cible === 'match' ? correspondance : a.cible === 'line' ? ligne : secret;
  const criteres = [];
  if (a.paths.length) criteres.push(chemin !== undefined && a.paths.some((r) => r.test(chemin)));
  if (a.regexes.length) criteres.push(a.regexes.some((r) => r.test(cible)));
  if (a.stopwords.length) criteres.push(a.stopwords.some((s) => secret.toLowerCase().includes(s)));
  if (!criteres.length) return false;
  return a.et ? criteres.every(Boolean) : criteres.some(Boolean);
}

/**
 * Règles compilées ; `exclues` = identifiants écartés (ex. generic-api-key, couverte par le marqueur du projet) ;
 * `profondeur` = passages de décodage (0 : aucun) ; `commentaires` = false pour ne pas honorer gitleaks:allow
 * (comme --ignore-gitleaks-allow).
 */
export function creerDetecteur(donnees, { exclues = [], profondeur = PROFONDEUR_DECODAGE, commentaires = true } = {}) {
  const globale = compilerException(donnees.exception ?? {});
  const regles = donnees.regles.filter((r) => !exclues.includes(r.id)).map((r) => ({
    id: r.id,
    regex: r.regex === undefined ? null : regexGo(r.regex, 'g'),
    chemin: r.path === undefined ? null : regexGo(r.path),
    motsCles: (r.keywords ?? []).map((k) => k.toLowerCase()),
    entropie: r.entropy ?? 0,
    groupe: r.secretGroup ?? 0,
    exceptions: (r.exceptions ?? []).map(compilerException),
  }));

  /** Résultats d'un passage ; `plages` (passages décodés) : seules les correspondances qui en touchent une. */
  function passage(texte, chemin, plages) {
    const minuscules = texte.toLowerCase();
    const trouves = [];
    for (const r of regles) {
      if (!r.regex) continue;
      if (r.chemin && (chemin === undefined || !r.chemin.test(chemin))) continue;
      if (r.motsCles.length && !r.motsCles.some((k) => minuscules.includes(k))) continue;
      r.regex.lastIndex = 0;
      for (const m of texte.matchAll(r.regex)) {
        const correspondance = m[0];
        const zone = { debut: m.index, fin: m.index + correspondance.length };
        // Contiguë compte (gitleaks : bornes incluses), ex. jeton collé après « %20 » décodé.
        const plage = plages && plages.find((p) => p.debut <= zone.fin && zone.debut <= p.fin);
        if (plages && !plage) continue;
        let secret = correspondance;
        if (r.groupe > 0) secret = m[r.groupe] ?? '';
        else secret = m.slice(1).find((g) => g) ?? correspondance;
        if (r.entropie && entropie(secret) <= r.entropie) continue;
        const debutLigne = texte.lastIndexOf('\n', m.index) + 1;
        const finLigne = texte.indexOf('\n', m.index + correspondance.length);
        const ligne = texte.slice(debutLigne, finLigne < 0 ? texte.length : finLigne);
        if (commentaires && ligne.includes(COMMENTAIRE_AUTORISATION)) continue;
        const resultat = { secret, correspondance, ligne, chemin };
        if (exceptionCouvre(globale, resultat) || r.exceptions.some((a) => exceptionCouvre(a, resultat))) continue;
        trouves.push(plage ? { regle: r.id, secret, decodage: plage.encodage } : { regle: r.id, secret });
      }
    }
    return trouves;
  }

  /**
   * Résultats [{ regle, secret, decodage? }] pour ce texte (chemin relatif facultatif, pour les règles/exceptions
   * de chemin). `decodage` = encodage du segment décodé où le secret a été trouvé.
   */
  function detecter(texte, chemin) {
    if (chemin !== undefined && globale.paths.some((r) => r.test(chemin))) return [];
    const trouves = [];
    for (const r of regles) if (!r.regex && r.chemin && chemin !== undefined && r.chemin.test(chemin)) trouves.push({ regle: r.id, secret: chemin });
    trouves.push(...passage(texte, chemin, null));
    let courant = { texte, plages: null };
    for (let n = 1; n <= profondeur; n += 1) {
      courant = decoderUnPassage(courant.texte, courant.plages);
      if (!courant.plages.length) break;
      trouves.push(...passage(courant.texte, chemin, courant.plages));
    }
    return trouves;
  }
  return { regles: regles.map((r) => r.id), detecter };
}

// ---------------------------------------------------------------------------------------------------------------
// Exemples : une chaîne reconnue par l'expression, construite à l'exécution (jamais écrite dans un fichier).
// Analyse de la source JavaScript traduite (groupes, alternatives, classes, échappements, répétitions).

const CANDIDATS = [...'aB3dE5fG7hJ9kL1mN2pQ4rS6tU8vW0xYzcCiIoOuVwXyZbDeFgHjKlMnPqRsT', ...'_-./+=~@:!#$%&*,;?^|"\'`<>()[]{}\\', ' ', '\t'];
/** Classe qui accepte presque tout (« . », [\s\S], \S…) : un « . » y garde mots-clés et limites de mots. */
const estJoker = (test) => ['a', '.', '"', '='].every((c) => test.test(c));

function analyser(source) {
  let i = 0;
  function alternatives() {
    const branches = [sequence()];
    while (source[i] === '|') { i += 1; branches.push(sequence()); }
    return { type: 'alt', branches };
  }
  function sequence() {
    const elements = [];
    while (i < source.length && source[i] !== '|' && source[i] !== ')') {
      let atome = element();
      const m = /^(?:([*+?])|\{(\d+)(?:(,)(\d*))?\})(\??)/.exec(source.slice(i));
      if (m && atome) {
        const min = m[1] ? (m[1] === '+' ? 1 : 0) : Number(m[2]);
        const max = m[1] ? (m[1] === '?' ? 1 : Infinity) : m[3] ? (m[4] ? Number(m[4]) : Infinity) : min;
        atome = { type: 'rep', atome, min, max };
        i += m[0].length;
      }
      if (atome) elements.push(atome);
    }
    return { type: 'seq', elements };
  }
  function element() {
    const c = source[i];
    if (c === '(') {
      const m = /^\((\?:|\?<\w+>|\?<?[=!])?/.exec(source.slice(i));
      i += m[0].length;
      const contenu = alternatives();
      i += 1; // « ) »
      return /[=!]$/.test(m[0]) ? null : contenu; // assertion (^ et $ sous m) : rien à produire
    }
    if (c === '[') {
      let j = i + 1;
      if (source[j] === '^') j += 1;
      if (source[j] === ']') j += 1;
      while (source[j] !== ']') j += source[j] === '\\' ? (source[j + 1] === 'u' && source[j + 2] === '{' ? source.indexOf('}', j) - j + 1 : 2) : 1;
      const classe = source.slice(i, j + 1);
      i = j + 1;
      return { type: 'classe', test: new RegExp(`^${classe}$`, 'u') };
    }
    if (c === '^' || c === '$') { i += 1; return null; }
    if (c === '\\') {
      const e = source[i + 1];
      if (e === 'b' || e === 'B') { i += 2; return null; }
      if (e === 'x') { i += 4; return { type: 'texte', texte: String.fromCharCode(parseInt(source.slice(i - 2, i), 16)) }; }
      if (e === 'u') {
        const fin = source.indexOf('}', i);
        const texte = String.fromCodePoint(parseInt(source.slice(i + 3, fin), 16));
        i = fin + 1;
        return { type: 'texte', texte };
      }
      if (e === 'p' || e === 'P') {
        const fin = source.indexOf('}', i);
        const propriete = source.slice(i, fin + 1);
        i = fin + 1;
        return { type: 'classe', test: new RegExp(`^${propriete}$`, 'u') };
      }
      i += 2;
      const classes = { d: /^\d$/, w: /^\w$/, s: /^\s$/, S: /^\S$/, D: /^\D$/, W: /^\W$/ };
      if (classes[e]) return { type: 'classe', test: classes[e] };
      const controles = { n: '\n', r: '\r', t: '\t', f: '\f', v: '\v' };
      return { type: 'texte', texte: controles[e] ?? e };
    }
    i += 1;
    if (c === '.') return { type: 'classe', test: /^.$/u };
    return { type: 'texte', texte: c };
  }
  return alternatives();
}

/**
 * Exemple reconnu par l'expression Go (première alternative de chaque choix). `variante` décale les caractères
 * choisis ; `longueur` ajoute des répétitions au minimum (borné par le maximum) pour atteindre l'entropie demandée ;
 * `facultatifs` = nombre de répétitions des éléments facultatifs (min 0 : 0 ou 1).
 */
export function exempleRegex(go, { variante = 0, longueur = 0, facultatifs = 0 } = {}) {
  const arbre = analyser(traduireRegex(go).source);
  let rang = variante;
  // repete : élément répété au moins une fois (un joker y varie ses caractères, pour l'entropie).
  function produire(n, repete = false) {
    switch (n.type) {
      case 'alt': return produire(n.branches[0]);
      case 'seq': return n.elements.map(produire).join('');
      case 'texte': return n.texte;
      case 'classe': {
        if (!repete && estJoker(n.test)) return '.';
        const membres = CANDIDATS.filter((c) => n.test.test(c));
        if (!membres.length) throw new Error('Classe sans caractère imprimable');
        return membres[rang++ % membres.length];
      }
      case 'rep': {
        const fois = n.min === 0 ? Math.min(n.max, facultatifs)
          : Math.min(n.max, n.min + (n.atome.type === 'classe' ? longueur : 0));
        return Array.from({ length: fois }, () => produire(n.atome, n.min > 0)).join('');
      }
      default: throw new Error(`Nœud inconnu : ${n.type}`);
    }
  }
  return produire(arbre);
}

/** Nom de fichier accepté par la règle (règles limitées à un type de fichier) ; « exemple.txt » sinon. */
export function cheminExemple(regle) {
  if (regle.path === undefined) return 'exemple.txt';
  const candidats = ['exemple.php', 'exemple.tf', 'exemple.yaml', 'nuget.config', 'exemple.p12'];
  const chemin = candidats.find((c) => regexGo(regle.path).test(c));
  if (!chemin) throw new Error(`Aucun nom de fichier d'exemple pour la règle ${regle.id}`);
  return chemin;
}

/**
 * Texte d'exemple (un mot-clé de la règle sur la 1re ligne, puis le jeton) que le détecteur attribue à cette règle,
 * cherché parmi quelques variantes de construction ; null si aucune ne convient.
 */
export function exempleRegle(regle, detecteur) {
  if (regle.regex === undefined) return null;
  const chemin = cheminExemple(regle);
  for (const facultatifs of [0, 1]) {
    for (const longueur of [0, 4, 16, 40]) {
      for (const variante of [0, 7, 13]) {
        const jeton = exempleRegex(regle.regex, { variante, longueur, facultatifs });
        const texte = `${regle.keywords?.[0] ?? ''}\nvaleur = ${jeton}\n`;
        if (detecteur.detecter(texte, chemin).some((t) => t.regle === regle.id)) return { texte, chemin, jeton };
      }
    }
  }
  return null;
}

// ---------------------------------------------------------------------------------------------------------------
// Ligne de commande : node scripts/regles-gitleaks.mjs <binaire gitleaks> <version> [sortie]

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [binaire, version, sortie = FICHIER_REGLES] = process.argv.slice(2);
  if (!binaire || !version) {
    process.stderr.write('Usage : node scripts/regles-gitleaks.mjs <binaire gitleaks> <version> [sortie]\n');
    process.exit(2);
  }
  const config = extraireConfigDefaut(readFileSync(binaire));
  const donnees = reglesDepuisConfig(lireToml(config), version);
  creerDetecteur(donnees); // toute expression non traduisible échoue ici
  writeFileSync(sortie, enTete(version) + config);
  process.stdout.write(`${donnees.regles.length} règles gitleaks ${version} écrites dans ${sortie}\n`);
}
