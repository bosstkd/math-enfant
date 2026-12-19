// @vitest-environment node
// Story #299 : test « mode standalone » indépendant du port 3000 ; réseau vu présent par les navigateurs des tests
// même sur un hôte sans route par défaut (conteneur des tests, réseau Docker interne) — cause du WebKit rouge en CI.
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import config, { RESEAU_NAVIGATEURS, optionsLancement } from '../playwright.config.js';
import configApplication from '../playwright.application.config.js';
import { GLOBS_PRECACHE, ICONES, adresseFenetreApplication } from '../pwa.js';

const client = join(dirname(fileURLToPath(import.meta.url)), '..');
const racine = join(client, '..');
const lire = (f) => readFileSync(join(racine, f), 'utf8');

describe('fenêtre --app du test « mode standalone » : jamais une page de l’application au premier chargement', () => {
  const base = 'http://127.0.0.1:4173/test/les-maths-en-jouant/';

  it('adresseFenetreApplication : fichier statique versionné (icône 192), dans la portée, hors repli de navigation', () => {
    const adresse = adresseFenetreApplication(base);
    expect(adresse).toBe(`${base}${ICONES[0].src}`);
    expect(adresse.startsWith(base)).toBe(true); // dans la portée du manifeste (fenêtre d'application gardée)
    expect(existsSync(join(client, 'public', ICONES[0].src))).toBe(true); // servi tel quel, sans index.html
    expect(adresse).toMatch(/\.png$/);
    expect(GLOBS_PRECACHE.join(' ')).toMatch(/png/);
  });

  it('application.pwa.js lance --app sur cette adresse, vérifie le stockage vide puis ouvre l’accueil API simulée', () => {
    const source = lire('client/e2e/application.pwa.js');
    expect(source).toContain('const premiere = adresseFenetreApplication(baseURL);');
    expect(source).toContain('`--app=${premiere}`');
    expect(source).not.toMatch(/--app=\$\{baseURL\}/);
    expect(source).toContain('localStorage.length + sessionStorage.length');
    // avecProfil pose sansApi avant l'action du test : l'accueil n'est ouvert qu'ensuite
    expect(source.indexOf('await sansApi(contexte);')).toBeLessThan(source.indexOf('await page.goto(baseURL);'));
  });
});

describe('réseau vu présent par les navigateurs des tests (WebKit : moniteur réseau de GLib)', () => {
  it('RESEAU_NAVIGATEURS impose le moniteur « base » ; optionsLancement garde l’environnement courant', () => {
    expect(RESEAU_NAVIGATEURS).toEqual({ GIO_USE_NETWORK_MONITOR: 'base' });
    const options = optionsLancement({ PATH: '/bin', LD_LIBRARY_PATH: '/x', GIO_USE_NETWORK_MONITOR: 'netlink' });
    expect(options.env).toEqual({ PATH: '/bin', LD_LIBRARY_PATH: '/x', GIO_USE_NETWORK_MONITOR: 'base' });
  });

  it('les deux suites (e2e et application) lancent chaque moteur avec ces options, sans projet qui les retire', () => {
    for (const c of [config, configApplication]) {
      expect(c.use.launchOptions.env.GIO_USE_NETWORK_MONITOR).toBe('base');
      for (const projet of c.projects) expect(projet.use.launchOptions, projet.name).toBeUndefined();
    }
  });

  it('hors connexion : le retour du réseau exige navigator.onLine vrai, avec la cause nommée en cas d’échec', () => {
    const source = lire('client/e2e/horsConnexion.pwa.js');
    expect(source).toMatch(/async function retablirReseau\(page, contexte, relais\)/);
    expect(source).toContain('navigator.onLine), { message: NAVIGATEUR_HORS_LIGNE }).toBe(true)');
    expect(source).toContain('RESEAU_NAVIGATEURS');
    expect(source).not.toMatch(/retablirReseau\(context, relais\)/);
  });

  it('reproduction de la cause rejouable : scripts/reproduire-webkit-sans-route.mjs + bibliothèque d’interception', () => {
    const script = lire('scripts/reproduire-webkit-sans-route.mjs');
    const c = lire('scripts/webkit-sans-route.c');
    expect(c).toContain('g_network_monitor_get_network_available');
    expect(c).toContain('Netlink');
    expect(script).toContain('LD_PRELOAD');
    expect(script).toContain("'série jouée hors ligne'");
    expect(lire('devpilot-verify.sh')).toContain('node scripts/reproduire-webkit-sans-route.mjs');
  });
});
