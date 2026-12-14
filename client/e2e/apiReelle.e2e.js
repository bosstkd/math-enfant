// Parcours contre l'API RÉELLE : aucune interception de /api/** (pas de page.route). En local, Playwright lance
// server/e2e/apiE2e.js (Express + MongoDB) relayé par « vite preview » ; avec E2E_URL, ce sont les services
// démarrés (nginx → api → mongo). Chaque test a son propre profil (clé neuve dans un contexte de navigateur neuf).
import { expect, test } from '@playwright/test';
import { deverrouillerParent, resultatAffiche } from './outils.js';

test.use({ viewport: { width: 360, height: 640 } });

const stockage = (page, cle) => page.evaluate((c) => localStorage.getItem(c), cle);
const enAttente = (page, cle) => page.evaluate((c) => JSON.parse(localStorage.getItem(c) ?? '[]').length, cle);

// Profil et clé du navigateur, puis lecture directe de l'API (même adresse que l'interface, sous le préfixe).
async function identite(page) {
  return { profil: await stockage(page, 'maths-en-jouant.profil'), cle: await stockage(page, 'maths-en-jouant.cle-parent') };
}
async function lireApi(page, chemin, cle) {
  const reponse = await page.request.get(chemin, { headers: cle ? { 'X-Cle-Parent': cle } : {} });
  return { statut: reponse.status(), corps: reponse.ok() ? await reponse.json() : null };
}
// Stockage local effacé sauf la clé du profil (nouvel appareil du même parent) : tout vient alors du serveur.
async function oublierSaufCle(page) {
  await page.evaluate(() => {
    const cle = localStorage.getItem('maths-en-jouant.cle-parent');
    localStorage.clear();
    localStorage.setItem('maths-en-jouant.cle-parent', cle);
  });
}

test('API réelle : série enregistrée, autocollant gardé, clé du profil exigée, progrès relus depuis le serveur', async ({ page }) => {
  await page.goto('./');
  const sante = await lireApi(page, 'api/sante');
  expect(sante.corps).toMatchObject({ statut: 'ok' });
  await page.getByRole('button', { name: /Addition/ }).click();
  for (let i = 0; i < 5; i++) {
    await page.getByRole('button', { name: String(await resultatAffiche(page)), exact: true }).click();
    await page.getByRole('button', { name: 'Suivant' }).click();
  }
  await expect(page.getByRole('img', { name: 'Niveau 2 sur 3' })).toBeVisible();
  await expect(page.getByTestId('autocollant-gagne')).toBeVisible();
  const gagne = await page.getByTestId('autocollant-gagne').getByRole('img').getAttribute('data-autocollant');
  // Files d'envoi vidées : la série et l'autocollant ont été acceptés par le serveur.
  await expect.poll(() => enAttente(page, 'maths-en-jouant.envois')).toBe(0);
  await expect.poll(() => enAttente(page, 'maths-en-jouant.envois-album')).toBe(0);

  const { profil, cle } = await identite(page);
  expect(profil).toMatch(/^[0-9a-f-]{36}$/);
  const progression = await lireApi(page, `api/profils/${profil}/progression`, cle);
  expect(progression.statut).toBe(200);
  expect(progression.corps.niveaux.addition).toBe(2);
  expect(progression.corps.series.addition).toMatchObject({ niveau: 1, bonnes: 5 });
  expect(progression.corps.totaux.addition).toEqual({ bonnes: 5, exercices: 5 });
  expect((await lireApi(page, `api/profils/${profil}/album`)).corps.autocollants).toEqual({ [gagne]: 1 });
  // Clé du profil exigée par le vrai serveur : absente → 401, autre clé → 403.
  expect((await lireApi(page, `api/profils/${profil}/progression`)).statut).toBe(401);
  expect((await lireApi(page, `api/profils/${profil}/progression`, 'a'.repeat(64))).statut).toBe(403);

  // Même clé, stockage local perdu : niveau et autocollant reviennent du serveur.
  await oublierSaufCle(page);
  await page.goto('./progression');
  await expect(page.getByTestId('progres-addition').getByRole('img', { name: 'Niveau 2 sur 3' })).toBeVisible();
  await page.goto('./album');
  await expect(page.getByTestId(`autocollant-${gagne}`)).toHaveAttribute('data-etat', 'obtenu');
});

test('API réelle : opération retirée par le parent, enregistrée par le serveur et appliquée sur un autre appareil', async ({ page }) => {
  await page.goto('./parent');
  await deverrouillerParent(page);
  await page.getByTestId('parent-division').getByRole('checkbox').uncheck();
  await expect.poll(async () => JSON.parse((await stockage(page, 'maths-en-jouant.reglages')) ?? '{}').enAttente ?? false).toBe(false);

  const { profil, cle } = await identite(page);
  const reglages = await lireApi(page, `api/profils/${profil}/reglages`, cle);
  expect(reglages.statut).toBe(200);
  expect(reglages.corps.operationsActives).toEqual(['addition', 'soustraction', 'multiplication']);
  expect(reglages.corps.version).toBeGreaterThanOrEqual(1);

  await oublierSaufCle(page);
  await page.goto('./');
  await expect(page.getByRole('button', { name: /Addition/ })).toBeVisible();
  await expect(page.getByRole('button', { name: /Division/ })).toHaveCount(0);
});
