// @vitest-environment node
// Tests navigateur sur les trois moteurs (Chromium, Firefox, WebKit) et préparation sans droits administrateur.
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import config, {
  DELAI_ATTENTE_MS,
  DELAI_TEST_MS,
  NAVIGATEURS,
  COMMANDE_API,
  PORT_API,
  cibleE2e,
  commandeServeur,
  facteurDelais,
  navigateursChoisis,
  nombreWorkers,
  partieChoisie,
} from '../playwright.config.js';
import { COMPLEMENTS, bibliotheque, lireIndex, paquetsManquants, paquetsPlaywright } from '../../scripts/paquets-navigateur.mjs';

const client = join(dirname(fileURLToPath(import.meta.url)), '..');
const racine = join(client, '..');

describe('playwright.config.js : aucune reprise (WebKit local compris)', () => {
  it('retries 0 partout, test « flaky » en échec, aucun projet ne redéfinit les reprises', () => {
    expect(config.retries).toBe(0);
    expect(config.failOnFlakyTests).toBe(true);
    for (const projet of config.projects) expect(projet.retries, projet.name).toBeUndefined();
  });

  it('ni devpilot-verify.sh, ni la CI, ni la configuration ne relancent un test (plus de E2E_REPRISES_WEBKIT)', () => {
    for (const f of ['devpilot-verify.sh', '.github/workflows/ci.yml', '.env.example', 'client/playwright.config.js', 'client/package.json']) {
      const texte = readFileSync(join(racine, f), 'utf8');
      expect(texte, f).not.toMatch(/E2E_REPRISES_WEBKIT|--retries/);
    }
  });
});

