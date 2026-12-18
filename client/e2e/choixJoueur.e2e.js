// Écran des avatars (story #257) : choix d'un avatar, changement de joueur, retour à l'écran des avatars, relance
// de l'application, cas sans profil et parent déconnecté ; mise en page mesurée aux tailles téléphone et tablette.
import { expect, test } from '@playwright/test';
import { verifierMiseEnPage } from './outils.js';

const ECRANS = [
  { nom: 'téléphone 360 px', viewport: { width: 360, height: 640 } },
  { nom: 'tablette 768 px', viewport: { width: 768, height: 1024 } },
];

const PROFILS = [
  { id: 'p1', surnom: 'Lou', avatarId: 'tortue' },
  { id: 'p2', surnom: 'Maximilien-Alexandre', avatarId: 'dauphin' },
  { id: 'p3', surnom: 'Zoé', avatarId: 'licorne' },
];

// API simulée : session du parent et profils du compte ; tout le reste est hors ligne. Renvoie les requêtes reçues.
async function simulerCompte(page, { connecte = true, profils = PROFILS } = {}, requetes = []) {
  const json = (status, corps) => ({ status, contentType: 'application/json', body: JSON.stringify(corps) });
  await page.route('**/api/**', (route) => {
    const requete = route.request();
    requetes.push(`${requete.method()} ${new URL(requete.url()).pathname}`);
    if (/\/api\/session$/.test(requete.url())) return route.fulfill(connecte ? json(200, { email: 'parent@exemple.fr' }) : json(401, {}));
    if (/\/api\/profils$/.test(requete.url())) return route.fulfill(connecte ? json(200, { profils, max: 6 }) : json(401, {}));
    return route.abort();
  });
  return requetes;
}

