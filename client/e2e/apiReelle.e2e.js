// Parcours contre l'API RÉELLE : aucune interception de /api/** (pas de page.route). En local, Playwright lance
// server/e2e/apiE2e.js (Express + MongoDB) relayé par « vite preview » ; avec E2E_URL, ce sont les services
// démarrés (nginx → api → mongo). Chaque test a son propre profil (clé neuve dans un contexte de navigateur neuf).
// Compte parent (story #255) : toute route de profil exige la session du compte ; chaque test crée son compte
// (e-mail et mot de passe aléatoires) depuis l'écran du mode parent, comme un parent.
import { randomUUID } from 'node:crypto';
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

// Identifiants aléatoires (aucun mot de passe écrit dans le dépôt) ; e-mail saisi avec des majuscules.
const nouveauCompte = () => ({ email: `Parent-${randomUUID()}@Exemple.fr`, motDePasse: `e2e-${randomUUID()}` });

async function remplirCompte(page, { email, motDePasse }) {
  await page.getByLabel('E-mail').fill(email);
  await page.getByLabel('Mot de passe').fill(motDePasse);
}
const formulaire = (page, nom) => page.getByRole('form', { name: nom });

/** Mode parent : contrôle parental, création du compte puis connexion (écrans réels, API réelle). */
async function creerEtConnecter(page, compte = nouveauCompte()) {
  await page.goto('./parent');
  await deverrouillerParent(page);
  await expect(page.getByTestId('compte-parent')).toHaveAttribute('data-mode', 'connexion');
  await page.getByRole('button', { name: 'Créer un compte' }).click();
  await remplirCompte(page, compte);
  await formulaire(page, 'Création du compte').getByRole('button', { name: 'Créer le compte' }).click();
  await expect(page.getByTestId('message-compte')).toContainText('Si cette adresse n’avait pas encore de compte');
  await formulaire(page, 'Connexion').getByRole('button', { name: 'Se connecter' }).click();
  await expect(page.getByTestId('email-compte')).toHaveText(compte.email.toLowerCase());
  return compte;
}

/** Écran des avatars (story #257) : un profil d'enfant créé pour le compte connecté, puis son avatar touché au
 *  lancement (`./`) → accueil de l'enfant. Renvoie le profil créé. */
async function entrerCommeEnfant(page, surnom = 'Lou', avatarId = 'tortue') {
  const creation = await page.request.post('api/profils', { data: { surnom, avatarId } });
  expect(creation.status()).toBe(201);
  await page.goto('./');
  await page.getByRole('button', { name: surnom }).click();
  await expect(page.getByRole('navigation', { name: 'Choisir une opération' })).toBeVisible();
  return creation.json();
}

test('API réelle : compte parent créé, connexion, déconnexion ; ancien cookie refusé (401), messages identiques', async ({ page, browser }) => {
  // Lancement sans parent connecté : connexion parent à la place de l'écran des avatars (story #257).
  await page.goto('./');
  await expect(page).toHaveURL(/\/parent$/);
  // Sans session : toute route de profil refusée, seule la santé reste ouverte.
  expect((await lireApi(page, 'api/sante')).statut).toBe(200);
  expect((await lireApi(page, 'api/session')).statut).toBe(401);
  const compte = await creerEtConnecter(page);
  await expect(page.getByTestId('parent-addition')).toBeVisible();
  expect((await lireApi(page, 'api/session')).corps).toEqual({ email: compte.email.toLowerCase() });
  const [cookie] = await page.context().cookies();
  expect(cookie).toMatchObject({ name: 'lmej_session', httpOnly: true, sameSite: 'Strict' });
  expect(cookie.expires * 1000 - Date.now()).toBeGreaterThan(29 * 24 * 3600 * 1000);
  expect(await page.locator('a[href]').count()).toBe(0); // aucun lien externe (ni aucun lien)

  await page.getByRole('button', { name: 'Se déconnecter' }).click();
  await expect(page.getByTestId('compte-parent')).toBeVisible();
  await expect(page.getByTestId('parent-addition')).toHaveCount(0);
  // L'ancien cookie, rejoué depuis un autre navigateur, est refusé : la session est invalidée côté serveur.
  const autre = await browser.newContext({ baseURL: new URL('./', page.url()).href });
  try {
    await autre.addCookies([{ ...cookie }]);
    expect((await autre.request.get('api/session')).status()).toBe(401);
  } finally {
    await autre.close();
  }

  // Mauvais mot de passe et e-mail inconnu : même message.
  await remplirCompte(page, { email: compte.email, motDePasse: `${compte.motDePasse}x` });
  await formulaire(page, 'Connexion').getByRole('button', { name: 'Se connecter' }).click();
  await expect(page.getByTestId('message-compte')).toHaveText('E-mail ou mot de passe incorrect');
  await remplirCompte(page, nouveauCompte());
  await formulaire(page, 'Connexion').getByRole('button', { name: 'Se connecter' }).click();
  await expect(page.getByTestId('message-compte')).toHaveText('E-mail ou mot de passe incorrect');
  // Reconnexion : progrès de nouveau affichés.
  await remplirCompte(page, compte);
  await formulaire(page, 'Connexion').getByRole('button', { name: 'Se connecter' }).click();
  await expect(page.getByTestId('parent-addition')).toBeVisible();
});

