// @vitest-environment node
// Gabarits d'appareils et lecture des captures des tests navigateur (story #242, e2e/appareils.e2e.js).
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { DESCRIPTEURS, GABARITS } from '../e2e/gabarits.js';
import { ECART_DESSIN, decouper, ecrirePng, lirePng, partDessinee } from '../e2e/png.js';

const DOSSIER_E2E = join(import.meta.dirname, '..', 'e2e');

// Image RGBA unie de `l` × `h` points, puis `dessiner(x, y)` → couleur [r, v, b] ou null (fond gardé).
function image(l, h, fond, dessiner = () => null) {
  const pixels = Buffer.alloc(l * h * 4);
  for (let y = 0; y < h; y += 1)
    for (let x = 0; x < l; x += 1) pixels.set([...(dessiner(x, y) ?? fond), 255], (y * l + x) * 4);
  return { largeur: l, hauteur: h, pixels };
}

describe('Gabarits d’appareils', () => {
  it('un téléphone et une tablette de chaque système, repris de Playwright', () => {
    expect(GABARITS.map((g) => g.nom)).toEqual(['iPhone', 'iPad', 'téléphone Android', 'tablette Android']);
    expect(Object.values(DESCRIPTEURS)).toEqual(GABARITS.map((g) => g.descripteur));
    for (const { nom, options } of GABARITS) {
      expect(Object.keys(options).sort(), nom).toEqual(['deviceScaleFactor', 'hasTouch', 'viewport']);
      expect(options.hasTouch, nom).toBe(true);
      expect(options.deviceScaleFactor, nom).toBeGreaterThanOrEqual(2); // écrans haute densité
    }
    const largeur = (nom) => GABARITS.find((g) => g.nom === nom).options.viewport.width;
    expect(largeur('iPhone')).toBeLessThan(500);
    expect(largeur('téléphone Android')).toBeLessThan(500);
    expect(largeur('iPad')).toBeGreaterThanOrEqual(700);
    expect(largeur('tablette Android')).toBeGreaterThanOrEqual(700);
  });

  it('les tests des gabarits couvrent illustrations, expressions, confettis et mouvement réduit dans chaque moteur', () => {
    const code = readFileSync(join(DOSSIER_E2E, 'appareils.e2e.js'), 'utf8');
    expect(code).toMatch(/for \(const gabarit of GABARITS\)/);
    expect(code).toMatch(/test\.use\(gabarit\.options\)/);
    for (const motif of [/partDessinee\(/, /'encourageante'/, /'contente'/, /celebration__confetti/, /reducedMotion: 'reduce'/, /\.tap\(\)/]) expect(code).toMatch(motif);
    expect(code).not.toMatch(/isMobile|userAgent|defaultBrowserType/);
  });
});

describe('Lecture des captures PNG', () => {
  it('relit une image écrite (RGBA) point par point', () => {
    const origine = image(7, 5, [250, 240, 230], (x, y) => (x === y ? [10, 20, 30] : null));
    const relue = lirePng(ecrirePng(origine));
    expect(relue.largeur).toBe(7);
    expect(relue.hauteur).toBe(5);
    expect(relue.pixels.equals(origine.pixels)).toBe(true);
  });

  it('refuse ce qui n’est pas un PNG', () => {
    expect(() => lirePng(Buffer.from('pas une image'))).toThrow(/PNG/);
  });

  it('image unie : rien de dessiné ; dessin net : sa part ; bord lissé ignoré', () => {
    expect(partDessinee(image(10, 10, [255, 255, 255]))).toBe(0);
    expect(partDessinee(image(10, 10, [255, 255, 255], (x) => (x < 3 ? [0, 0, 0] : null)))).toBeCloseTo(0.3);
    const pale = 255 - Math.floor(ECART_DESSIN / 3) + 1; // écart total < ECART_DESSIN
    expect(partDessinee(image(10, 10, [255, 255, 255], (x) => (x < 3 ? [pale, pale, pale] : null)))).toBe(0);
    expect(partDessinee({ largeur: 0, hauteur: 0, pixels: Buffer.alloc(0) })).toBe(0);
  });

  it('découpe un rectangle borné à l’image', () => {
    const img = image(6, 4, [0, 0, 0], (x, y) => [x, y, 0]);
    const morceau = decouper(img, { x: 4, y: 2, l: 5, h: 5 });
    expect([morceau.largeur, morceau.hauteur]).toEqual([2, 2]);
    expect([...morceau.pixels.subarray(0, 4)]).toEqual([4, 2, 0, 255]);
    expect(decouper(img, { x: 10, y: 0, l: 2, h: 2 }).largeur).toBe(0);
  });
});