for (const { nom, viewport } of ECRANS) {
  test.describe(nom, () => {
    test.use({ viewport, hasTouch: true });

    test('avatar choisi → accueil sur ce profil ; « changer de joueur » → avatars ; relance → avatars', async ({ page, context }) => {
      const requetes = await simulerCompte(page);
      await page.goto('./');
      const ecran = page.getByTestId('choix-joueur');
      await expect(ecran).toHaveAttribute('data-etat', 'choixJoueur');
      await expect(page.getByTestId('joueur')).toHaveCount(3);
      await expect(page.getByRole('button', { name: 'Lou' })).toContainText('Lou');
      // Ni création, ni renommage, ni suppression, ni champ, ni lien (aucun lien externe).
      expect(await page.locator('input, a[href], form').count()).toBe(0);
      await expect(page.getByTestId('changer-joueur')).toHaveCount(0);
      await verifierMiseEnPage(page, 'écran des avatars');

      // Toucher un avatar : accueil de l'enfant, sans mot de passe ni code.
      await page.getByRole('button', { name: 'Maximilien-Alexandre' }).click();
      await expect(page.getByRole('navigation', { name: 'Choisir une opération' })).toBeVisible();
      await expect(page.getByTestId('question-controle')).toHaveCount(0);
      const changer = page.getByRole('button', { name: 'Changer de joueur' });
      await expect(changer).toHaveAttribute('data-avatar', 'dauphin');
      await verifierMiseEnPage(page, 'accueil (joueur choisi)');

      // Dans un jeu : le bouton reste là ; recharger la page garde le joueur (même onglet).
      await page.getByRole('button', { name: 'Addition' }).click();
      await expect(page.getByRole('heading', { name: 'Addition' })).toBeVisible();
      await page.reload();
      await expect(page.getByRole('heading', { name: 'Addition' })).toBeVisible();
      await verifierMiseEnPage(page, 'espace Addition (joueur choisi)');

      // Changer de joueur : retour à l'écran des avatars, profil actif repéré.
      await page.getByRole('button', { name: 'Changer de joueur' }).click();
      await expect(ecran).toBeVisible();
      await expect(page.getByRole('button', { name: 'Maximilien-Alexandre' })).toHaveAttribute('data-actif', 'true');
      await page.getByRole('button', { name: 'Zoé' }).click();
      await expect(page.getByRole('button', { name: 'Changer de joueur' })).toHaveAttribute('data-avatar', 'licorne');

      // Relancer l'application (nouvelle fenêtre) : écran des avatars, pas directement dans le profil mémorisé.
      const relance = await context.newPage();
      await simulerCompte(relance, {}, requetes);
      await relance.goto('./operation/addition');
      await expect(relance.getByTestId('choix-joueur')).toHaveAttribute('data-etat', 'choixJoueur');
      await expect(relance.getByRole('button', { name: 'Zoé' })).toHaveAttribute('data-actif', 'true');
      // Seules des lectures de la session et des profils (aucune écriture depuis l'écran des avatars).
      expect(requetes.filter((r) => /session|profils$/.test(r)).every((r) => r.startsWith('GET '))).toBe(true);
    });

    test('aucun profil : mascotte et un seul bouton, vers le mode parent protégé par sa question', async ({ page }) => {
      await simulerCompte(page, { profils: [] });
      await page.goto('./');
      const ecran = page.getByTestId('choix-joueur');
      await expect(ecran).toHaveAttribute('data-etat', 'sansJoueur');
      await expect(ecran.locator('.mascotte')).toBeVisible();
      await expect(ecran.locator('button:not(.mascotte button)')).toHaveCount(1);
      await verifierMiseEnPage(page, 'écran des avatars (aucun profil)');
      await ecran.getByRole('button', { name: 'Parents' }).click();
      await expect(page.getByTestId('question-controle')).toBeVisible();
    });

    test('session expirée du compte de l’appareil : écran de connexion parent à la place des avatars', async ({ page }) => {
      await page.addInitScript(() => localStorage.setItem('maths-en-jouant.compte', 'compte-a'));
      await simulerCompte(page, { connecte: false });
      await page.goto('./');
      await expect(page).toHaveURL(/\/parent$/);
      await expect(page.getByTestId('question-controle')).toBeVisible();
      await expect(page.getByTestId('choix-joueur')).toHaveCount(0);
    });

    test('story #268 : aucun compte sur l’appareil, serveur joignable → les jeux s’ouvrent sans compte', async ({ page }) => {
      const requetes = await simulerCompte(page, { connecte: false });
      await page.goto('./album');
      await expect(page.getByTestId('autocollant-etoile')).toBeVisible();
      await expect.poll(() => page.evaluate(() => sessionStorage.getItem('maths-en-jouant.entree'))).toBe('1');
      await expect(page).toHaveURL(/\/album$/);
      await expect(page.getByTestId('question-controle')).toHaveCount(0);
      expect(requetes.some((r) => /^GET .*\/api\/session$/.test(r))).toBe(true);
    });

    test('story #268 : parent connecté, profils connus → écran des avatars d’emblée, l’écran demandé jamais montré', async ({ page }) => {
      await page.addInitScript((profils) => {
        localStorage.setItem('maths-en-jouant.joueurs', JSON.stringify(profils));
        // Témoin : l'album demandé apparaît-il, même un instant, avant l'écran des avatars ?
        new MutationObserver(() => {
          if (document.querySelector('[data-testid^="autocollant-"]')) window.albumVu = true;
        }).observe(document, { childList: true, subtree: true });
      }, PROFILS);
      await simulerCompte(page);
      await page.goto('./album');
      await expect(page.getByTestId('choix-joueur')).toHaveAttribute('data-etat', 'choixJoueur');
      await expect(page.getByTestId('joueur')).toHaveCount(3);
      expect(await page.evaluate(() => window.albumVu === true)).toBe(false);
      await page.getByRole('button', { name: 'Lou' }).click();
      await expect(page.getByRole('navigation', { name: 'Choisir une opération' })).toBeVisible();
    });
  });
}
