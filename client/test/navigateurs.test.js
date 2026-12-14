// @vitest-environment node
// Tests navigateur sur les trois moteurs (Chromium, Firefox, WebKit) et préparation sans droits administrateur.
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import config, { NAVIGATEURS, commandeServeur, navigateursChoisis, nombreWorkers } from '../playwright.config.js';
import { COMPLEMENTS, bibliotheque, lireIndex, paquetsManquants, paquetsPlaywright } from '../../scripts/paquets-navigateur.mjs';

const client = join(dirname(fileURLToPath(import.meta.url)), '..');
const racine = join(client, '..');

describe('playwright.config.js : trois moteurs', () => {
  it('Chromium, Firefox et WebKit (Safari iOS/iPadOS) par défaut', () => {
    expect(navigateursChoisis(undefined)).toEqual(['chromium', 'firefox', 'webkit']);
    expect(NAVIGATEURS.webkit.defaultBrowserType).toBe('webkit');
    expect(NAVIGATEURS.firefox.defaultBrowserType).toBe('firefox');
  });

  it('E2E_NAVIGATEURS restreint la liste ; un nom inconnu est refusé', () => {
    expect(navigateursChoisis('webkit, chromium')).toEqual(['webkit', 'chromium']);
    expect(() => navigateursChoisis('safari')).toThrow(/inconnu/);
  });

  it('un projet Playwright par navigateur retenu', () => {
    expect(config.projects.map((p) => p.use.defaultBrowserType)).toEqual(config.projects.map((p) => p.name));
  });

  it('durée : un worker par cœur par défaut, E2E_WORKERS pour imposer un nombre', () => {
    expect(nombreWorkers(undefined, 4)).toBe(4);
    expect(nombreWorkers('', 1)).toBe(1);
    expect(nombreWorkers('3', 8)).toBe(3);
    expect(() => nombreWorkers('0', 4)).toThrow(/E2E_WORKERS/);
    expect(() => nombreWorkers('deux', 4)).toThrow(/E2E_WORKERS/);
    expect(config.workers).toBeGreaterThanOrEqual(1);
  });

  it('durée : build déjà fait (E2E_BUILD_FAIT=1) → simple « vite preview », sinon build puis preview', () => {
    expect(commandeServeur('1')).toMatch(/^npx vite preview /);
    expect(commandeServeur(undefined)).toMatch(/^npx vite build && npx vite preview /);
    const verif = readFileSync(join(racine, 'devpilot-verify.sh'), 'utf8');
    // devpilot-verify.sh vient de construire client/dist avec le préfixe de test : il le réutilise.
    expect(verif).toMatch(/BASE_HREF=\/test\/les-maths-en-jouant\/ npm run build/);
    expect(verif).toContain('E2E_BUILD_FAIT=1');
  });

  it('la CI installe et teste les trois moteurs', () => {
    const ci = readFileSync(join(racine, '.github/workflows/ci.yml'), 'utf8');
    expect(ci).toContain('npx playwright install --with-deps chromium firefox webkit');
    expect(ci).toMatch(/E2E_NAVIGATEURS: chromium,firefox,webkit/);
  });

  it('devpilot-verify.sh prépare chaque navigateur et n’exécute que ceux qui se lancent', () => {
    const verif = readFileSync(join(racine, 'devpilot-verify.sh'), 'utf8');
    expect(verif).toContain('${E2E_NAVIGATEURS:-chromium,firefox,webkit}');
    expect(verif).toContain('./scripts/preparer-navigateur.sh "$navigateur"');
    expect(verif).toMatch(/E2E_OBLIGATOIRE/);
  });
});

const INDEX = `Package: libgtk-3-0
Depends: libatk1.0-0 (>= 2.0), libc6, adwaita-icon-theme | hicolor-icon-theme, libx11-6:any
Filename: pool/main/g/gtk/libgtk-3-0.deb

Package: libatk1.0-0
Pre-Depends: libglib2.0-0
Filename: pool/main/a/atk/libatk1.0-0.deb

Package: libglib2.0-0
Depends: libc6
Filename: pool/main/g/glib/libglib2.0-0.deb

Package: adwaita-icon-theme
Depends: libgtk-3-common
Filename: pool/main/a/adwaita/adwaita-icon-theme.deb

Package: libx11-6
Depends: libxcb1
Filename: pool/main/x/x11/libx11-6.deb

Package: libxcb1
Filename: pool/main/x/xcb/libxcb1.deb

Package: libgles2
Depends: libglvnd0
Filename: pool/main/g/gl/libgles2.deb

Package: libglvnd0-nouveau
Provides: libglvnd0
Filename: pool/main/g/gl/libglvnd0-nouveau.deb

Package: libc6
Filename: pool/main/c/c6/libc6.deb
`;

describe('scripts/paquets-navigateur.mjs (bibliothèques à extraire sans sudo)', () => {
  const index = lireIndex(INDEX);

  it('lit l’index Packages : dépendances (Pre-Depends compris), alternatives, Provides, fichier', () => {
    expect(index.get('libgtk-3-0').depends).toEqual([['libatk1.0-0'], ['libc6'], ['adwaita-icon-theme', 'hicolor-icon-theme'], ['libx11-6']]);
    expect(index.get('libatk1.0-0').depends).toEqual([['libglib2.0-0']]);
    expect(index.get('libglvnd0-nouveau').provides).toEqual(['libglvnd0']);
    expect(lireIndex('Package: a\nStatus: install ok installed\n').get('a').installe).toBe(true);
  });

  it('dépendances transitives absentes du système, bibliothèques seulement (pas d’icônes, démons…)', () => {
    const fichiers = paquetsManquants(['libgtk-3-0'], index, new Set(['libc6', 'libx11-6']));
    expect(fichiers.sort()).toEqual(['pool/main/a/atk/libatk1.0-0.deb', 'pool/main/g/glib/libglib2.0-0.deb', 'pool/main/g/gtk/libgtk-3-0.deb']);
    expect(bibliotheque('libgtk-3-common')).toBe(false);
    expect(bibliotheque('libgtk-3-0')).toBe(true);
  });

  it('paquet virtuel (Provides) résolu ; paquet demandé déjà installé ignoré', () => {
    expect(paquetsManquants(['libgles2'], index, new Set())).toEqual(['pool/main/g/gl/libgles2.deb', 'pool/main/g/gl/libglvnd0-nouveau.deb']);
    expect(paquetsManquants(['libxcb1', 'inconnu'], index, new Set(['libxcb1']))).toEqual([]);
  });

  it('liste de départ = celle de Playwright pour le navigateur et la distribution (+ pilote EGL pour WebKit)', () => {
    const webkit = paquetsPlaywright('webkit', 'debian12-x64', client);
    expect(webkit).toEqual(expect.arrayContaining(['libgles2', 'libgtk-4-1', ...COMPLEMENTS.webkit]));
    expect(paquetsPlaywright('firefox', 'ubuntu24.04-x64', client)).toEqual(expect.arrayContaining(['libgtk-3-0t64']));
    expect(paquetsPlaywright('chromium', 'ubuntu22.04-arm64', client)).toEqual(expect.arrayContaining(['libnss3']));
    expect(webkit.some((p) => /^(xvfb|fonts-)/.test(p))).toBe(false);
    expect(paquetsPlaywright('chromium', 'fedora40-x64', client)).toBeNull();
  });
});