describe('application installable : suite séparée (story #244) ; hors connexion dans les trois moteurs (story #253)', () => {
  it('suite e2e : service workers bloqués (API simulée par page.route) ; suite application : service workers autorisés', async () => {
    expect(config.use.serviceWorkers).toBe('block');
    const { default: application } = await import('../playwright.application.config.js');
    expect(application.use.serviceWorkers).toBe('allow');
    expect(application.testMatch).toBe('**/*.pwa.js');
    expect(config.testMatch).toBe('**/*.e2e.js');
    expect(application.retries).toBe(0);
    expect(application.failOnFlakyTests).toBe(true);
  });

  it('suite application : délai par test doublé (navigateur + précache du service worker comptés), attentes inchangées', async () => {
    const { MULTIPLE_DELAI_APPLICATION, default: application } = await import('../playwright.application.config.js');
    expect(MULTIPLE_DELAI_APPLICATION).toBe(2);
    expect(application.timeout).toBe(DELAI_TEST_MS * 2 * facteurDelais());
    expect(application.expect.timeout).toBe(DELAI_ATTENTE_MS * facteurDelais());
  });

  it('Chromium complet joue tous les *.pwa.js ; Firefox et WebKit le hors connexion ; E2E_NAVIGATEURS restreint', async () => {
    const { FICHIERS_TOUS_MOTEURS, projetsApplication, default: application } = await import('../playwright.application.config.js');
    expect(FICHIERS_TOUS_MOTEURS).toEqual(['horsConnexion.pwa.js']);
    expect(application.projects.map((p) => p.name)).toEqual(navigateursChoisis(process.env.E2E_NAVIGATEURS));
    const projets = projetsApplication(['chromium', 'firefox', 'webkit']);
    expect(projets.map((p) => [p.name, p.use.channel, p.use.defaultBrowserType, p.testMatch])).toEqual([
      ['chromium', 'chromium', 'chromium', undefined],
      ['firefox', undefined, 'firefox', ['**/horsConnexion.pwa.js']],
      ['webkit', undefined, 'webkit', ['**/horsConnexion.pwa.js']],
    ]);
    expect(projetsApplication(['webkit']).map((p) => p.name)).toEqual(['webkit']);
    for (const p of projets) expect(p.retries, p.name).toBeUndefined();
  });

  it('hors connexion : aucune branche ni API propre à un moteur (relais coupé au lieu du réseau émulé)', () => {
    for (const f of ['e2e/horsConnexion.pwa.js', 'e2e/serviceWorker.js']) {
      const source = readFileSync(join(client, f), 'utf8').replace(/^\s*(\/\/|\*).*$/gm, '');
      expect(source, f).not.toMatch(/browserName|test\.(skip|fixme|only)\(|describe\.(skip|only)\(/);
      // Playwright ne voit les requêtes du service worker (route, fromServiceWorker) que dans Chromium.
      expect(source, f).not.toMatch(/\.route\(|fromServiceWorker|setTimeout/);
    }
    const source = readFileSync(join(client, 'e2e/horsConnexion.pwa.js'), 'utf8');
    expect(source).toContain('relaisApplication(');
    expect(source).toMatch(/relais\.couper\(\)/);
    // le réseau émulé ne sert qu'à émettre l'événement « online » au retour du réseau, jamais à couper la navigation
    expect(source.match(/setOffline\(true\)/g)).toHaveLength(1);
    expect(source).toMatch(/setOffline\(true\);\s*await contexte\.setOffline\(false\)/);
  });

  it('branchée dans le script de test unique (tests/lancer-tests.sh) et dans devpilot-verify.sh', () => {
    expect(JSON.parse(readFileSync(join(client, 'package.json'), 'utf8')).scripts['test:application'])
      .toBe('playwright test --config playwright.application.config.js');
    expect(readFileSync(join(racine, 'tests/lancer-tests.sh'), 'utf8')).toContain('application() { (cd client && npm run test:application); }');
    const verif = readFileSync(join(racine, 'devpilot-verify.sh'), 'utf8');
    expect(verif).toContain('(cd client && E2E_BUILD_FAIT=1 npm run test:application)');
    // chaque moteur préparé avant la suite application ; les moteurs retenus lui sont transmis
    const bloc = verif.slice(verif.indexOf('moteurs_application=()'), verif.indexOf('npm run test:application'));
    expect(bloc).toContain('./scripts/preparer-navigateur.sh "$navigateur"');
    expect(bloc).toContain('${E2E_NAVIGATEURS:-chromium,firefox,webkit}');
    expect(bloc).toContain('export E2E_NAVIGATEURS');
    const dockerfile = readFileSync(join(racine, 'tests/Dockerfile'), 'utf8');
    expect(dockerfile).toContain('RUN cd client && npm exec -- playwright install-deps chromium firefox webkit');
    expect(dockerfile).toContain('RUN cd client && npm exec -- playwright install chromium firefox webkit');
  });
});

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

  it('durée : un worker par cœur par défaut, E2E_WORKERS pour imposer un nombre, jamais plus d’un par cœur', () => {
    expect(nombreWorkers(undefined, 4)).toBe(4);
    expect(nombreWorkers('', 1)).toBe(1);
    expect(nombreWorkers('3', 8)).toBe(3);
    expect(nombreWorkers('8', 4)).toBe(4); // plafonné : au-delà, dépassements de délai
    expect(nombreWorkers('2', 0)).toBe(1);
    expect(() => nombreWorkers('0', 4)).toThrow(/E2E_WORKERS/);
    expect(() => nombreWorkers('deux', 4)).toThrow(/E2E_WORKERS/);
    expect(config.workers).toBeGreaterThanOrEqual(1);
  });

  it('délais : calibrés sur 4 cœurs, allongés sur une machine plus petite, jamais réduits', () => {
    expect([8, 4, 3, 2, 1, 0].map((c) => facteurDelais(c))).toEqual([1, 1, 2, 2, 4, 4]);
    expect(config.timeout).toBe(DELAI_TEST_MS * facteurDelais());
    expect(config.expect.timeout).toBe(DELAI_ATTENTE_MS * facteurDelais());
  });

  it('E2E_PARTIE « i/n » : suite répartie sur plusieurs machines ; vide = toute la suite', () => {
    expect(partieChoisie(undefined)).toBeNull();
    expect(partieChoisie('')).toBeNull();
    expect(partieChoisie('2/3')).toEqual({ current: 2, total: 3 });
    for (const v of ['0/3', '4/3', '1', 'a/b', '1/0']) expect(() => partieChoisie(v), v).toThrow(/E2E_PARTIE/);
  });

  it('durée : build déjà fait (E2E_BUILD_FAIT=1) → simple « vite preview », sinon build puis preview', () => {
    expect(commandeServeur('1')).toMatch(/^npx vite preview /);
    expect(commandeServeur(undefined)).toMatch(/^npm run build && npx vite preview /);
    // build de production même avec NODE_ENV=development dans l'environnement (service worker, story #244)
    expect(JSON.parse(readFileSync(join(client, 'package.json'), 'utf8')).scripts.build).toBe('NODE_ENV=production vite build');
    const verif = readFileSync(join(racine, 'devpilot-verify.sh'), 'utf8');
    // devpilot-verify.sh vient de construire client/dist avec le préfixe de test : il le réutilise.
    expect(verif).toMatch(/BASE_HREF=\/test\/les-maths-en-jouant\/ npm run build/);
    expect(verif).toContain('E2E_BUILD_FAIT=1');
  });

  it('E2E_URL : interface déjà démarrée (services Docker relayés) → aucun serveur lancé, adresse validée', () => {
    expect(cibleE2e('http://127.0.0.1:8090/test/les-maths-en-jouant/', undefined)).toEqual({
      baseURL: 'http://127.0.0.1:8090/test/les-maths-en-jouant/',
      webServer: undefined,
    });
    const locale = cibleE2e(undefined, '1');
    expect(locale.baseURL).toBe('http://127.0.0.1:4173/test/les-maths-en-jouant/');
    const [api, interfaceServie] = locale.webServer;
    expect(interfaceServie).toMatchObject({ command: commandeServeur('1'), url: locale.baseURL, reuseExistingServer: false });
    // « vite preview » relaie <préfixe>api vers l'API réelle (PORT), lancée avant lui et attendue sur /api/sante
    expect(interfaceServie.env).toEqual({ BASE_HREF: '/test/les-maths-en-jouant/', PORT: String(PORT_API) });
    expect(api).toMatchObject({ command: COMMANDE_API, url: `http://127.0.0.1:${PORT_API}/api/sante`, reuseExistingServer: false });
    expect(api.env).toEqual({ E2E_PORT_API: String(PORT_API) });
    expect(cibleE2e('', undefined).webServer[1].command).toBe(commandeServeur(undefined));
    for (const v of ['127.0.0.1:8090/', 'http://hote/sans-barre', 'ftp://hote/']) expect(() => cibleE2e(v), v).toThrow(/E2E_URL/);
    expect(config.webServer).toBeDefined(); // E2E_URL vide pendant les tests unitaires
  });

  it('la CI teste les trois moteurs en parallèle : un job par navigateur (durée ≈ celle du plus lent)', () => {
    const ci = readFileSync(join(racine, '.github/workflows/ci.yml'), 'utf8');
    const job = ci.split(/^  (?=[\w-]+:$)/m).find((b) => b.startsWith('e2e:'));
    expect(job).toMatch(/^ {6}fail-fast: false$/m);
    expect(job).toMatch(/^ {8}navigateur: \[chromium, firefox, webkit\]$/m);
    expect(Number(/timeout-minutes: (\d+)/.exec(job)[1])).toBeLessThanOrEqual(30);
    expect(job).toContain('npx playwright install --with-deps ${{ matrix.navigateur }}');
    expect(job).toMatch(/E2E_NAVIGATEURS: \$\{\{ matrix\.navigateur \}\}/);
    // build fait une fois avec le préfixe de test, puis servi tel quel
    expect(job).toMatch(/BASE_HREF: \/test\/les-maths-en-jouant\//);
    expect(job).toMatch(/E2E_BUILD_FAIT: "1"/);
  });

  it('chaque test e2e (marché, rendre la monnaie, panier compris) tourne sur les trois moteurs : aucun filtre par navigateur', () => {
    const fichiers = ['miseEnPage', 'parcours', 'sons', 'apiReelle', 'installation'].map((n) => readFileSync(join(client, `e2e/${n}.e2e.js`), 'utf8'));
    for (const source of fichiers) {
      expect(source).not.toMatch(/browserName|test\.(skip|fixme|only)\(|describe\.(skip|only)\(/);
    }
    const miseEnPage = fichiers[0];
    for (const titre of ['le marché', 'rendre la monnaie', 'le panier']) expect(miseEnPage).toContain(titre);
    expect(config.projects.every((p) => p.testMatch === undefined && p.testIgnore === undefined && p.grep === undefined)).toBe(true);
    // ni la CI ni devpilot-verify.sh ne restreignent la suite (--grep, fichier choisi)
    const ci = readFileSync(join(racine, '.github/workflows/ci.yml'), 'utf8');
    const verif = readFileSync(join(racine, 'devpilot-verify.sh'), 'utf8');
    for (const texte of [ci, verif]) expect(texte).not.toMatch(/playwright test[^\n]*(--grep|-g |\.e2e\.js)/);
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

describe('CI : job e2e sur une image de runner connue de Playwright', () => {
  const ci = readFileSync(join(racine, '.github/workflows/ci.yml'), 'utf8');
  const job = ci.split(/^  (?=[\w-]+:$)/m).find((b) => b.startsWith('e2e:'));

  it('runs-on figé (jamais ubuntu-latest) sur une distribution de la liste nativeDeps de playwright-core', () => {
    const image = /^    runs-on: (\S+)$/m.exec(job)?.[1];
    expect(image).toMatch(/^ubuntu-\d+\.\d+$/);
    const require = createRequire(join(client, 'package.json'));
    const racinePlaywright = dirname(require.resolve('playwright-core/package.json'));
    const { deps } = require(join(racinePlaywright, 'lib', 'server', 'registry', 'nativeDeps.js'));
    expect(Object.keys(deps)).toContain(`${image.replace('-', '')}-x64`);
    expect(paquetsPlaywright('chromium', `${image.replace('-', '')}-x64`, client)?.length).toBeGreaterThan(0);
  });

  it('installation des navigateurs avec leurs dépendances système, puis la suite', () => {
    expect(job).toContain('run: npx playwright install --with-deps ${{ matrix.navigateur }}');
    expect(job).toContain('run: npm run test:e2e');
  });
});
