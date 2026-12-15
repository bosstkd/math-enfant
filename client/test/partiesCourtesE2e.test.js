// @vitest-environment node
// Parcours courts des tests navigateur (e2e/partiesCourtes.js) : parties acceptées telles quelles par l'application,
// et plus aucun délai allongé (`test.slow()`) dans les tests e2e.
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  PLATEAU_CHARGE,
  partieBalanceChargee,
  clePartie,
  hasardGraine,
  partageCourt,
  partageDistribue,
  partageLong,
  partieDernierCalcul,
  partiePartageCourt,
  partiePartageLongDistribue,
  partiePlateauCharge,
  PLATEAU_DIZAINES_PLEIN,
  partieDizainesPleine,
} from '../e2e/partiesCourtes.js';
import { MAX_PAR_SORTE, plateauDizainesValide, valeurAssemblage } from '../src/logique/dizaines.js';
import { destinatairesValides, genererEnonceBoutique, plateauValide } from '../src/logique/boutique.js';
import { partieValide } from '../src/logique/parties.js';
import { OBJETS_MAX, enEquilibre, genererEnonceBalance, quantiteValide } from '../src/logique/balance.js';
import { TAILLE_SERIE } from '../../partage/niveaux.js';

const DOSSIER_E2E = join(import.meta.dirname, '..', 'e2e');
const relue = (partie, operation, niveau = 1) => partieValide(JSON.parse(JSON.stringify(partie)), { operation, niveau });

// Boucles `for (let i = 0; i < N; …)` du code : N tours et nombre de `.click(` du corps (instruction seule ou bloc).
function touchersEnBoucle(code) {
  const boucles = [];
  for (const m of code.matchAll(/for \(let \w+ = 0; \w+ < (\d+);[^)]*\)\s*/g)) {
    const debut = m.index + m[0].length;
    let fin = code.indexOf(';', debut);
    if (code[debut] === '{') {
      let profondeur = 0;
      for (fin = debut; fin < code.length; fin += 1) {
        if (code[fin] === '{') profondeur += 1;
        if (code[fin] === '}' && --profondeur === 0) break;
      }
    }
    const touchers = (code.slice(debut, fin + 1).match(/\.click\(/g) ?? []).length;
    if (touchers > 0) boucles.push({ tours: Number(m[1]), touchers });
  }
  return boucles;
}

