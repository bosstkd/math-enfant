// Mise en page mesurée dans un vrai navigateur (jsdom ne calcule pas les tailles).
import { expect, test } from '@playwright/test';
import {
  boutonReponse,
  composerMontant,
  deverrouillerParent,
  distribuerParts,
  montantBoutique,
  partageBoutique,
  repondreDizaines,
  resultatAffiche,
  simulerApi,
  verifierMiseEnPage,
} from './outils.js';
import { hasardAvecRetenue } from './hasard.js';
import {
  PLATEAU_CHARGE,
  clePartie,
  injecterPartie,
  injecterParties,
  partieDernierCalcul,
  partieDizainesPleine,
  partiePartageCourt,
  partieBalanceChargee,
  partiePartageLongDistribue,
  partiePlateauCharge,
} from './partiesCourtes.js';

const ECRANS = [
  { nom: 'téléphone 360 px', viewport: { width: 360, height: 640 } },
  { nom: 'tablette 768 px', viewport: { width: 768, height: 1024 } },
];

for (const { nom, viewport } of ECRANS) {
  test.describe(nom, () => {
    test.use({ viewport, hasTouch: true });

    // Fin de série atteinte par un parcours COURT (aucun délai allongé) : la partie est reprise au dernier calcul
    // (e2e/partiesCourtes.js, vrais générateurs), comme l'enfant qui revient ; une réponse mène à la fin de série.
    test.beforeEach(async ({ page }) => {
      await simulerApi(page);
    });

    test('accueil : boutons ≥ 64 px, pas de défilement horizontal', async ({ page }) => {
      await page.goto('./');
      await expect(page.getByRole('button', { name: /Addition/ })).toBeVisible();
      await verifierMiseEnPage(page, 'accueil');
    });

    for (const operation of ['addition', 'soustraction', 'multiplication', 'division']) {
      test(`${operation} : énoncé, correction et fin de série`, async ({ page }) => {
        await injecterPartie(page, clePartie('calcul', operation), partieDernierCalcul('calcul', operation));
        await page.goto(`./operation/${operation}`);
        await expect(page.getByRole('list', { name: 'Calcul 5 sur 5' })).toBeVisible();
        await expect(page.getByTestId('enonce')).toBeVisible();
        await verifierMiseEnPage(page, `${operation} (énoncé)`);

        // Réponse à revoir : indice illustré (résultat caché) avec Réessayer / Solution, puis Suivant.
        const bonne = await resultatAffiche(page);
        const reponses = page.getByRole('group', { name: 'Réponses' }).getByRole('button');
        const textes = await reponses.allTextContents();
        await reponses.nth(textes.findIndex((t) => Number(t) !== bonne)).click();
        await expect(page.getByRole('button', { name: 'Réessayer' })).toBeVisible();
        await expect(page.getByTestId('solution')).toHaveText(/= \?$/);
        await verifierMiseEnPage(page, `${operation} (indice)`);
        await page.getByRole('button', { name: 'Solution' }).click();
        await expect(page.getByTestId('solution')).toHaveText(new RegExp(`= ${bonne}$`));
        await verifierMiseEnPage(page, `${operation} (solution)`);

        await page.getByRole('button', { name: 'Suivant' }).click();
        await expect(page.getByRole('region', { name: 'Série terminée' })).toBeVisible();
        await verifierMiseEnPage(page, `${operation} (fin de série)`);
      });
    }

    for (const operation of ['multiplication', 'division', 'addition', 'soustraction']) {
      test(`${operation} niveau 3 : illustration compacte (dizaines/paquets), lisible sans défilement horizontal`, async ({ page }) => {
        await page.addInitScript((op) => {
          localStorage.setItem('maths-en-jouant.niveaux', JSON.stringify({ [op]: 3 }));
        }, operation);
        await page.goto(`./operation/${operation}`);
        await expect(page.getByRole('img', { name: 'Niveau 3 sur 3' })).toBeVisible();
        const bonne = await resultatAffiche(page);
        const reponses = page.getByRole('group', { name: 'Réponses' }).getByRole('button');
        const textes = await reponses.allTextContents();
        await reponses.nth(textes.findIndex((t) => Number(t) !== bonne)).click();
        // Addition / soustraction avec retenue : barres et cubes animés à la place des objets.
        const illustration = page.getByTestId('illustration').or(page.getByTestId('retenue'));
        await expect(illustration).toBeVisible();
        const elements = await illustration.locator('.illustration__objet, .illustration__paquet').count();
        expect(elements).toBeLessThanOrEqual(24);
        const boite = await illustration.boundingBox();
        expect(boite.height, 'illustration plus haute que l’écran').toBeLessThanOrEqual(viewport.height * 0.6);
        // Division : l'indice montre un seul tas à partager (les groupes faits donneraient le quotient).
        if (operation === 'division') await expect(illustration.getByTestId('groupe')).toHaveCount(1);
        await verifierMiseEnPage(page, `${operation} niveau 3 (indice)`);
      });
    }

    // Hasard figé à une valeur calculée avec le vrai générateur (e2e/hasard.js) : calcul avec retenue garanti.
    for (const [operation, type] of [['addition', 'regroupement'], ['soustraction', 'echange']]) {
      test(`${operation} avec retenue : barres et cubes animés, « Revoir », moins de 5 s`, async ({ page }) => {
        const { valeur, exercice } = hasardAvecRetenue(operation, type);
        await page.addInitScript((v) => {
          Math.random = () => v;
        }, valeur);
        await page.goto(`./operation/${operation}`);
        const bonne = await resultatAffiche(page);
        expect(bonne).toBe(exercice.resultat);
        const reponses = page.getByRole('group', { name: 'Réponses' }).getByRole('button');
        const textes = await reponses.allTextContents();
        await reponses.nth(textes.findIndex((t) => Number(t) !== bonne)).click();
        const scene = page.getByTestId('retenue');
        await expect(scene).toHaveAttribute('data-type', type);
        await verifierMiseEnPage(page, `${operation} avec retenue (animation)`);
        const durees = await scene.evaluate((s) =>
          [s, ...s.querySelectorAll('*')].flatMap((el) =>
            el.getAnimations().map((a) => a.effect.getComputedTiming().endTime),
          ),
        );
        expect(durees.length).toBeGreaterThan(0);
        expect(Math.max(...durees)).toBeLessThanOrEqual(5000);
        await page.getByRole('button', { name: 'Revoir' }).click();
        await expect(scene).toHaveAttribute('data-tour', '1');
        await page.getByRole('button', { name: 'Solution' }).click();
        // La solution remonte la scène : l'animation repart d'elle-même (compteur « Revoir » remis à zéro).
        await expect(page.getByTestId('retenue')).toHaveAttribute('data-tour', '0');
        const animations = await page
          .getByTestId('retenue')
          .evaluate((s) => [s, ...s.querySelectorAll('*')].flatMap((el) => el.getAnimations()).length);
        expect(animations).toBeGreaterThan(0);
        await verifierMiseEnPage(page, `${operation} avec retenue (solution)`);
      });
    }

    for (const operation of ['addition', 'soustraction', 'multiplication']) {
      test(`petite boutique ${operation} : carte, achat, correction et fin de série`, async ({ page }) => {
        // Partie reprise au dernier calcul, plateau déjà rempli (12 × 1 € + 50 €) : aucun toucher « Poser » répété.
        await injecterPartie(page, clePartie('boutique', operation), partiePlateauCharge(operation));
        await page.goto(`./operation/${operation}`);
        await page.getByRole('button', { name: /Petite boutique/ }).click();
        await expect(page.getByTestId('argent-pour-jouer')).toBeVisible();
        await expect(page.getByTestId('plateau').getByRole('button')).toHaveCount(PLATEAU_CHARGE.length);
        await verifierMiseEnPage(page, `boutique ${operation} (énoncé, plateau rempli)`);

        // Réponse à revoir (plateau avec beaucoup de pièces) : indice, puis solution.
        await page.getByRole('button', { name: 'Valider' }).click();
        await expect(page.getByRole('button', { name: 'Réessayer' })).toBeVisible();
        await verifierMiseEnPage(page, `boutique ${operation} (indice)`);
        // « Réessayer » : l'argent posé est retrouvé pour corriger.
        await page.getByRole('button', { name: 'Réessayer' }).click();
        await expect(page.getByTestId('plateau').getByRole('button')).toHaveCount(PLATEAU_CHARGE.length);
        await page.getByRole('button', { name: 'Valider' }).click();
        await page.getByRole('button', { name: 'Solution' }).click();
        await page.getByRole('button', { name: 'Suivant' }).click();
        await expect(page.getByRole('region', { name: 'Série terminée' })).toBeVisible();
        await verifierMiseEnPage(page, `boutique ${operation} (fin de série)`);
      });
    }

    test('le marché : étals, panier, montant posé, correction des prix et fin de série', async ({ page }) => {
      await page.addInitScript(() => localStorage.setItem('maths-en-jouant.niveaux', JSON.stringify({ addition: 3 })));
      await injecterPartie(page, clePartie('marche', 'fruits'), partieDernierCalcul('marche', 'fruits', 3));
      await page.goto('./operation/addition/marche');
      await expect(page.getByRole('region', { name: 'Étals' })).toBeVisible();
      await verifierMiseEnPage(page, 'marché (étals)');
      await page.getByTestId('etal-fruits').click();
      await expect(page.getByTestId('argent-pour-jouer')).toBeVisible();
      await expect(page.getByTestId('prix')).toHaveCount(3);
      await verifierMiseEnPage(page, 'marché (panier niv. 3)');

      const total = await montantBoutique(page);
      await page.getByRole('button', { name: 'Poser 1 €' }).click();
      await composerMontant(page, total);
      await expect(page.getByTestId('montant-pose')).toHaveText(`Tu donnes ${total + 1} €`);
      await verifierMiseEnPage(page, 'marché (plateau rempli)');
      await page.getByRole('button', { name: 'Valider' }).click();
      await expect(page.getByTestId('addition-prix')).toBeVisible();
      await verifierMiseEnPage(page, 'marché (indice)');
      await page.getByRole('button', { name: 'Solution' }).click();
      await expect(page.getByTestId('addition-prix')).toHaveAttribute('aria-label', new RegExp(`= ${total} €$`));
      await verifierMiseEnPage(page, 'marché (solution)');
      await page.getByRole('button', { name: 'Suivant' }).click();
      await expect(page.getByTestId('autocollant-gagne')).toBeVisible();
      await verifierMiseEnPage(page, 'marché (fin de série)');
    });

    test('rendre la monnaie : client, billet, monnaie posée, correction visuelle et fin de série', async ({ page }) => {
      await page.addInitScript(() => localStorage.setItem('maths-en-jouant.niveaux', JSON.stringify({ soustraction: 3 })));
      await injecterPartie(page, clePartie('monnaie', 'jouets'), partieDernierCalcul('monnaie', 'jouets', 3));
      await page.goto('./operation/soustraction/marche');
      await expect(page.getByRole('heading', { name: 'Rendre la monnaie' })).toBeVisible();
      await verifierMiseEnPage(page, 'monnaie (étals)');
      await page.getByTestId('etal-jouets').click();
      await expect(page.getByTestId('argent-pour-jouer')).toBeVisible();
      await expect(page.getByTestId('billet-donne')).toBeVisible();
      await verifierMiseEnPage(page, 'monnaie (achat niv. 3)');

      const billet = Number(await page.getByTestId('billet-donne').locator('.argent').getAttribute('data-valeur'));
      const total = Number((await page.getByTestId('total-achat').textContent()).match(/\d+/)[0]);
      const monnaie = billet - total;
      await page.getByRole('button', { name: 'Poser 1 €' }).click();
      await composerMontant(page, monnaie);
      await expect(page.getByTestId('montant-pose')).toHaveText(`Tu rends ${monnaie + 1} €`);
      await verifierMiseEnPage(page, 'monnaie (plateau rempli)');
      await page.getByRole('button', { name: 'Valider' }).click();
      await expect(page.getByTestId('monnaie-rendue')).toHaveAttribute('aria-label', `${billet} € − ${total} € = ?`);
      await verifierMiseEnPage(page, 'monnaie (indice)');
      await page.getByRole('button', { name: 'Solution' }).click();
      await expect(page.getByTestId('monnaie-exemple')).toBeVisible();
      await verifierMiseEnPage(page, 'monnaie (solution)');
      await page.getByRole('button', { name: 'Suivant' }).click();
      await expect(page.getByTestId('autocollant-gagne')).toBeVisible();
      await verifierMiseEnPage(page, 'monnaie (fin de série)');
    });

    for (const [operation, mode] of [
      ['multiplication', 'sachets'],
      ['division', 'partage'],
    ]) {
      test(`le panier (${mode}) niveau 3 : réserve pleine, objets posés, correction objets à l’appui et fin de série`, async ({ page }) => {
        await page.addInitScript((op) => localStorage.setItem('maths-en-jouant.niveaux', JSON.stringify({ [op]: 3 })), operation);
        await injecterPartie(page, clePartie('panier', mode), partieDernierCalcul('panier', mode, 3));
        await page.goto(`./operation/${operation}/panier`);
        await expect(page.getByTestId(`enonce-${mode}`)).toBeVisible();
        const reserve = page.getByRole('list', { name: 'Réserve' }).getByRole('button');
        const total = await reserve.count();
        expect(total).toBeGreaterThan(0);
        await verifierMiseEnPage(page, `panier ${mode} (réserve pleine niv. 3)`);

        const receveur = mode === 'sachets' ? 'Sachet 1' : 'Enfant 1';
        await reserve.nth(0).click();
        await reserve.nth(1).click();
        await expect(reserve.nth(0)).toHaveAttribute('aria-pressed', 'true');
        await page.getByRole('button', { name: receveur, exact: true }).click();
        await expect(reserve).toHaveCount(total - 2);
        await verifierMiseEnPage(page, `panier ${mode} (objets posés)`);

        // Bonne réponse mais manipulation inachevée : à revoir, correction illustrée.
        const groupes = mode === 'sachets' ? await page.getByTestId('sachet').count() : await page.getByTestId('personnage').count();
        const juste = mode === 'sachets' ? total : total / groupes;
        await boutonReponse(page, juste).click();
        await expect(page.getByTestId('correction-panier')).toBeVisible();
        await verifierMiseEnPage(page, `panier ${mode} (indice)`);
        await page.getByRole('button', { name: 'Solution' }).click();
        await expect(page.getByTestId('calcul-panier')).toContainText(`= ${juste}`);
        await verifierMiseEnPage(page, `panier ${mode} (solution)`);
        await page.getByRole('button', { name: 'Suivant' }).click();
        await expect(page.getByTestId('autocollant-gagne')).toBeVisible();
        await verifierMiseEnPage(page, `panier ${mode} (fin de série)`);
      });
    }

    for (const operation of ['addition', 'soustraction']) {
      test(`la grenouille (${operation}) niveau 3 : 21 graduations, indice, sauts jusqu’à l’arrivée et fin de série`, async ({ page }) => {
        await page.addInitScript((op) => localStorage.setItem('maths-en-jouant.niveaux', JSON.stringify({ [op]: 3 })), operation);
        const partie = partieDernierCalcul('grenouille', operation, 3);
        const exercice = partie.serie[partie.index];
        await injecterPartie(page, clePartie('grenouille', operation), partie);
        await page.goto(`./operation/${operation}/grenouille`);
        const ligne = page.getByRole('group', { name: 'Ligne des nombres' });
        await expect(ligne.getByRole('button')).toHaveCount(21);
        await verifierMiseEnPage(page, `grenouille ${operation} (énoncé niv. 3)`);

        // Graduation à revoir : pendant l'indice la grenouille saute déjà jusqu'à l'arrivée, écrite « ? » ;
        // la graduation touchée est marquée.
        const autre = exercice.fenetre[0] === exercice.resultat ? exercice.fenetre[1] : exercice.fenetre[0];
        await ligne.getByRole('button', { name: String(autre), exact: true }).click();
        const correction = page.getByTestId('correction-grenouille');
        await expect(correction).toHaveAttribute('data-fini', 'true', { timeout: 20_000 });
        await expect(correction.locator(`[data-valeur="${exercice.resultat}"]`)).toHaveText('?');
        await expect(correction.locator('[data-marque="choisie"]')).toHaveAttribute('data-valeur', String(autre));
        await verifierMiseEnPage(page, `grenouille ${operation} (indice)`);
        await page.getByRole('button', { name: 'Réessayer' }).click();

        // Graduation juste : chaque saut est joué (fin d'animation → saut suivant) jusqu'au résultat.
        await ligne.getByRole('button', { name: String(exercice.resultat), exact: true }).click();
        await expect(correction).toHaveAttribute('data-fini', 'true', { timeout: 20_000 });
        await expect(correction.getByTestId('grenouille')).toHaveAttribute('data-position', String(exercice.resultat));
        await expect(correction.getByTestId('arc')).toHaveCount(exercice.bonds + exercice.sauts);
        await verifierMiseEnPage(page, `grenouille ${operation} (sauts faits)`);
        await page.getByRole('button', { name: 'Suivant' }).click();
        await expect(page.getByTestId('autocollant-gagne')).toBeVisible();
        await verifierMiseEnPage(page, `grenouille ${operation} (fin de série)`);
      });
    }

    for (const operation of ['addition', 'soustraction']) {
      test(`la balance (${operation}) niveau 3 : plateaux de 20 objets au plus, boutons, indice et fin de série`, async ({ page }) => {
        await page.addInitScript((op) => localStorage.setItem('maths-en-jouant.niveaux', JSON.stringify({ [op]: 3 })), operation);
        // Plateau de droite le plus chargé possible (20 objets en addition), déjà posé (brouillon) et hors équilibre.
        const partie = partieBalanceChargee(operation, 3);
        const exercice = partie.serie[partie.index];
        await injecterPartie(page, clePartie('balance', operation), partie);
        await page.goto(`./operation/${operation}/balance`);
        const balance = page.getByTestId('balance');
        await expect(page.getByTestId('nombre-droite')).toHaveText(String(partie.brouillon));
        await expect(balance).toHaveAttribute('data-penche', partie.brouillon > exercice.fixe ? 'droite' : 'gauche');
        const plus = page.getByRole('button', { name: 'Ajouter un objet' });
        const moins = page.getByRole('button', { name: 'Retirer un objet' });
        if (operation === 'addition') await expect(plus).toBeDisabled();
        await verifierMiseEnPage(page, `balance ${operation} (énoncé niv. 3)`);

        // Vérifier sans équilibre : indice et illustration.
        await page.getByRole('button', { name: 'Vérifier' }).click();
        await expect(page.getByTestId('solution')).toHaveText(new RegExp(`\\? = ${exercice.fixe}$`));
        await verifierMiseEnPage(page, `balance ${operation} (indice)`);
        await page.getByRole('button', { name: 'Réessayer' }).click();

        // Équilibre : le plateau de droite porte autant que le plateau fixe.
        const nombre = page.getByTestId('nombre-droite');
        while (Number(await nombre.textContent()) > exercice.fixe) await moins.click();
        while (Number(await nombre.textContent()) < exercice.fixe) await plus.click();
        await expect(balance).toHaveAttribute('data-penche', 'equilibre');
        await page.getByRole('button', { name: 'Vérifier' }).click();
        await verifierMiseEnPage(page, `balance ${operation} (bravo)`);
        await page.getByRole('button', { name: 'Suivant' }).click();
        await expect(page.getByTestId('autocollant-gagne')).toBeVisible();
      });
    }

    test('petite boutique multiplication niveau 3 : panier de 6 à 9 articles lisible', async ({ page }) => {
      await page.addInitScript(() => {
        localStorage.setItem('maths-en-jouant.niveaux', JSON.stringify({ multiplication: 3 }));
      });
      await page.goto('./operation/multiplication/boutique');
      await expect(page.getByTestId('prix').first()).toBeVisible();
      expect(await page.getByTestId('prix').count()).toBeGreaterThanOrEqual(6);
      await verifierMiseEnPage(page, 'boutique multiplication niv. 3 (énoncé)');
      await composerMontant(page, await montantBoutique(page));
      await page.getByRole('button', { name: 'Valider' }).click();
      await expect(page.getByRole('button', { name: 'Suivant' })).toBeVisible();
    });

    for (const niveau of [1, 3]) {
      test(`petite boutique division niveau ${niveau} : partage le plus chargé, déjà distribué, lisible`, async ({ page }) => {
        await page.addInitScript((n) => {
          localStorage.setItem('maths-en-jouant.niveaux', JSON.stringify({ division: n }));
        }, niveau);
        // Partage au plus de parts du niveau, ouvert déjà distribué (brouillon) : mise en page la plus chargée, sans toucher.
        const partie = partiePartageLongDistribue(niveau);
        await injecterPartie(page, clePartie('boutique', 'division'), partie);
        await page.goto('./operation/division/boutique');
        await expect(page.getByTestId('partage')).toBeVisible();
        await expect(page.getByTestId('tas').getByRole('button')).toHaveCount(0);
        const recus = await page.getByTestId('recu').evaluateAll((rs) => rs.map((r) => r.querySelectorAll('.partage__recu > *').length));
        expect(recus.reduce((s, n) => s + n, 0)).toBe(partie.serie[0].parts.length);
        await verifierMiseEnPage(page, `boutique division niv. ${niveau} (partage le plus chargé)`);
      });

      test(`petite boutique division niveau ${niveau} : partage au toucher, correction et fin de série`, async ({ page }) => {
        await page.addInitScript((n) => {
          localStorage.setItem('maths-en-jouant.niveaux', JSON.stringify({ division: n }));
        }, niveau);
        // Dernier calcul de la série = partage au moins de parts du niveau : distribution complète en peu de touchers.
        await injecterPartie(page, clePartie('boutique', 'division'), partiePartageCourt(niveau));
        await page.goto('./operation/division');
        await page.getByRole('button', { name: /Petite boutique/ }).click();
        await expect(page.getByTestId('partage')).toBeVisible();
        await verifierMiseEnPage(page, `boutique division niv. ${niveau} (énoncé)`);

        // Partage complet au toucher : chaque enfant reçoit autant de parts.
        const { chacun, enfants } = await partageBoutique(page);
        await distribuerParts(page);
        await expect(page.getByTestId('tas').getByRole('button')).toHaveCount(0);
        const recus = await page.getByTestId('recu').evaluateAll((rs) => rs.map((r) => r.querySelectorAll('.partage__recu > *').length));
        expect(recus).toHaveLength(enfants);
        expect(new Set(recus).size).toBe(1);
        await verifierMiseEnPage(page, `boutique division niv. ${niveau} (partagé)`);
        // Une part donnée se reprend en touchant les parts reçues, puis se redonne.
        await page.getByRole('button', { name: 'Reprendre une part à l’enfant 1' }).click();
        await expect(page.getByTestId('tas').getByRole('button')).toHaveCount(1);
        await verifierMiseEnPage(page, `boutique division niv. ${niveau} (part reprise)`);
        await page.getByTestId('tas').getByRole('button').first().click();
        await page.getByRole('button', { name: 'Enfant 1', exact: true }).click();
        await expect(page.getByTestId('tas').getByRole('button')).toHaveCount(0);

        // Réponse à revoir : indice, solution.
        const textes = await page.getByRole('group', { name: 'Réponses' }).getByRole('button').allTextContents();
        await page.getByRole('group', { name: 'Réponses' }).getByRole('button').nth(textes.findIndex((t) => Number.parseInt(t, 10) !== chacun)).click();
        await expect(page.getByRole('button', { name: 'Réessayer' })).toBeVisible();
        await verifierMiseEnPage(page, `boutique division niv. ${niveau} (indice)`);
        await page.getByRole('button', { name: 'Solution' }).click();
        await expect(page.getByTestId('solution')).toHaveText(new RegExp(`= ${chacun}$`));
        await page.getByRole('button', { name: 'Suivant' }).click();
        await expect(page.getByRole('region', { name: 'Série terminée' })).toBeVisible();
        await verifierMiseEnPage(page, `boutique division niv. ${niveau} (fin de série)`);
      });
    }

    test('dizaines et unités : plateau plein (9 + 9), correction et fin de série', async ({ page }) => {
      // « Composer » s'ouvre plateau déjà plein (brouillon 9 + 9 : aucun toucher « Poser », story #242) ;
      // « Lire » est le dernier mode ouvert : sa partie, reprise au dernier calcul, finit la série en un toucher.
      await injecterParties(page, {
        [clePartie('dizaines', 'composer')]: partieDizainesPleine(),
        [clePartie('dizaines', 'lire')]: partieDernierCalcul('dizaines', 'lire'),
      });
      await page.goto('./');
      await page.getByRole('button', { name: /Dizaines et unités/ }).click();
      await expect(page.getByTestId('nombre-cible')).toBeVisible();
      await expect(page.getByRole('button', { name: 'Poser une barre' })).toBeDisabled();
      await expect(page.getByRole('button', { name: 'Poser un cube' })).toBeDisabled();
      await verifierMiseEnPage(page, 'dizaines (plateau plein)');
      await page.getByRole('button', { name: 'Valider' }).click();
      await expect(page.getByRole('button', { name: 'Réessayer' })).toBeVisible();
      await verifierMiseEnPage(page, 'dizaines (indice)');
      await page.getByRole('button', { name: 'Solution' }).click();
      await expect(page.getByTestId('assemblage')).toBeVisible();
      await verifierMiseEnPage(page, 'dizaines (solution)');
      await page.getByRole('button', { name: 'Suivant' }).click();

      for (const [mode, ecran] of [['Décomposer', 'décomposer'], ['Lire', 'lire']]) {
        await page.getByRole('button', { name: new RegExp(mode) }).click();
        await expect(page.getByTestId('enonce-dizaines')).toBeVisible();
        await verifierMiseEnPage(page, `dizaines (${ecran})`);
      }
      await expect(page.getByRole('list', { name: 'Calcul 5 sur 5' })).toBeVisible();
      await repondreDizaines(page);
      await expect(page.getByTestId('assemblage')).toBeVisible();
      await page.getByRole('button', { name: 'Suivant' }).click();
      await expect(page.getByRole('region', { name: 'Série terminée' })).toBeVisible();
      await expect(page.getByTestId('autocollant-gagne')).toBeVisible();
      await verifierMiseEnPage(page, 'dizaines (fin de série)');
    });

    test('mon album : 24 emplacements (couleur / silhouette), pas de défilement horizontal', async ({ page }) => {
      await page.addInitScript(() => {
        localStorage.setItem('maths-en-jouant.album', JSON.stringify({ soleil: 1, licorne: 2, couronne: 1 }));
      });
      await page.goto('./');
      await page.getByRole('button', { name: /Mon album/ }).click();
      await expect(page.getByRole('heading', { name: 'Mon album' })).toBeVisible();
      await expect(page.getByRole('listitem')).toHaveCount(24);
      await expect(page.locator('[data-etat=obtenu]')).toHaveCount(3);
      // Dessins SVG (pas d'émoji) : visibles et carrés, quelle que soit la police du système.
      const dessin = await page.locator('[data-testid=autocollant-licorne] svg[data-dessin=licorne]').boundingBox();
      expect(dessin.width).toBeGreaterThan(20);
      expect(Math.abs(dessin.width - dessin.height)).toBeLessThan(1);
      await verifierMiseEnPage(page, 'mon album');
    });

    test('présentation d’un jeu par Pilou, puis bouton pour la revoir', async ({ page }) => {
      await page.goto('./dizaines');
      await expect(page.getByTestId('presentation')).toBeVisible();
      await verifierMiseEnPage(page, 'dizaines (présentation)');
      await page.getByRole('button', { name: 'C’est parti !' }).click();
      await expect(page.getByRole('button', { name: /Présentation/ })).toBeVisible();
      await verifierMiseEnPage(page, 'dizaines (bouton Présentation)');
    });

    test('mes progrès : pas de défilement horizontal', async ({ page }) => {
      await page.goto('./progression');
      await expect(page.getByTestId('progres-addition')).toBeVisible();
      await verifierMiseEnPage(page, 'mes progrès');
    });

    test('espace parent : question puis tableau', async ({ page }) => {
      await page.goto('./parent');
      await expect(page.getByTestId('question-controle')).toBeVisible();
      await verifierMiseEnPage(page, 'parent (question)');
      await deverrouillerParent(page);
      await expect(page.getByTestId('parent-addition')).toBeVisible();
      // Jeu des dizaines : ligne en lecture seule (niveau et taux, sans case à cocher).
      await expect(page.getByTestId('parent-dizaines')).toBeVisible();
      await expect(page.getByTestId('parent-dizaines').getByRole('checkbox')).toHaveCount(0);
      await verifierMiseEnPage(page, 'parent (tableau)');
    });

    // Compte parent (story #255) : écrans de connexion et de création, puis compte connecté (API simulée).
    test('espace parent : compte (connexion, création) puis compte connecté', async ({ page }) => {
      let connecte = false;
      const json = (status, corps) => ({ status, contentType: 'application/json', body: JSON.stringify(corps) });
      await page.route('**/api/session', (route) => {
        const methode = route.request().method();
        if (methode === 'POST') connecte = true;
        if (methode === 'DELETE') connecte = false;
        if (methode === 'DELETE') return route.fulfill({ status: 204 });
        return route.fulfill(connecte ? json(200, { email: 'parent@exemple.fr' }) : json(401, {}));
      });
      await page.route('**/api/compte', (route) => route.fulfill(json(200, { message: 'neutre' })));
      await page.goto('./parent');
      await deverrouillerParent(page);
      await expect(page.getByTestId('compte-parent')).toHaveAttribute('data-mode', 'connexion');
      await verifierMiseEnPage(page, 'parent (connexion)');
      await page.getByRole('button', { name: 'Créer un compte' }).click();
      await page.getByLabel('E-mail').fill('parent@exemple.fr');
      await page.getByLabel('Mot de passe').fill('abcdefg');
      await page.getByRole('button', { name: 'Créer le compte' }).click();
      await expect(page.getByTestId('message-compte')).toBeVisible();
      await verifierMiseEnPage(page, 'parent (création du compte)');
      await page.getByLabel('Mot de passe').fill('abcdefgh');
      await page.getByRole('button', { name: 'Créer le compte' }).click();
      await page.getByRole('form', { name: 'Connexion' }).getByRole('button', { name: 'Se connecter' }).click();
      await expect(page.getByTestId('barre-compte')).toBeVisible();
      await expect(page.getByTestId('parent-addition')).toBeVisible();
      await verifierMiseEnPage(page, 'parent (compte connecté)');
      expect(await page.locator('a[href]').count()).toBe(0);
    });

    // Mot de passe oublié (story #282) : demande du lien, puis lien ouvert → nouveau mot de passe (API simulée).
    test('espace parent : mot de passe oublié (demande du lien, nouveau mot de passe)', async ({ page }) => {
      const json = (status, corps) => ({ status, contentType: 'application/json', body: JSON.stringify(corps) });
      await page.route('**/api/session', (route) => route.fulfill(json(401, {})));
      await page.route('**/api/compte/**', (route) => route.fulfill(json(200, { message: 'neutre' })));
      await page.goto('./parent');
      await deverrouillerParent(page);
      await page.getByRole('button', { name: 'Mot de passe oublié' }).click();
      await page.getByLabel('E-mail').fill('parent@exemple.fr');
      await page.getByRole('button', { name: 'Recevoir un lien' }).click();
      await expect(page.getByTestId('message-compte')).toBeVisible();
      await verifierMiseEnPage(page, 'parent (mot de passe oublié)');
      await page.goto(`./parent?reinitialisation=${'j'.repeat(43)}`);
      await deverrouillerParent(page);
      await expect(page.getByTestId('nouveau-mot-de-passe')).toBeVisible();
      await verifierMiseEnPage(page, 'parent (nouveau mot de passe)');
      await page.getByRole('form', { name: 'Nouveau mot de passe' }).getByLabel('Nouveau mot de passe').fill('abcdefgh');
      await page.getByRole('button', { name: 'Changer le mot de passe' }).click();
      await expect(page.getByTestId('compte-parent')).toHaveAttribute('data-mode', 'connexion');
      await expect(page).not.toHaveURL(/reinitialisation/);
      expect(await page.locator('a[href]').count()).toBe(0);
    });

    // Mes enfants (story #256) : liste, formulaire (surnom + avatars), confirmation, limite de 6 (API simulée).
    test('espace parent : mes enfants (liste, ajout, modification, suppression, limite)', async ({ page }) => {
      const json = (status, corps) => ({ status, contentType: 'application/json', body: JSON.stringify(corps) });
      let profils = Array.from({ length: 5 }, (_, i) => ({ id: `p${i}`, surnom: `Enfant numéro ${i + 1}`, avatarId: 'chat' }));
      await page.route('**/api/session', (route) => route.fulfill(json(200, { email: 'parent@exemple.fr' })));
      await page.route('**/api/profils**', (route) => {
        const requete = route.request();
        const id = /api\/profils\/([^/?]+)$/.exec(requete.url())?.[1];
        if (requete.method() === 'POST') {
          const profil = { id: `p${profils.length + 10}`, ...requete.postDataJSON() };
          profils = [...profils, profil];
          return route.fulfill(json(201, profil));
        }
        if (requete.method() === 'PATCH') {
          profils = profils.map((p) => (p.id === id ? { ...p, ...requete.postDataJSON() } : p));
          return route.fulfill(json(200, profils.find((p) => p.id === id)));
        }
        if (requete.method() === 'DELETE') {
          profils = profils.filter((p) => p.id !== id);
          return route.fulfill({ status: 204 });
        }
        if (id) return route.abort();
        return route.fulfill(json(200, { profils, max: 6 }));
      });
      await page.goto('./parent');
      await deverrouillerParent(page);
      await expect(page.getByTestId('mes-enfants')).toHaveAttribute('data-etat', 'pret');
      await expect(page.getByTestId('profil-enfant')).toHaveCount(5);
      // Sélecteur de profil (story #258) : un avatar par enfant, au-dessus du tableau de l'enfant suivi.
      await expect(page.getByTestId('choix-profil')).toHaveCount(5);
      await expect(page.getByTestId('choix-profil').first()).toHaveAttribute('aria-pressed', 'true');
      await verifierMiseEnPage(page, 'parent (mes enfants)');
      await page.getByTestId('choix-profil').nth(4).click();
      await expect(page.getByTestId('choix-profil').nth(4)).toHaveAttribute('aria-pressed', 'true');
      await verifierMiseEnPage(page, 'parent (autre enfant suivi)');
      await page.getByRole('button', { name: 'Ajouter un enfant' }).click();
      await expect(page.getByRole('group', { name: 'Avatar' }).getByRole('button')).toHaveCount(8);
      await verifierMiseEnPage(page, 'parent (nouveau profil)');
      await page.getByLabel('Surnom').fill('Lou');
      await page.getByRole('button', { name: 'Renard' }).click();
      await page.getByRole('button', { name: 'Enregistrer' }).click();
      await expect(page.getByTestId('profil-enfant')).toHaveCount(6);
      await expect(page.getByRole('button', { name: 'Ajouter un enfant' })).toBeDisabled();
      await expect(page.getByTestId('limite-profils')).toBeVisible();
      await verifierMiseEnPage(page, 'parent (6 profils)');
      await page.getByRole('button', { name: 'Modifier Lou' }).click();
      await verifierMiseEnPage(page, 'parent (modifier un profil)');
      await page.getByRole('button', { name: 'Annuler' }).click();
      await page.getByRole('button', { name: 'Supprimer Lou' }).click();
      await expect(page.getByRole('alertdialog')).toContainText('Supprimer Lou et toute sa progression ?');
      await verifierMiseEnPage(page, 'parent (confirmation de suppression)');
      await page.getByRole('button', { name: 'Oui, supprimer' }).click();
      await expect(page.getByTestId('profil-enfant')).toHaveCount(5);
      expect(await page.locator('a[href]').count()).toBe(0);
    });

    // Story #298 : anciens progrès d'un appareil d'avant les comptes (identifiant + clé gardés par l'appareil).
    test('espace parent : anciens progrès de cet appareil (choix, confirmation, rattachés)', async ({ page }) => {
      const json = (status, corps) => ({ status, contentType: 'application/json', body: JSON.stringify(corps) });
      const profils = [
        { id: 'p1', surnom: 'Enfant numéro 1', avatarId: 'chat' },
        { id: 'p2', surnom: 'Enfant numéro 2', avatarId: 'panda' },
      ];
      const envois = [];
      await page.addInitScript(() => {
        localStorage.setItem('maths-en-jouant.profil', '3f2b8c1e-5d4a-4b7c-9e1f-2a3b4c5d6e7f');
        localStorage.setItem('maths-en-jouant.cle-parent', 'ab'.repeat(32));
      });
      await page.route('**/api/session', (route) => route.fulfill(json(200, { email: 'parent@exemple.fr', compteId: 'c1' })));
      await page.route('**/api/profils**', (route) => {
        const requete = route.request();
        if (requete.url().endsWith('/rattachement')) {
          envois.push(requete.postDataJSON());
          return route.fulfill(json(200, { profilId: 'p2', bilan: { progressions: 1, albums: 0, reglages: 0 } }));
        }
        if (/api\/profils\/[^/]+\//.test(requete.url())) return route.abort();
        return route.fulfill(json(200, { profils, max: 6 }));
      });
      await page.goto('./parent');
      await deverrouillerParent(page);
      const bloc = page.getByTestId('anciens-progres');
      await expect(bloc).toHaveAttribute('data-etat', 'propose');
      await verifierMiseEnPage(page, 'parent (anciens progrès)');
      await bloc.getByRole('button', { name: 'Ajouter à Enfant numéro 2' }).click();
      await expect(bloc.getByRole('alertdialog')).toContainText('Ajouter ces anciens progrès à ceux de Enfant numéro 2 ?');
      await verifierMiseEnPage(page, 'parent (anciens progrès : confirmation)');
      await bloc.getByRole('button', { name: 'Oui, ajouter' }).click();
      await expect(bloc).toHaveAttribute('data-etat', 'rattaches');
      expect(envois).toEqual([{ ancienProfil: '3f2b8c1e-5d4a-4b7c-9e1f-2a3b4c5d6e7f', cle: 'ab'.repeat(32) }]);
      await verifierMiseEnPage(page, 'parent (anciens progrès ajoutés)');
    });

    // Story #322 : appareil sans clé : code de l'ancien profil à transmettre à l'exploitant, sans défilement horizontal.
    test('espace parent : anciens progrès sans clé (code à transmettre)', async ({ page }) => {
      const json = (status, corps) => ({ status, contentType: 'application/json', body: JSON.stringify(corps) });
      const envois = [];
      await page.addInitScript(() => {
        localStorage.setItem('maths-en-jouant.profil', '3f2b8c1e-5d4a-4b7c-9e1f-2a3b4c5d6e7f');
      });
      await page.route('**/api/session', (route) => route.fulfill(json(200, { email: 'parent@exemple.fr', compteId: 'c1' })));
      await page.route('**/api/profils**', (route) => {
        const requete = route.request();
        if (requete.url().endsWith('/rattachement')) envois.push(requete.url());
        if (/api\/profils\/[^/]+\//.test(requete.url())) return route.abort();
        return route.fulfill(json(200, { profils: [{ id: 'p1', surnom: 'Enfant numéro 1', avatarId: 'chat' }], max: 6 }));
      });
      await page.goto('./parent');
      await deverrouillerParent(page);
      const bloc = page.getByTestId('anciens-progres');
      await expect(bloc).toHaveAttribute('data-etat', 'sans-cle');
      await expect(bloc.getByTestId('code-ancien-profil')).toHaveText('3f2b8c1e-5d4a-4b7c-9e1f-2a3b4c5d6e7f');
      await verifierMiseEnPage(page, 'parent (anciens progrès sans clé)');
      await bloc.getByRole('button', { name: 'Code transmis' }).click();
      await expect(page.getByTestId('anciens-progres')).toHaveCount(0);
      expect(envois).toEqual([]);
    });

    // Story #328 : jeux faits sans profil (après une déconnexion), ajoutés par le parent au profil d'un enfant.
    test('espace parent : jeux faits sans profil sur cet appareil (choix, confirmation, ajoutés)', async ({ page }) => {
      const json = (status, corps) => ({ status, contentType: 'application/json', body: JSON.stringify(corps) });
      const profils = [
        { id: 'p1', surnom: 'Enfant numéro 1', avatarId: 'chat' },
        { id: 'p2', surnom: 'Enfant numéro 2', avatarId: 'panda' },
      ];
      await page.addInitScript(() => {
        if (sessionStorage.getItem('e2e.jeux-sans-profil')) return;
        sessionStorage.setItem('e2e.jeux-sans-profil', '1');
        localStorage.setItem('maths-en-jouant.migration-profils', 'p1');
        localStorage.setItem('maths-en-jouant.totaux', JSON.stringify({ addition: { bonnes: 4, exercices: 5 } }));
        localStorage.setItem('maths-en-jouant.album', JSON.stringify({ chat: 1 }));
      });
      await page.route('**/api/session', (route) => route.fulfill(json(200, { email: 'parent@exemple.fr', compteId: 'c1' })));
      await page.route('**/api/profils**', (route) => {
        const requete = route.request();
        if (/api\/profils\/[^/]+\//.test(requete.url())) return route.abort();
        return route.fulfill(json(200, { profils, max: 6 }));
      });
      await page.goto('./parent');
      await deverrouillerParent(page);
      const bloc = page.getByTestId('jeux-sans-profil');
      await expect(bloc).toHaveAttribute('data-etat', 'propose');
      await expect(bloc.getByTestId('resume-jeux-sans-profil')).toHaveText('5 calculs, 1 autocollant.');
      await verifierMiseEnPage(page, 'parent (jeux sans profil)');
      await bloc.getByRole('button', { name: 'Ajouter les jeux à Enfant numéro 2' }).click();
      await expect(bloc.getByRole('alertdialog')).toContainText('Ajouter ces jeux aux progrès de Enfant numéro 2 ?');
      await verifierMiseEnPage(page, 'parent (jeux sans profil : confirmation)');
      await bloc.getByRole('button', { name: 'Oui, ajouter' }).click();
      await expect(bloc).toHaveAttribute('data-etat', 'ajoutes');
      expect(await page.evaluate(() => localStorage.getItem('maths-en-jouant.totaux'))).toBeNull();
      expect(await page.evaluate(() => JSON.parse(localStorage.getItem('maths-en-jouant.totaux.p2')))).toEqual(
        expect.objectContaining({ addition: { bonnes: 4, exercices: 5 } }),
      );
      await verifierMiseEnPage(page, 'parent (jeux sans profil ajoutés)');
    });
  });
}
