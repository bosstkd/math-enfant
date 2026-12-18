// Parcours complet dans un vrai navigateur, sous le préfixe /test/les-maths-en-jouant/ :
// correction affichée, niveau adapté aux réponses, série enregistrée auprès de l'API.
import { expect, test } from '@playwright/test';
import { CLE_PARTIE_BOUTIQUE, partieValeursMelees } from './partieMelee.js';
import { clePartie, injecterPartie, partieAuCalcul, partiePartageCourt, serieDuJeu } from './partiesCourtes.js';
import {
  JOUEUR_E2E, activerJoueur, boutonReponse, cleDuJoueur, distribuerParts, partageBoutique, repondreDizaines, resultatAffiche, simulerApi,
  verifierMiseEnPage,
} from './outils.js';

test.use({ viewport: { width: 360, height: 640 } });

test('5 bonnes réponses : correction, niveau 2 atteint et série envoyée à l’API pour le profil actif', async ({ page }) => {
  const envois = await simulerApi(page, { joueur: true });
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
  expect(envois[0].url).toMatch(new RegExp(`/test/les-maths-en-jouant/api/profils/${JOUEUR_E2E.id}/progression/addition$`));
  expect(envois[0].corps).toMatchObject({ niveau: 2, serie: { niveau: 1, bonnes: 5, numero: 1 } });
  expect(Date.parse(envois[0].corps.serie.le)).not.toBeNaN(); // date de jeu envoyée avec la série
  expect(envois[0].cle).toBeUndefined(); // plus de clé de profil : session du compte + profil du compte (story #258)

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
  await activerJoueur(page);
  await page.goto('./');
  await page.getByRole('button', { name: /Addition/ }).click();
  for (let i = 0; i < 5; i++) {
    await page.getByRole('button', { name: String(await resultatAffiche(page)), exact: true }).click();
    await page.getByRole('button', { name: 'Suivant' }).click();
  }
  await expect(page.getByRole('img', { name: 'Niveau 2 sur 3' })).toBeVisible();
  const enAttente = () => page.evaluate((c) => JSON.parse(localStorage.getItem(c) ?? '[]').length, cleDuJoueur('envois'));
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

// Partie quittée avant la fin (rechargement ou retour à l'accueil) : reprise au même calcul, brouillon compris,
// puis enregistrée une seule fois en fin de série (jamais par réponse).
// Parties du profil actif (story #282 : rangées par profil, `maths-en-jouant.parties.<profil>`).
const parties = (page) =>
  page.evaluate(() => {
    const profil = JSON.parse(localStorage.getItem('maths-en-jouant.joueur') ?? 'null')?.id;
    return JSON.parse(localStorage.getItem(profil ? `maths-en-jouant.parties.${profil}` : 'maths-en-jouant.parties') ?? '{}');
  });

test('reprise de partie : série de calcul rechargée, reprise au même calcul puis envoyée une fois', async ({ page }) => {
  const envois = await simulerApi(page, { joueur: true });
  const repondre = async () => {
    await page.getByRole('button', { name: String(await resultatAffiche(page)), exact: true }).click();
    await page.getByRole('button', { name: 'Suivant' }).click();
  };
  await page.goto('./operation/addition');
  await repondre();
  await repondre();
  const enonce = await page.getByTestId('enonce').textContent();
  await page.reload();
  await expect(page.getByRole('list', { name: 'Calcul 3 sur 5' })).toBeVisible();
  await expect(page.getByTestId('enonce')).toHaveText(enonce);
  expect(envois).toHaveLength(0);
  for (let i = 3; i <= 5; i++) await repondre();
  await expect(page.getByRole('img', { name: 'Niveau 2 sur 3' })).toBeVisible();
  await expect.poll(() => envois.length).toBe(1);
  expect(envois[0].corps).toMatchObject({ niveau: 2, serie: { niveau: 1, bonnes: 5, numero: 1 } });
  expect(await parties(page)).not.toHaveProperty('calcul-addition');
});

test('reprise de partie : partage de la boutique quitté puis rouvert, parts données retrouvées', async ({ page }) => {
  // Partage au moins de parts du niveau (e2e/partiesCourtes.js) : quelques touchers, aucun délai allongé.
  await simulerApi(page);
  await injecterPartie(page, clePartie('boutique', 'division'), partiePartageCourt(1, 0));
  await page.goto('./operation/division/boutique');
  const { parts } = await partageBoutique(page);
  await page.getByTestId('tas').getByRole('button').first().click();
  await page.getByRole('button', { name: 'Enfant 1', exact: true }).click();
  await page.locator('.bouton-retour').click();
  await expect(page).toHaveURL(/\/operation\/division$/);
  await page.getByRole('button', { name: /Petite boutique/ }).click();
  await expect(page.getByTestId('tas').getByRole('button')).toHaveCount(parts - 1);
  await expect(page.getByTestId('recu').first().locator('.partage__recu > *')).toHaveCount(1);
  await distribuerParts(page);
  await expect(page.getByTestId('tas').getByRole('button')).toHaveCount(0);
  expect(await parties(page)).toHaveProperty('boutique-division');
});

test('reprise de partie : dizaines (Décomposer) rechargé, même nombre et même compteur, puis envoyée une fois', async ({ page }) => {
  const envois = await simulerApi(page, { joueur: true });
  // Parcours court (e2e/partiesCourtes.js) : partie quittée au 4e calcul, les trois premiers réussis.
  await injecterPartie(page, clePartie('dizaines', 'decomposer'), partieAuCalcul(serieDuJeu('dizaines', 'decomposer'), 1, 3));
  await page.goto('./dizaines');
  await page.getByRole('button', { name: /Décomposer/ }).click();
  await expect(page.getByRole('list', { name: 'Calcul 4 sur 5' })).toBeVisible();
  await repondreDizaines(page);
  await page.getByRole('button', { name: 'Suivant' }).click();
  const nombre = await page.getByTestId('nombre-cible').textContent();
  await page.getByRole('button', { name: 'Ajouter une dizaine' }).click();
  await page.reload();
  // le jeu rouvre sur le dernier mode touché : la partie de « Décomposer » reprend sans rien toucher
  await expect(page.getByRole('button', { name: /Décomposer/ })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByRole('list', { name: 'Calcul 5 sur 5' })).toBeVisible();
  await expect(page.getByTestId('nombre-cible')).toHaveText(nombre);
  await expect(page.getByRole('group', { name: 'Dizaines' }).getByTestId('valeur')).toHaveText('1');
  await page.getByRole('button', { name: 'Enlever une dizaine' }).click();
  await repondreDizaines(page);
  await page.getByRole('button', { name: 'Suivant' }).click();
  await expect.poll(() => envois.length).toBe(1);
  expect(envois[0].url).toMatch(/\/progression\/dizaines$/);
  expect(envois[0].corps).toMatchObject({ niveau: 2, serie: { niveau: 1, bonnes: 5 } });
  expect(await parties(page)).not.toHaveProperty('dizaines-decomposer');
});

// Parts de valeurs différentes (billets et pièces) : le générateur n'en produit pas, la partie est donc écrite dans
// le stockage local comme une partie quittée (e2e/partieMelee.js, construite avec le vrai générateur).
test('boutique : parts de valeurs mêlées, la part reprise est celle de la valeur touchée, gardée au rechargement', async ({ page }) => {
  await simulerApi(page);
  const partie = partieValeursMelees(1);
  const { parts, resultat } = partie.serie[0];
  const [grande, petite] = [Math.max(...parts), Math.min(...parts)];
  await page.goto('./');
  await page.evaluate(([cle, valeur]) => localStorage.setItem('maths-en-jouant.parties', JSON.stringify({ [cle]: valeur })), [CLE_PARTIE_BOUTIQUE, partie]);
  await page.goto('./operation/division/boutique');
  const tas = page.getByTestId('tas');
  await expect(tas.getByRole('button')).toHaveCount(parts.length);
  const donner = async (valeur) => {
    await tas.locator(`.bouton-part[data-valeur="${valeur}"]`).first().click();
    await page.getByRole('button', { name: 'Enfant 1', exact: true }).click();
  };
  await donner(grande);
  await donner(petite);
  const recus = page.getByTestId('recu').first();
  await expect(recus.getByRole('button')).toHaveCount(2);
  await verifierMiseEnPage(page, 'boutique division (parts de valeurs mêlées)');
  await recus.getByRole('button', { name: new RegExp(`^Reprendre une part de ${grande} € à l.enfant 1$`) }).click();
  // la grande part est revenue au tas, la petite reste à l'enfant 1
  const compter = (valeur) => parts.filter((v) => v === valeur).length;
  await expect(tas.locator(`.bouton-part[data-valeur="${grande}"]`)).toHaveCount(compter(grande));
  await expect(tas.locator(`.bouton-part[data-valeur="${petite}"]`)).toHaveCount(compter(petite) - 1);
  await expect(recus.getByRole('button')).toHaveCount(1);
  await expect(recus.getByRole('button')).toHaveAttribute('data-valeur', String(petite));

  await page.reload();
  await expect(tas.getByRole('button')).toHaveCount(parts.length - 1);
  await expect(recus.getByRole('button', { name: new RegExp(`^Reprendre une part de ${petite} € à l.enfant 1$`) })).toBeVisible();
  await boutonReponse(page, resultat).click();
  await expect(page.getByRole('region', { name: 'Correction' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Suivant' })).toBeVisible();
});
