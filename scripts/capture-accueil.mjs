// Capture de l'accueil de l'application démarrée (story #219, scripts/preuve-demarrage-wsl2.sh) :
//   node ../scripts/capture-accueil.mjs <url> <fichier.png>   (lancé depuis client/, où Playwright est installé)
// Ouvre <url> dans Chromium (viewport téléphone 360 × 640), attend les boutons des quatre opérations, écrit la
// capture et affiche « Opérations affichées : … » ; code 1 si une opération manque.
import { createRequire } from 'node:module';
import { join } from 'node:path';

export const OPERATIONS_ATTENDUES = ['Addition', 'Soustraction', 'Multiplication', 'Division'];

/** Opérations attendues présentes dans les libellés de boutons, dans l'ordre attendu. */
export const operationsAffichees = (libelles) => OPERATIONS_ATTENDUES.filter((op) => libelles.some((l) => l.includes(op)));

async function capturer(url, fichier) {
  const require = createRequire(join(process.cwd(), 'package.json'));
  const { chromium } = require('@playwright/test');
  const navigateur = await chromium.launch();
  try {
    const page = await navigateur.newPage({ viewport: { width: 360, height: 640 } });
    await page.goto(url);
    await page.getByRole('button', { name: /Division/ }).waitFor({ timeout: 30_000 });
    const libelles = await page.getByRole('button').allInnerTexts();
    await page.screenshot({ path: fichier, fullPage: true });
    return operationsAffichees(libelles);
  } finally {
    await navigateur.close();
  }
}

if (process.argv[1]?.endsWith('capture-accueil.mjs') && process.argv.length >= 4) {
  const [url, fichier] = process.argv.slice(2);
  const affichees = await capturer(url, fichier);
  console.log(`Opérations affichées : ${affichees.join(', ')}`);
  console.log(`Capture : ${fichier}`);
  process.exitCode = affichees.length === OPERATIONS_ATTENDUES.length ? 0 : 1;
}
