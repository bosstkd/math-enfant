// Gabarits d'appareils (story #242) : illustrations, expressions de Pilou et confettis contrôlés aux tailles et
// densités de pixels d'un iPhone, d'un iPad, d'un téléphone et d'une tablette Android (e2e/gabarits.js), dans
// chacun des trois moteurs. Substitut automatique de la recette sur appareils réels, qui reste à faire
// (docs/preuves/illustrations-recette.md, docs/preuves/sons-recette.md) : jamais un résultat de recette.
import { expect, test } from '@playwright/test';
import { IDS_AUTOCOLLANTS } from '../../partage/referentiel.js';
import { GABARITS } from './gabarits.js';
import { decouper, lirePng, partDessinee } from './png.js';
import { resultatAffiche, simulerApi } from './outils.js';

// Part minimale de points dessinés dans la capture d'une illustration (le reste = fond).
export const PART_DESSINEE_MIN = 0.02;

// Écrans illustrés : carte d'aventure (mondes), album (autocollants obtenus et silhouettes), jeu des dizaines
// (barres, cubes, icônes des modes), exercice (Pilou, étoiles), petite boutique (articles, pièces, billets).
const ECRANS = [
  ['carte d’aventure', './', (page) => page.locator('[data-monde]').first()],
  ['album', './album', (page) => page.getByRole('heading', { name: 'Mon album' })],
  ['dizaines et unités', './dizaines', (page) => page.getByTestId('enonce-dizaines')],
  ['exercice', './operation/addition', (page) => page.getByRole('group', { name: 'Réponses' })],
  ['petite boutique', './operation/addition/boutique', (page) => page.getByRole('group', { name: 'Porte-monnaie' })],
];

// Illustrations visibles du contenu (une par dessin différent) : SVG de premier niveau et images, avec leur boîte.
const ILLUSTRATIONS = 'main svg:not(svg svg):not(.celebration), main img';
async function illustrations(page) {
  return page.locator(ILLUSTRATIONS).evaluateAll((elements) => {
    const vus = new Set();
    return elements
      .map((e) => {
        const r = e.getBoundingClientRect();
        const cle = e.tagName === 'IMG' ? e.getAttribute('src') : e.outerHTML;
        return {
          cle,
          boite: { x: r.left + window.scrollX, y: r.top + window.scrollY, l: r.width, h: r.height },
          visible: e.getClientRects().length > 0 && r.width > 0 && r.height > 0,
          chargee: e.tagName !== 'IMG' || (e.complete && e.naturalWidth > 0),
          nom: e.getAttribute('data-dessin') ?? e.getAttribute('aria-label') ?? e.getAttribute('class') ?? e.tagName,
        };
      })
      .filter((x) => x.visible && !vus.has(x.cle) && vus.add(x.cle));
  });
}

// Le cadre de l'espace enfant défile seul (story #235) : pour UNE capture de tout l'écran, le cadre est déplié
// (hauteur libre, sans défilement) le temps de la mesure ; les illustrations gardent leur taille.
const CADRE_DEPLIE = '.espace-enfant { height: auto !important; } .espace-enfant__contenu { overflow: visible !important; }';

