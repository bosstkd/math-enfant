// Paquets Debian/Ubuntu à télécharger pour lancer un navigateur Playwright sans droits administrateur.
// Liste de départ : celle de Playwright lui-même (nativeDeps, par navigateur et distribution),
// complétée par les dépendances transitives absentes du système (Depends/Pre-Depends de l'index Packages).
// Usage : node scripts/paquets-navigateur.mjs <chromium|firefox|webkit> <distribution, ex. debian12-x64> <Packages> [status dpkg]
// Affiche un chemin « Filename » de l'index par ligne (paquets à télécharger) ; code 2 si distribution inconnue.
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

/** Index Packages (ou status dpkg) → Map nom → { depends: [[alternatives]], filename, provides, installe }. */
export function lireIndex(texte) {
  const paquets = new Map();
  for (const bloc of texte.split(/\n\s*\n/)) {
    const champs = {};
    let dernier;
    for (const ligne of bloc.split('\n')) {
      if (/^\s/.test(ligne) && dernier) champs[dernier] += ` ${ligne.trim()}`;
      else {
        const m = /^([\w-]+):\s*(.*)$/.exec(ligne);
        if (m) champs[(dernier = m[1])] = m[2];
      }
    }
    if (!champs.Package) continue;
    const liste = (v) => (v ? v.split(',').map((d) => d.split('|').map((a) => a.trim().split(/[\s:(]/)[0]).filter(Boolean)) : []);
    paquets.set(champs.Package, {
      depends: [...liste(champs['Pre-Depends']), ...liste(champs.Depends)],
      filename: champs.Filename,
      provides: liste(champs.Provides).flat(),
      installe: /install ok installed/.test(champs.Status ?? ''),
    });
  }
  return paquets;
}

// Seules les bibliothèques partagées sont utiles pour lancer le navigateur : les dépendances transitives
// sont suivies dans les paquets « lib… » (pas les démons, données, outils : systemd, dbus, icônes…).
export const bibliotheque = (nom) => /^lib/.test(nom) && !/-(common|data|bin|dev|doc)$/.test(nom);

/** Fermeture des dépendances de `racines` absentes du système (`installes` : noms et « Provides » installés). */
export function paquetsManquants(racines, index, installes) {
  const fournisseurs = new Map();
  for (const [nom, p] of index) for (const v of p.provides) if (!fournisseurs.has(v)) fournisseurs.set(v, nom);
  const resoudre = (nom) => (index.has(nom) ? nom : fournisseurs.get(nom));
  const retenus = new Set();
  const aTraiter = racines.map((r) => [r]);
  const estRacine = new Set(racines);
  while (aTraiter.length) {
    const alternatives = aTraiter.shift();
    if (!alternatives.some((a) => estRacine.has(a)) && !alternatives.some(bibliotheque)) continue;
    if (alternatives.some((a) => installes.has(a) || retenus.has(a))) continue;
    const nom = alternatives.map(resoudre).find(Boolean);
    if (!nom || retenus.has(nom) || installes.has(nom)) continue;
    retenus.add(nom);
    aTraiter.push(...index.get(nom).depends);
  }
  return [...retenus].map((n) => index.get(n).filename).filter(Boolean);
}

// Compléments hors liste Playwright : WebKit (WPE, headless) exige un pilote EGL logiciel (Mesa).
export const COMPLEMENTS = { webkit: ['libegl-mesa0', 'libgl1-mesa-dri'] };

/** Paquets requis par Playwright pour ce navigateur et cette distribution (null si inconnue). */
export function paquetsPlaywright(navigateur, distribution, dossierClient) {
  // Fichier interne de playwright-core (non exporté) : chargé par son chemin.
  const require = createRequire(join(dossierClient, 'package.json'));
  const racinePlaywright = dirname(require.resolve('playwright-core/package.json'));
  const { deps } = require(join(racinePlaywright, 'lib', 'server', 'registry', 'nativeDeps.js'));
  const liste = deps[distribution];
  if (!liste) return null;
  // Outils (xvfb, polices) inutiles en mode headless, sauf les deux bibliothèques de polices.
  const outils = (liste.tools ?? []).filter((p) => /^lib/.test(p));
  return [...outils, ...(liste[navigateur] ?? []), ...(COMPLEMENTS[navigateur] ?? [])];
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [navigateur, distribution, fichierIndex, status = '/var/lib/dpkg/status'] = process.argv.slice(2);
  const client = join(dirname(fileURLToPath(import.meta.url)), '..', 'client');
  const racines = paquetsPlaywright(navigateur, distribution, client);
  if (!racines) {
    console.error(`Distribution non prise en charge par Playwright : ${distribution}`);
    process.exit(2);
  }
  const installes = new Set();
  let texteStatus = '';
  try { texteStatus = readFileSync(status, 'utf8'); } catch { /* système sans dpkg : rien d'installé connu */ }
  for (const [nom, p] of lireIndex(texteStatus)) if (p.installe) [nom, ...p.provides].forEach((n) => installes.add(n));
  console.log(paquetsManquants(racines, lireIndex(readFileSync(fichierIndex, 'utf8')), installes).join('\n'));
}
