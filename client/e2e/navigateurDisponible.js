// Sort avec 0 si Chromium (Playwright) peut être lancé ici, 1 sinon (navigateur ou bibliothèques absents).
import { chromium } from '@playwright/test';

try {
  const navigateur = await chromium.launch();
  await navigateur.close();
  process.exit(0);
} catch (err) {
  console.error(String(err.message).split('\n').find((l) => /error|Executable/i.test(l)) ?? err.message);
  process.exit(1);
}
