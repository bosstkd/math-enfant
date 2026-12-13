// Parcours complet dans un vrai navigateur, sous le préfixe /test/les-maths-en-jouant/ :
// correction affichée, niveau adapté aux réponses, série enregistrée auprès de l'API.
import { expect, test } from '@playwright/test';
import { resultatAffiche, simulerApi } from './outils.js';

test.use({ viewport: { width: 360, height: 640 } });

test('5 bonnes réponses : correction, niveau 2 atteint et série envoyée à l’API', async ({ page }) => {
  const envois = await simulerApi(page);
  await page.goto('./');
  await page.getByRole('button', { name: /Addition/ }).click();
  await expect(page).toHaveURL(/\/test\/les-maths-en-jouant\/operation\/addition$/);
  await expect(page.getByRole('img', { name: 'Niveau 1 sur 3' })).toBeVisible();

  for (let i = 0; i < 5; i++) {
    await page.getByRole('button', { name: String(await resultatAffiche(page)), exact: true }).click();
    await expect(page.getByRole('region', { name: 'Correction' })).toBeVisible();
    await page.getByRole('button', { name: 'Suivant' }).click();
  }

  await expect(page.getByRole('img', { name: 'Niveau 2 sur 3' })).toBeVisible();
  await expect.poll(() => envois.length).toBe(1);
  expect(envois[0].url).toMatch(/\/test\/les-maths-en-jouant\/api\/profils\/[0-9a-f-]{36}\/progression\/addition$/);
  expect(envois[0].corps).toMatchObject({ niveau: 2, serie: { niveau: 1, bonnes: 5, numero: 1 } });
  expect(Date.parse(envois[0].corps.serie.le)).not.toBeNaN(); // date de jeu envoyée avec la série
  expect(envois[0].cle).toMatch(/^[0-9a-f]{64}$/); // clé du profil (X-Cle-Parent)

  // Autocollant gagné pour la série terminée.
  await expect(page.getByText('Tu as gagné un autocollant !')).toBeVisible();
  const gagne = await page.getByTestId('autocollant-gagne').getByRole('img').getAttribute('data-autocollant');

  // Série suivante au niveau 2 : résultat de l'addition entre 10 et 30.
  await page.getByRole('button', { name: 'Continuer' }).click();
  const resultat = await resultatAffiche(page);
  expect(resultat).toBeGreaterThanOrEqual(10);
  expect(resultat).toBeLessThanOrEqual(30);

  // Il est dans l'album, et y reste après un rechargement de la page.
  await page.goto('./album');
  await expect(page.getByTestId(`autocollant-${gagne}`)).toHaveAttribute('data-etat', 'obtenu');
  await page.reload();
  await expect(page.getByTestId(`autocollant-${gagne}`)).toHaveAttribute('data-etat', 'obtenu');
  await expect(page.locator('[data-etat=obtenu]')).toHaveCount(1);
});

test('série jouée hors ligne : gardée dans le navigateur puis envoyée au retour du réseau, sans autre série', async ({ page }) => {
  let enLigne = false;
  const envois = [];
  await page.route('**/api/**', (route) => {
    const req = route.request();
    if (!enLigne) return route.abort('internetdisconnected');
    if (req.method() === 'PUT' && /\/progression\/[a-z]+$/.test(req.url())) {
      envois.push(req.postDataJSON());
      return route.fulfill({ status: 200, contentType: 'application/json', body: '{}' });
    }
    return route.fulfill({ status: 200, contentType: 'application/json', body: '{}' });
  });
  await page.goto('./');
  await page.getByRole('button', { name: /Addition/ }).click();
  for (let i = 0; i < 5; i++) {
    await page.getByRole('button', { name: String(await resultatAffiche(page)), exact: true }).click();
    await page.getByRole('button', { name: 'Suivant' }).click();
  }
  await expect(page.getByRole('img', { name: 'Niveau 2 sur 3' })).toBeVisible();
  const enAttente = () => page.evaluate(() => JSON.parse(localStorage.getItem('maths-en-jouant.envois') ?? '[]').length);
  await expect.poll(enAttente).toBe(1);
  expect(envois).toEqual([]);

  // Retour du réseau : la série part toute seule (événement `online`), une seule fois.
  enLigne = true;
  await page.evaluate(() => window.dispatchEvent(new Event('online')));
  await expect.poll(() => envois.length).toBe(1);
  expect(envois[0]).toMatchObject({ niveau: 2, serie: { niveau: 1, bonnes: 5 } });
  await expect.poll(enAttente).toBe(0);
  await page.evaluate(() => window.dispatchEvent(new Event('online')));
  expect(envois).toHaveLength(1);
});
