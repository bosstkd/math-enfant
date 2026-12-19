// Parcours contre l'API RÉELLE : aucune interception de /api/** (pas de page.route). En local, Playwright lance
// server/e2e/apiE2e.js (Express + MongoDB) relayé par « vite preview » ; avec E2E_URL, ce sont les services
// démarrés (nginx → api → mongo). Chaque test a son propre compte et ses profils (contexte de navigateur neuf).
// Compte parent (story #255) : toute route de profil exige la session du compte ; chaque test crée son compte
// (e-mail et mot de passe aléatoires) depuis l'écran du mode parent, comme un parent. Story #258 : les données de
// jeu sont celles d'un profil d'enfant du compte (403 pour un autre compte).
import { randomUUID } from 'node:crypto';
import { expect, test } from '@playwright/test';
import { deverrouillerParent, resultatAffiche } from './outils.js';
import { clePartie, injecterParties, partieDernierCalcul } from './partiesCourtes.js';

test.use({ viewport: { width: 360, height: 640 } });

const enAttente = (page, cle) => page.evaluate((c) => JSON.parse(localStorage.getItem(c) ?? '[]').length, cle);

// Lecture directe de l'API (même adresse que l'interface, sous le préfixe ; cookie de session du contexte).
async function lireApi(page, chemin) {
  const reponse = await page.request.get(chemin);
  return { statut: reponse.status(), corps: reponse.ok() ? await reponse.json() : null };
}
// Clé locale d'une donnée de jeu d'un profil (`cleDuProfil` de src/services/stockage.js).
const cleDuProfil = (base, profil) => `maths-en-jouant.${base}.${profil}`;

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

/** Compte créé et session ouverte par l'API (cookie du contexte de la page) : pour les tests dont l'objet n'est pas
 *  l'écran du compte (couvert par creerEtConnecter dans les deux premiers tests), plus court sous Firefox/WebKit. */
async function connecterParApi(page, compte = nouveauCompte()) {
  expect((await page.request.post('api/compte', { data: compte })).status()).toBe(200);
  expect((await page.request.post('api/session', { data: compte })).status()).toBe(200);
  return compte;
}

/** Profil d'enfant créé pour le compte connecté (API réelle). */
async function creerProfil(page, surnom = 'Lou', avatarId = 'tortue') {
  const creation = await page.request.post('api/profils', { data: { surnom, avatarId } });
  expect(creation.status()).toBe(201);
  return creation.json();
}

/** Écran des avatars (story #257) : avatar touché au lancement (`./`) → accueil de l'enfant, pour ce profil. */
async function toucherAvatar(page, surnom) {
  await page.goto('./');
  await page.getByRole('button', { name: surnom }).click();
  await expect(page.getByRole('navigation', { name: 'Choisir une opération' })).toBeVisible();
}

/** Parties quittées au dernier calcul (e2e/partiesCourtes.js) dans ces opérations, écrites avant le premier
 *  chargement : la série suivante de l'opération se termine en un calcul (4 premiers réussis), sous 30 s même sous
 *  Firefox/WebKit chargés. Parties rangées par profil (story #282) : écrites pour chacun des `profils` donnés. */
const seriesCourtes = (page, operations, profils) =>
  injecterParties(
    page,
    Object.fromEntries(operations.map((op) => [clePartie('calcul', op), partieDernierCalcul('calcul', op)])),
    profils,
  );

/** Série de calculs justes dans l'opération (accueil de l'enfant ouvert ; `calculs` restants, 1 avec `seriesCourtes`) ;
 *  renvoie l'autocollant gagné. */
async function jouerSerie(page, operation, calculs = 5) {
  await page.getByRole('button', { name: operation }).click();
  for (let i = 0; i < calculs; i++) {
    await page.getByRole('button', { name: String(await resultatAffiche(page)), exact: true }).click();
    await page.getByRole('button', { name: 'Suivant' }).click();
  }
  await expect(page.getByRole('img', { name: 'Niveau 2 sur 3' })).toBeVisible();
  await expect(page.getByTestId('autocollant-gagne')).toBeVisible();
  return page.getByTestId('autocollant-gagne').getByRole('img').getAttribute('data-autocollant');
}

/** Un autre compte parent (autre famille) dans un contexte de navigateur neuf ; renvoie son contexte connecté. */
async function autreFamille(browser, baseURL) {
  const contexte = await browser.newContext({ baseURL });
  const compte = nouveauCompte();
  expect((await contexte.request.post('api/compte', { data: compte })).status()).toBe(200);
  expect((await contexte.request.post('api/session', { data: compte })).status()).toBe(200);
  return contexte;
}