test('API réelle : série enregistrée, autocollant gardé, clé du profil exigée, progrès relus depuis le serveur', async ({ page }) => {
  const sante = await lireApi(page, 'api/sante');
  expect(sante.corps).toMatchObject({ statut: 'ok' });
  // Sans compte connecté, le lancement ouvre la connexion parent (story #257) : le parent se connecte, l'enfant
  // touche son avatar puis joue ; série et autocollant sont acceptés par le serveur.
  await creerEtConnecter(page);
  await entrerCommeEnfant(page);
  await page.getByRole('button', { name: /Addition/ }).click();
  for (let i = 0; i < 5; i++) {
    await page.getByRole('button', { name: String(await resultatAffiche(page)), exact: true }).click();
    await page.getByRole('button', { name: 'Suivant' }).click();
  }
  await expect(page.getByRole('img', { name: 'Niveau 2 sur 3' })).toBeVisible();
  await expect(page.getByTestId('autocollant-gagne')).toBeVisible();
  const gagne = await page.getByTestId('autocollant-gagne').getByRole('img').getAttribute('data-autocollant');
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
  // Session du compte ET clé du profil exigées par le vrai serveur : clé absente → 401, autre clé → 403.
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
  await creerEtConnecter(page);
  await page.getByTestId('parent-division').getByRole('checkbox').uncheck();
  await expect.poll(async () => JSON.parse((await stockage(page, 'maths-en-jouant.reglages')) ?? '{}').enAttente ?? false).toBe(false);

  const { profil, cle } = await identite(page);
  const reglages = await lireApi(page, `api/profils/${profil}/reglages`, cle);
  expect(reglages.statut).toBe(200);
  expect(reglages.corps.operationsActives).toEqual(['addition', 'soustraction', 'multiplication']);
  expect(reglages.corps.version).toBeGreaterThanOrEqual(1);

  await oublierSaufCle(page);
  await entrerCommeEnfant(page);
  await expect(page.getByRole('button', { name: /Addition/ })).toBeVisible();
  await expect(page.getByRole('button', { name: /Division/ })).toHaveCount(0);
});

// Mes enfants (story #256) : création, renommage (avatar compris) et suppression par l'écran, contre l'API réelle ;
// la suppression efface aussi les données rattachées au profil (album écrit pour ce profil, relu vide ensuite).
test('API réelle : profils d’enfants créés, renommés et supprimés depuis le mode parent', async ({ page }) => {
  await creerEtConnecter(page);
  const enfants = page.getByTestId('mes-enfants');
  await expect(enfants).toHaveAttribute('data-etat', 'pret');
  await expect(page.getByTestId('profil-enfant')).toHaveCount(0);
  expect((await lireApi(page, 'api/profils')).corps).toEqual({ profils: [], max: 6 });

  // Création : surnom avec espaces autour (retirés), avatar choisi.
  await page.getByRole('button', { name: 'Ajouter un enfant' }).click();
  await page.getByLabel('Surnom').fill('  Lou  ');
  await page.getByRole('button', { name: 'Tortue' }).click();
  await page.getByRole('button', { name: 'Enregistrer' }).click();
  await expect(page.getByTestId('surnom-enfant')).toHaveText('Lou');
  await expect(page.getByTestId('profil-enfant')).toHaveAttribute('data-avatar', 'tortue');
  const [profil] = (await lireApi(page, 'api/profils')).corps.profils;
  expect(profil).toEqual({ id: expect.stringMatching(/^[0-9a-f-]{36}$/), surnom: 'Lou', avatarId: 'tortue' });

  // Surnom de 21 caractères : refusé à l'écran (et par l'API : 400).
  await page.getByRole('button', { name: 'Modifier Lou' }).click();
  await page.getByLabel('Surnom').fill('a'.repeat(21));
  await page.getByRole('button', { name: 'Enregistrer' }).click();
  await expect(page.getByTestId('message-profil')).toBeVisible();
  const refus = await page.request.patch(`api/profils/${profil.id}`, { data: { surnom: 'a'.repeat(21) } });
  expect(refus.status()).toBe(400);

  // Renommage + nouvel avatar : visibles aussitôt, puis relus après rechargement.
  await page.getByLabel('Surnom').fill('Loulou');
  await page.getByRole('button', { name: 'Dauphin' }).click();
  await page.getByRole('button', { name: 'Enregistrer' }).click();
  await expect(page.getByTestId('surnom-enfant')).toHaveText('Loulou');
  await expect(page.getByTestId('profil-enfant')).toHaveAttribute('data-avatar', 'dauphin');
  expect((await lireApi(page, 'api/profils')).corps.profils).toEqual([{ id: profil.id, surnom: 'Loulou', avatarId: 'dauphin' }]);

  // Données rattachées au profil (album) : effacées avec lui.
  const ajout = await page.request.put(`api/profils/${profil.id}/album/soleil`, { data: { id: randomUUID() } });
  expect(ajout.status()).toBe(200);
  expect((await lireApi(page, `api/profils/${profil.id}/album`)).corps.autocollants).toEqual({ soleil: 1 });

  // Suppression confirmée.
  await page.getByRole('button', { name: 'Supprimer Loulou' }).click();
  await expect(page.getByRole('alertdialog')).toContainText('Supprimer Loulou et toute sa progression ?');
  await page.getByRole('button', { name: 'Oui, supprimer' }).click();
  await expect(page.getByTestId('profil-enfant')).toHaveCount(0);
  expect((await lireApi(page, 'api/profils')).corps.profils).toEqual([]);
  expect((await lireApi(page, `api/profils/${profil.id}/album`)).corps.autocollants).toEqual({});
  expect((await page.request.delete(`api/profils/${profil.id}`)).status()).toBe(404);
});
