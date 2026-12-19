#!/usr/bin/env node
// Story #299 : reproduit la cause du test WebKit « série jouée hors ligne… » rouge dans le conteneur des tests (CI de
// main, runs 91, 94 et 102) puis vérifie sa correction, sans Docker :
//   1. compile scripts/webkit-sans-route.c (gcc) : moniteur netlink de GLib « réseau indisponible » (hôte sans
//      route par défaut, comme le réseau Docker interne du conteneur des tests) ;
//   2. sonde : WebKit lancé avec l'environnement courant → navigator.onLine faux (condition reproduite) ; lancé avec
//      optionsLancement() de client/playwright.config.js (moniteur « base ») → vrai (correction) ;
//   3. rejoue le test 'série jouée hors ligne' de client/e2e/horsConnexion.pwa.js sous WebKit dans cette condition
//      (client/dist déjà construit, comme devpilot-verify.sh).
// Codes : 0 cause reproduite et test au vert ; 1 échec ; 3 impossible ici (gcc, WebKit ou moniteur netlink absents).
// Lancé par devpilot-verify.sh quand WebKit est prêt (préparé par scripts/preparer-navigateur.sh webkit).
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const racine = join(dirname(fileURLToPath(import.meta.url)), '..');
const client = join(racine, 'client');
export const TEST_REPRODUIT = 'série jouée hors ligne';

async function principal() {
  const dossier = mkdtempSync(join(tmpdir(), 'webkit-sans-route-'));
  try {
    const bibliotheque = join(dossier, 'webkit-sans-route.so');
    const gcc = spawnSync('gcc', ['-shared', '-fPIC', '-o', bibliotheque, join(racine, 'scripts/webkit-sans-route.c'), '-ldl'], { encoding: 'utf8' });
    if (gcc.error || gcc.status !== 0) {
      console.error(`IMPOSSIBLE : compilation de scripts/webkit-sans-route.c (gcc) : ${gcc.error?.message ?? gcc.stderr}`);
      return 3;
    }
    const requis = createRequire(join(client, 'package.json'));
    const playwright = await import(pathToFileURL(requis.resolve('@playwright/test')).href);
    const webkit = playwright.webkit ?? playwright.default?.webkit;
    const { optionsLancement } = await import(pathToFileURL(join(client, 'playwright.config.js')).href);
    const env = { ...process.env, LD_PRELOAD: bibliotheque };
    const enLigne = async (options) => {
      const navigateur = await webkit.launch(options);
      try {
        const page = await navigateur.newPage();
        return await page.evaluate(() => navigator.onLine);
      } finally {
        await navigateur.close();
      }
    };
    let avant;
    let apres;
    try {
      avant = await enLigne({ env });
      apres = await enLigne(optionsLancement(env));
    } catch (e) {
      console.error(`IMPOSSIBLE : WebKit ne se lance pas ici (${e.message.split('\n')[0]})`);
      return 3;
    }
    console.log(`Hôte sans route par défaut, moniteur réseau par défaut : navigator.onLine = ${avant}`);
    console.log(`Hôte sans route par défaut, optionsLancement() (moniteur « base ») : navigator.onLine = ${apres}`);
    if (avant !== false) {
      console.error('IMPOSSIBLE : condition non reproduite (le moniteur réseau de GLib n’est pas netlink ici)');
      return 3;
    }
    if (apres !== true) {
      console.error('ÉCHEC : avec optionsLancement(), WebKit se croit encore hors ligne');
      return 1;
    }
    const test = spawnSync('npx', ['playwright', 'test', '-c', 'playwright.application.config.js', '-g', TEST_REPRODUIT], {
      cwd: client,
      stdio: 'inherit',
      env: { ...env, E2E_NAVIGATEURS: 'webkit', E2E_BUILD_FAIT: process.env.E2E_BUILD_FAIT ?? '1' },
    });
    if (test.status !== 0) {
      console.error(`ÉCHEC : « ${TEST_REPRODUIT} » sous WebKit, hôte sans route par défaut (code ${test.status})`);
      return 1;
    }
    console.log(`Cause reproduite et corrigée : « ${TEST_REPRODUIT} » passe sous WebKit sans route par défaut.`);
    return 0;
  } finally {
    rmSync(dossier, { recursive: true, force: true });
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) process.exit(await principal());
