// Sort avec 0 si le navigateur Playwright demandé (chromium par défaut, firefox, webkit) peut être lancé ici,
// 1 sinon (navigateur ou bibliothèques absents). Usage : node e2e/navigateurDisponible.js [navigateur]
import * as playwright from '@playwright/test';

const nom = process.argv[2] ?? 'chromium';
if (!['chromium', 'firefox', 'webkit'].includes(nom)) {
  console.error(`Navigateur inconnu : ${nom}`);
  process.exit(2);
}
try {
  const navigateur = await playwright[nom].launch();
  await navigateur.close();
  process.exit(0);
} catch (err) {
  console.error(String(err.message).split('\n').find((l) => /error|Executable|missing/i.test(l)) ?? err.message);
  process.exit(1);
}
