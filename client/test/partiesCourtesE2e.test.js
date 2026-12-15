// @vitest-environment node
// Parcours courts des tests navigateur (e2e/partiesCourtes.js) : parties acceptées telles quelles par l'application,
// et plus aucun délai allongé (`test.slow()`) dans les tests e2e.
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  clePartie,
  hasardGraine,
  partageCourt,
  partageDistribue,
  partageLong,
  partieDernierCalcul,
  partiePartageCourt,
  partiePartageLongDistribue,
} from '../e2e/partiesCourtes.js';
import { destinatairesValides, genererEnonceBoutique } from '../src/logique/boutique.js';
import { partieValide } from '../src/logique/parties.js';
import { TAILLE_SERIE } from '../../partage/niveaux.js';

const DOSSIER_E2E = join(import.meta.dirname, '..', 'e2e');
const relue = (partie, operation, niveau = 1) => partieValide(JSON.parse(JSON.stringify(partie)), { operation, niveau });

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
});