describe('Parties courtes des tests navigateur', () => {
  it('hasard reproductible dans [0, 1[', () => {
    const [a, b] = [hasardGraine(7), hasardGraine(7)];
    const valeurs = Array.from({ length: 50 }, () => a());
    expect(Array.from({ length: 50 }, () => b())).toEqual(valeurs);
    expect(valeurs.every((v) => v >= 0 && v < 1)).toBe(true);
  });

  it('clés identiques à celles des pages (memoriser)', () => {
    expect(clePartie('calcul', 'addition')).toBe('calcul-addition');
    expect(clePartie('boutique', 'division')).toBe('boutique-division');
    expect(clePartie('dizaines', 'lire')).toBe('dizaines-lire');
    expect(clePartie('marche', 'fruits')).toBe('marche-fruits');
    expect(clePartie('monnaie', 'jouets')).toBe('monnaie-jouets');
    expect(clePartie('panier', 'sachets')).toBe('panier-sachets');
    expect(clePartie('panier', 'partage')).toBe('panier-partage');
    expect(clePartie('grenouille', 'addition')).toBe('grenouille-addition');
    expect(clePartie('grenouille', 'soustraction')).toBe('grenouille-soustraction');
    expect(clePartie('balance', 'addition')).toBe('balance-addition');
    expect(clePartie('balance', 'soustraction')).toBe('balance-soustraction');
  });

  it.each([
    ['calcul', 'addition', 'addition'],
    ['calcul', 'division', 'division'],
    ['boutique', 'soustraction', 'soustraction'],
    ['boutique', 'multiplication', 'multiplication'],
    ['dizaines', 'lire', 'dizaines'],
    ['marche', 'jouets', 'addition'],
    ['monnaie', 'boulangerie', 'soustraction'],
    ['panier', 'sachets', 'multiplication'],
    ['panier', 'partage', 'division'],
    ['grenouille', 'addition', 'addition'],
    ['grenouille', 'soustraction', 'soustraction'],
    ['balance', 'addition', 'addition'],
    ['balance', 'soustraction', 'soustraction'],
  ])('%s %s : reprise au dernier calcul, acceptée par partieValide', (jeu, cible, operation) => {
    const partie = partieDernierCalcul(jeu, cible, 1, hasardGraine(3));
    const r = relue(partie, operation);
    expect(r).not.toBeNull();
    expect(r.index).toBe(TAILLE_SERIE - 1);
    expect(r.premiers).toHaveLength(TAILLE_SERIE - 1);
    expect(relue(partie, operation, 2)).toBeNull(); // niveau différent : ignorée
  });

  it.each([1, 2, 3])('niveau %i : partage le plus court (≤ 6 parts) et le plus long, au vrai générateur', (niveau) => {
    const court = partageCourt(niveau);
    const long = partageLong(niveau);
    expect(court.parts.length).toBeLessThanOrEqual(6);
    expect(court.parts.length).toBeLessThan(long.parts.length);
    // énoncés réellement produits par le générateur (graine retrouvée)
    const produits = Array.from({ length: 200 }, (_, i) => genererEnonceBoutique('division', niveau, hasardGraine(i + 1)).enonce);
    expect(produits).toContain(court.enonce);
    expect(produits).toContain(long.enonce);
  });

  it('partie de partage courte : reprise au calcul voulu ; longue : brouillon entièrement distribué', () => {
    const courte = relue(partiePartageCourt(1), 'division');
    expect(courte.index).toBe(4);
    expect(courte.serie[4].parts).toEqual(partageCourt(1).parts);
    const longue = relue(partiePartageLongDistribue(3), 'division', 3);
    const exercice = longue.serie[0];
    expect(longue.index).toBe(0);
    expect(destinatairesValides(longue.brouillon, exercice)).toBe(longue.brouillon);
    expect(longue.brouillon.every((d) => d !== null)).toBe(true);
    expect(partageDistribue(exercice)).toEqual(longue.brouillon);
  });

  it('aucun test e2e ne rallonge ses délais (test.slow / setTimeout) : parcours courts à la place', () => {
    const fichiers = readdirSync(DOSSIER_E2E).filter((f) => f.endsWith('.js'));
    expect(fichiers.length).toBeGreaterThan(0);
    for (const f of fichiers) {
      const code = readFileSync(join(DOSSIER_E2E, f), 'utf8').replace(/\/\/.*$/gm, '');
      expect(code, f).not.toMatch(/test\.slow\s*\(|setTimeout\s*\(|\.setTimeout\s*\(/);
    }
  });

  // Story #243 : les tests boutique de la mise en page posaient 13 pièces au toucher ; sous WebKit (rendu logiciel)
  // avec tous les cœurs occupés, ils frôlaient le délai de 30 s (27,5 s relevés) et échouaient par intermittence.
  it.each(['addition', 'soustraction', 'multiplication'])(
    'boutique %s : partie au dernier calcul, plateau déjà rempli (brouillon valide, réponse à revoir)',
    (operation) => {
      for (let graine = 1; graine <= 200; graine += 1) {
        const partie = relue(partiePlateauCharge(operation, 1, hasardGraine(graine)), operation);
        expect(partie.index).toBe(TAILLE_SERIE - 1);
        expect(plateauValide(partie.brouillon)).toEqual(PLATEAU_CHARGE);
        const somme = partie.brouillon.reduce((s, v) => s + v, 0);
        expect(somme).not.toBe(partie.serie[partie.index].resultat);
      }
    },
  );

  it('aucune boucle de touchers répétés (plus de 3) dans la mise en page : brouillon injecté à la place', () => {
    const code = readFileSync(join(DOSSIER_E2E, 'miseEnPage.e2e.js'), 'utf8');
    const boucles = touchersEnBoucle(code);
    for (const { tours, touchers } of boucles) expect(tours * touchers, `${tours} tours × ${touchers} touchers`).toBeLessThanOrEqual(3);
    expect(code).toMatch(/partiePlateauCharge\(operation\)/);
    expect(code).toMatch(/partieDizainesPleine\(\)/);
  });

  // Story #242 : l'ancien contrôle ne voyait que les boucles sans accolades ; « dizaines et unités » touchait 18 fois
  // « Poser » dans une boucle entre accolades (9 tours × 2) et dépassait son délai sous WebKit chargé.
  it('détecteur de boucles : avec ou sans accolades, touchers multipliés par les tours', () => {
    const ancien = `for (let i = 0; i < 9; i++) {\n  await a.click();\n  await b.click();\n}`;
    expect(touchersEnBoucle(ancien)).toEqual([{ tours: 9, touchers: 2 }]);
    expect(touchersEnBoucle('for (let k = 0; k < 3; k++) await page.getByRole(x).click();')).toEqual([{ tours: 3, touchers: 1 }]);
    expect(touchersEnBoucle('for (const x of liste) { await x.click(); }')).toEqual([]);
  });

  it('dizaines « Composer » : plateau plein (9 + 9) accepté, jamais la bonne réponse au niveau 1', () => {
    expect(PLATEAU_DIZAINES_PLEIN).toEqual({ dizaines: MAX_PAR_SORTE, unites: MAX_PAR_SORTE });
    for (let graine = 1; graine <= 200; graine += 1) {
      const partie = partieDizainesPleine(1, hasardGraine(graine));
      const r = relue(partie, 'dizaines');
      expect(r).not.toBeNull();
      expect(r.index).toBe(0);
      expect(r.serie.every((e) => e.mode === 'composer')).toBe(true);
      expect(plateauDizainesValide(r.brouillon)).toEqual(PLATEAU_DIZAINES_PLEIN);
      expect(r.serie[0].resultat).not.toBe(valeurAssemblage(PLATEAU_DIZAINES_PLEIN));
    }
  });

  // Story #243 : la balance niveau 3 tirée au hasard pouvait avoir son équilibre à 20 objets, la quantité même du
  // plateau rempli par le test (« Vérifier sans équilibre » recevait alors une bonne réponse).
  it.each(['addition', 'soustraction'])('balance %s niveau 3 : plateau chargé (brouillon valide) jamais en équilibre, vrai énoncé', (operation) => {
    for (let graine = 1; graine <= 300; graine += 1) {
      const partie = relue(partieBalanceChargee(operation, 3, hasardGraine(graine)), operation, 3);
      const exercice = partie.serie[partie.index];
      expect(partie.index).toBe(TAILLE_SERIE - 1);
      expect(quantiteValide(partie.brouillon, exercice)).toBe(partie.brouillon);
      expect(partie.brouillon).toBe(operation === 'addition' ? OBJETS_MAX : exercice.depart);
      expect(enEquilibre(exercice, partie.brouillon)).toBe(false);
    }
    const produits = Array.from({ length: 500 }, (_, i) => genererEnonceBalance(operation, 3, hasardGraine(i + 1)).enonce);
    expect(produits).toContain(partieBalanceChargee(operation).serie[TAILLE_SERIE - 1].enonce);
  });
});