test('API réelle : compte parent créé, connexion, déconnexion ; ancien cookie refusé (401), messages identiques', async ({ page, browser }) => {
  // Lancement sur un appareil sans compte (story #268) : les jeux s'ouvrent, sans renvoi au mode parent.
  await page.goto('./');
  await expect(page.getByRole('navigation', { name: 'Choisir une opération' })).toBeVisible();
  await expect.poll(() => page.evaluate(() => sessionStorage.getItem('maths-en-jouant.entree'))).toBe('1');
  await expect(page).not.toHaveURL(/\/parent$/);
  // Sans session : toute route de profil refusée, seule la santé reste ouverte.
  expect((await lireApi(page, 'api/sante')).statut).toBe(200);
  expect((await lireApi(page, 'api/session')).statut).toBe(401);
  const compte = await creerEtConnecter(page);
  await expect(page.getByTestId('parent-addition')).toBeVisible();
  expect((await lireApi(page, 'api/session')).corps).toEqual({ email: compte.email.toLowerCase(), compteId: expect.any(String) });
  const [cookie] = await page.context().cookies();
  expect(cookie).toMatchObject({ name: 'lmej_session', httpOnly: true, sameSite: 'Strict' });
  expect(cookie.expires * 1000 - Date.now()).toBeGreaterThan(29 * 24 * 3600 * 1000);
  expect(await page.locator('a[href]').count()).toBe(0); // aucun lien externe (ni aucun lien)

  await page.getByRole('button', { name: 'Se déconnecter' }).click();
  await expect(page.getByTestId('compte-parent')).toBeVisible();
  // Story #320 : le parent est prévenu que les jeux restent ouverts sur l'appareil, sans profil.
  await expect(page.getByTestId('message-compte')).toContainText('Vous êtes déconnecté');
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

test('API réelle : série enregistrée pour le profil choisi, autocollant gardé, autre famille refusée (403), progrès relus', async ({ page, browser, baseURL }) => {
  const sante = await lireApi(page, 'api/sante');
  expect(sante.corps).toMatchObject({ statut: 'ok' });
  // Sans compte connecté, le lancement ouvre la connexion parent (story #257) : le parent se connecte, l'enfant
  // touche son avatar puis joue ; série et autocollant sont acceptés par le serveur pour ce profil.
  await creerEtConnecter(page);
  const { id: profil } = await creerProfil(page);
  await seriesCourtes(page, ['addition'], [profil]);
  await toucherAvatar(page, 'Lou');
  const gagne = await jouerSerie(page, 'Addition', 1);
  await expect.poll(() => enAttente(page, cleDuProfil('envois', profil))).toBe(0);
  await expect.poll(() => enAttente(page, cleDuProfil('envois-album', profil))).toBe(0);

  const progression = await lireApi(page, `api/profils/${profil}/progression`);
  expect(progression.statut).toBe(200);
  expect(progression.corps.niveaux.addition).toBe(2);
  expect(progression.corps.series.addition).toMatchObject({ niveau: 1, bonnes: 5 });
  expect(progression.corps.totaux.addition).toEqual({ bonnes: 5, exercices: 5 });
  expect((await lireApi(page, `api/profils/${profil}/album`)).corps.autocollants).toEqual({ [gagne]: 1 });

  // Autre famille (autre compte) : ni lecture, ni écriture, ni suppression du profil (403), données intactes.
  const autre = await autreFamille(browser, baseURL);
  try {
    for (const chemin of ['progression', 'reglages', 'album']) {
      expect((await autre.request.get(`api/profils/${profil}/${chemin}`)).status(), chemin).toBe(403);
    }
    const ecriture = await autre.request.put(`api/profils/${profil}/progression/addition`, { data: { niveau: 1, serie: { niveau: 1, bonnes: 0, numero: 9 } } });
    expect(ecriture.status()).toBe(403);
    expect((await autre.request.put(`api/profils/${profil}/reglages`, { data: { operationsActives: ['division'] } })).status()).toBe(403);
    expect((await autre.request.put(`api/profils/${profil}/album/soleil`, { data: { id: randomUUID() } })).status()).toBe(403);
    expect((await autre.request.delete(`api/profils/${profil}`)).status()).toBe(403);
  } finally {
    await autre.close();
  }
  expect((await lireApi(page, `api/profils/${profil}/progression`)).corps.totaux.addition).toEqual({ bonnes: 5, exercices: 5 });

  // Stockage local perdu (nouvel appareil du même parent, session gardée) : l'enfant retouche son avatar, niveau et
  // autocollant reviennent du serveur.
  await page.evaluate(() => {
    localStorage.clear();
    sessionStorage.clear();
  });
  await toucherAvatar(page, 'Lou');
  await page.goto('./progression');
  await expect(page.getByTestId('progres-addition').getByRole('img', { name: 'Niveau 2 sur 3' })).toBeVisible();
  await page.goto('./album');
  await expect(page.getByTestId(`autocollant-${gagne}`)).toHaveAttribute('data-etat', 'obtenu');
});

test('API réelle : deux profils jouent l’un après l’autre ; progression et album séparés, tableau parent par profil', async ({ page }) => {
  await connecterParApi(page);
  const lou = await creerProfil(page, 'Lou', 'tortue');
  const sam = await creerProfil(page, 'Sam', 'panda');
  await seriesCourtes(page, ['addition', 'soustraction'], [lou.id, sam.id]);

  // Lou joue une série d'addition.
  await toucherAvatar(page, 'Lou');
  const gagneLou = await jouerSerie(page, 'Addition', 1);
  await expect.poll(() => enAttente(page, cleDuProfil('envois', lou.id))).toBe(0);

  // Puis Sam (« Changer de joueur ») : rien de Lou chez Sam ; Sam joue une série de soustraction.
  await page.goto('./');
  await page.getByTestId('changer-joueur').click();
  await page.getByRole('button', { name: 'Sam' }).click();
  await page.goto('./progression');
  await expect(page.getByTestId('progres-addition').locator('.notion')).toHaveAttribute('data-etat', 'a-decouvrir');
  await page.goto('./album');
  await expect(page.locator('[data-etat=obtenu]')).toHaveCount(0);
  await page.goto('./');
  await jouerSerie(page, 'Soustraction', 1);
  await expect.poll(() => enAttente(page, cleDuProfil('envois', sam.id))).toBe(0);
  await expect.poll(() => enAttente(page, cleDuProfil('envois-album', sam.id))).toBe(0);

  // Serveur : chaque profil a sa progression et son album.
  const progressionLou = (await lireApi(page, `api/profils/${lou.id}/progression`)).corps;
  const progressionSam = (await lireApi(page, `api/profils/${sam.id}/progression`)).corps;
  expect(progressionLou.niveaux).toMatchObject({ addition: 2, soustraction: 1 });
  expect(progressionSam.niveaux).toMatchObject({ addition: 1, soustraction: 2 });
  expect(progressionLou.totaux.soustraction).toEqual({ bonnes: 0, exercices: 0 });
  expect(progressionSam.totaux.addition).toEqual({ bonnes: 0, exercices: 0 });
  expect((await lireApi(page, `api/profils/${lou.id}/album`)).corps.autocollants).toEqual({ [gagneLou]: 1 });
  expect(Object.values((await lireApi(page, `api/profils/${sam.id}/album`)).corps.autocollants)).toEqual([1]);

  // Mode parent : le sélecteur d'avatars affiche les progrès du profil choisi.
  await page.goto('./parent');
  await deverrouillerParent(page);
  const selecteur = page.getByRole('group', { name: 'Enfant suivi' });
  await expect(selecteur.getByRole('button', { name: 'Sam' })).toHaveAttribute('aria-pressed', 'true'); // profil actif
  await expect(page.getByTestId('parent-soustraction').getByTestId('niveau')).toHaveText('Niveau 2 sur 3');
  await expect(page.getByTestId('parent-addition').getByTestId('niveau')).toHaveText('Niveau 1 sur 3');
  await selecteur.getByRole('button', { name: 'Lou' }).click();
  await expect(page.getByTestId('parent-addition').getByTestId('niveau')).toHaveText('Niveau 2 sur 3');
  await expect(page.getByTestId('parent-soustraction').getByTestId('niveau')).toHaveText('Niveau 1 sur 3');
});

// Story #259 : hors connexion, deux profils jouent ; chaque série est gardée avec son profil et son compte, puis
// envoyée au retour du réseau (événement `online`) sur le bon profil, une seule fois.
test('API réelle : hors connexion, deux profils jouent ; au retour du réseau, chaque série arrive sur son profil', async ({ page }) => {
  await connecterParApi(page);
  const { compteId } = (await lireApi(page, 'api/session')).corps;
  const lou = await creerProfil(page, 'Lou', 'tortue');
  const sam = await creerProfil(page, 'Sam', 'panda');
  await seriesCourtes(page, ['addition', 'soustraction'], [lou.id, sam.id]);
  await toucherAvatar(page, 'Lou'); // liste des profils et avatars gardée sur l'appareil

  await page.context().setOffline(true);
  await jouerSerie(page, 'Addition', 1);
  // Changer de joueur hors connexion : l'écran des avatars s'affiche avec les profils gardés.
  await page.getByTestId('changer-joueur').click();
  await expect(page.getByTestId('choix-joueur')).toHaveAttribute('data-etat', 'choixJoueur');
  await page.getByRole('button', { name: 'Sam' }).click();
  await jouerSerie(page, 'Soustraction', 1);

  const file = (profil) => page.evaluate((c) => JSON.parse(localStorage.getItem(c) ?? '[]'), cleDuProfil('envois', profil));
  for (const profil of [lou.id, sam.id]) {
    const envois = await file(profil);
    expect(envois).toHaveLength(1);
    expect(envois[0]).toMatchObject({ profil, compte: compteId, serie: { bonnes: 5, numero: 1 } });
  }

  await page.context().setOffline(false); // vrai événement `online` → renvoi automatique
  await expect.poll(() => enAttente(page, cleDuProfil('envois', lou.id))).toBe(0);
  await expect.poll(() => enAttente(page, cleDuProfil('envois', sam.id))).toBe(0);
  const progressionLou = (await lireApi(page, `api/profils/${lou.id}/progression`)).corps;
  const progressionSam = (await lireApi(page, `api/profils/${sam.id}/progression`)).corps;
  expect(progressionLou.niveaux).toMatchObject({ addition: 2, soustraction: 1 });
  expect(progressionLou.totaux).toMatchObject({ addition: { bonnes: 5, exercices: 5 }, soustraction: { bonnes: 0, exercices: 0 } });
  expect(progressionSam.niveaux).toMatchObject({ addition: 1, soustraction: 2 });
  expect(progressionSam.totaux).toMatchObject({ soustraction: { bonnes: 5, exercices: 5 }, addition: { bonnes: 0, exercices: 0 } });
});

test('API réelle : opération retirée par le parent pour un profil, enregistrée par le serveur et appliquée sur un autre appareil', async ({ page }) => {
  await connecterParApi(page);
  const lou = await creerProfil(page, 'Lou', 'tortue');
  const sam = await creerProfil(page, 'Sam', 'panda');
  await page.goto('./parent');
  await deverrouillerParent(page);
  const selecteur = page.getByRole('group', { name: 'Enfant suivi' });
  await selecteur.getByRole('button', { name: 'Sam' }).click();
  await expect(selecteur.getByRole('button', { name: 'Sam' })).toHaveAttribute('aria-pressed', 'true');
  await page.getByTestId('parent-division').getByRole('checkbox').uncheck();
  await expect
    .poll(async () => JSON.parse((await page.evaluate((c) => localStorage.getItem(c), cleDuProfil('reglages', sam.id))) ?? '{}').enAttente ?? true)
    .toBe(false);

  const reglages = await lireApi(page, `api/profils/${sam.id}/reglages`);
  expect(reglages.statut).toBe(200);
  expect(reglages.corps.operationsActives).toEqual(['addition', 'soustraction', 'multiplication']);
  expect(reglages.corps.version).toBeGreaterThanOrEqual(1);
  expect((await lireApi(page, `api/profils/${lou.id}/reglages`)).corps.operationsActives).toContain('division');

  // Autre appareil (stockage local vide, même compte) : Sam n'a plus la division, Lou l'a toujours.
  await page.evaluate(() => {
    localStorage.clear();
    sessionStorage.clear();
  });
  await toucherAvatar(page, 'Sam');
  await expect(page.getByRole('button', { name: /Addition/ })).toBeVisible();
  await expect(page.getByRole('button', { name: /Division/ })).toHaveCount(0);
  await page.getByTestId('changer-joueur').click();
  await page.getByRole('button', { name: 'Lou' }).click();
  await expect(page.getByRole('button', { name: /Division/ })).toBeVisible();
});

// Mes enfants (story #256) : création, renommage (avatar compris) et suppression par l'écran, contre l'API réelle ;
// la suppression efface aussi les données rattachées au profil (album écrit pour ce profil, inaccessible ensuite : 403).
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
  // Profil supprimé : ses données ne sont plus accessibles (403, profil hors du compte).
  expect((await lireApi(page, `api/profils/${profil.id}/album`)).statut).toBe(403);
  expect((await page.request.delete(`api/profils/${profil.id}`)).status()).toBe(404);
});
