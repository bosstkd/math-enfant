// Gabarits d'appareils des tests navigateur (story #242) : un téléphone et une tablette de chaque système visé,
// repris des descripteurs de Playwright (taille d'écran CSS, densité de pixels, écran tactile).
// Seules ces trois options sont reprises : elles valent dans les trois moteurs (Firefox refuse `isMobile`), et le
// moteur reste celui du projet Playwright (aucun filtre par navigateur) — WebKit ≈ Safari iOS/iPadOS,
// Chromium ≈ Chrome Android. Ce n'est PAS un vrai appareil : la recette sur appareils reste à faire
// (docs/preuves/sons-recette.md, docs/preuves/illustrations-recette.md).
import { devices } from '@playwright/test';

export const DESCRIPTEURS = {
  iPhone: 'iPhone 13',
  iPad: 'iPad (gen 7)',
  'téléphone Android': 'Pixel 7',
  'tablette Android': 'Galaxy Tab S4',
};

export const GABARITS = Object.entries(DESCRIPTEURS).map(([nom, descripteur]) => {
  const d = devices[descripteur];
  if (!d) throw new Error(`Descripteur Playwright inconnu : ${descripteur}`);
  return { nom, descripteur, options: { viewport: { ...d.viewport }, deviceScaleFactor: d.deviceScaleFactor, hasTouch: d.hasTouch } };
});