for (const gabarit of GABARITS) {
  test.describe(`gabarit ${gabarit.nom} (${gabarit.descripteur})`, () => {
    test.use(gabarit.options);

    test.beforeEach(async ({ page }) => {
      await simulerApi(page);
      await page.addInitScript((ids) => {
        // Album à moitié rempli (autocollants obtenus et silhouettes), présentations déjà vues (écran du jeu dessiné).
        localStorage.setItem('maths-en-jouant.album', JSON.stringify(Object.fromEntries(ids.filter((_, i) => i % 2 === 0).map((id) => [id, 1]))));
        localStorage.setItem('maths-en-jouant.presentations', JSON.stringify({ boutique: true, dizaines: true }));
      }, IDS_AUTOCOLLANTS);
    });

    // Un test par écran : chacun reste court (quelques secondes), même sous WebKit avec tous les cœurs occupés.
    for (const [ecran, chemin, repere] of ECRANS) {
      test(`${ecran} : illustrations dessinées à la densité de l’écran, sans débordement`, async ({ page }) => {
        const { width: largeurFenetre } = page.viewportSize();
        const densite = gabarit.options.deviceScaleFactor;
        await page.goto(chemin);
        await expect(repere(page)).toBeVisible();
        await page.addStyleTag({ content: CADRE_DEPLIE });
        const liste = await illustrations(page);
        expect(liste.length, 'illustrations').toBeGreaterThan(0);
        // Une capture de l'écran, en pixels physiques (densité de l'appareil), découpée ensuite par illustration.
        const capture = lirePng(await page.screenshot({ fullPage: true, animations: 'disabled' }));
        const echelle = capture.largeur / (await page.evaluate(() => document.documentElement.scrollWidth));
        expect(Math.abs(echelle - densite), 'rendu à la densité de l’écran').toBeLessThan(0.05);
        for (const { nom, boite, chargee } of liste) {
          expect(chargee, `${nom} : image chargée`).toBe(true);
          const dessin = decouper(capture, { x: boite.x * echelle, y: boite.y * echelle, l: boite.l * echelle, h: boite.h * echelle });
          expect(partDessinee(dessin), `${nom} : dessin visible`).toBeGreaterThanOrEqual(PART_DESSINEE_MIN);
          expect(boite.x, `${nom} : bord gauche`).toBeGreaterThanOrEqual(-1);
          expect(boite.x + boite.l, `${nom} : bord droit`).toBeLessThanOrEqual(largeurFenetre + 1);
        }
      });
    }

    test('expressions de Pilou et confettis : courts, sur Pilou, jamais bloquants', async ({ page }) => {
      await page.goto('./operation/addition');
      const pilou = page.getByTestId('mascotte');
      await expect(pilou).toHaveAttribute('data-expression', 'curieuse');
      const bonne = await resultatAffiche(page);
      const reponses = page.getByRole('group', { name: 'Réponses' }).getByRole('button');
      const textes = await reponses.allTextContents();
      // Réponse à revoir : Pilou encourageant, aucun confetti.
      await reponses.nth(textes.findIndex((t) => Number(t) !== bonne)).tap();
      await expect(pilou).toHaveAttribute('data-expression', 'encourageante');
      await expect(page.getByTestId('celebration')).toHaveCount(0);
      await page.getByRole('button', { name: 'Réessayer' }).tap();
      // Bonne réponse : Pilou content sous les confettis.
      await page.getByRole('group', { name: 'Réponses' }).getByRole('button', { name: String(bonne), exact: true }).tap();
      await expect(pilou).toHaveAttribute('data-expression', 'contente');
      const fete = page.getByTestId('celebration');
      await expect(fete).toBeVisible();
      const mesure = await fete.evaluate((calque) => {
        const scene = calque.closest('.mascotte__scene').getBoundingClientRect();
        const r = calque.getBoundingClientRect();
        const fins = [...calque.querySelectorAll('.celebration__confetti')].flatMap((c) => c.getAnimations().map((a) => a.effect.getComputedTiming().endTime));
        return { dedans: r.left >= scene.left - 1 && r.right <= scene.right + 1 && r.top >= scene.top - 1 && r.bottom <= scene.bottom + 1, pointeur: getComputedStyle(calque).pointerEvents, fins };
      });
      expect(mesure.dedans, 'confettis tenus dans la scène de Pilou').toBe(true);
      expect(mesure.pointeur).toBe('none');
      expect(mesure.fins.length, 'confettis animés').toBeGreaterThan(0);
      expect(Math.max(...mesure.fins), 'fête < 2 s').toBeLessThan(2000);
      // « Suivant » touché aussitôt, à travers les confettis : rien à attendre.
      await page.getByRole('button', { name: 'Suivant' }).tap();
      await expect(pilou).toHaveAttribute('data-expression', 'curieuse');
      // Toucher Pilou : il salue.
      await page.getByRole('img', { name: 'Pilou, la mascotte hibou' }).tap();
      await expect(pilou).toHaveClass(/mascotte--coucou/);
    });

    test('réduire les animations : Pilou change d’expression sans bouger, aucun confetti', async ({ page }) => {
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await page.goto('./operation/addition');
      const bonne = await resultatAffiche(page);
      await page.getByRole('group', { name: 'Réponses' }).getByRole('button', { name: String(bonne), exact: true }).tap();
      await expect(page.getByTestId('mascotte')).toHaveAttribute('data-expression', 'contente');
      await expect(page.getByTestId('celebration')).toHaveCount(0);
      expect(await page.evaluate(() => document.getAnimations().filter((a) => a.playState !== 'finished').length)).toBe(0);
    });
  });
}
