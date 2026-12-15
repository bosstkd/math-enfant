// @vitest-environment node
// Jeu « Le panier » : générateur (sachets, partage construit depuis la réponse), manipulation au toucher,
// validation des sachets identiques et du partage équitable, correction expliquée.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { NOMS_DESSINS } from '../src/components/Dessin.jsx';
import { NIVEAUX } from '../src/logique/generateur.js';
import { expliquer } from '../src/logique/feedback.js';
import {
  NIVEAUX_PANIER,
  OBJETS_MAX,
  bornesReceveurs,
  OBJETS_PANIER,
  PERSONNAGES,
  clePartiePanier,
  deposer,
  etatInitial,
  etatPanierValide,
  genererEnoncePartage,
  genererEnonceSachets,
  genererSeriePanier,
  jeuPanier,
  partageEquitable,
  proposePanier,
  reponsePanier,
  reprendre,
  resteReserve,
  sachetsIdentiques,
  sachetsJustes,
  toucherObjet,
} from '../src/logique/panier.js';
import { partieValide } from '../src/logique/parties.js';

function hasard(graine) {
  let a = graine >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const dans = (v, [min, max]) => v >= min && v <= max;

describe('Jeux du panier', () => {
  it('proposé seulement en multiplication (sachets) et en division (partage)', () => {
    expect(proposePanier('multiplication')).toBe(true);
    expect(proposePanier('division')).toBe(true);
    expect(proposePanier('addition')).toBe(false);
    expect(proposePanier('soustraction')).toBe(false);
    expect(jeuPanier('multiplication').mode).toBe('sachets');
    expect(jeuPanier('division').mode).toBe('partage');
    expect(clePartiePanier('multiplication')).toBe('panier-sachets');
    expect(clePartiePanier('division')).toBe('panier-partage');
  });

  it('au moins 8 sortes d’objets, chacune illustrée par un dessin de l’application', () => {
    expect(new Set(OBJETS_PANIER.map((o) => o.id)).size).toBeGreaterThanOrEqual(8);
    expect(new Set(OBJETS_PANIER.map((o) => o.dessin)).size).toBe(OBJETS_PANIER.length);
    for (const o of OBJETS_PANIER) expect(NOMS_DESSINS, o.dessin).toContain(o.dessin);
    for (const v of [...PERSONNAGES, 'sachet', 'panier']) expect(NOMS_DESSINS).toContain(v);
  });

  it('les bornes suivent les paliers des tables du générateur ; les receveurs s’adaptent pour rester ≤ OBJETS_MAX', () => {
    for (const n of [1, 2, 3]) {
      const r = NIVEAUX_PANIER[n];
      // au moins le plus petit nombre de receveurs avec le plus grand K reste faisable au toucher
      expect(r.sachets[0] * r.parSachet[1]).toBeLessThanOrEqual(OBJETS_MAX);
      expect(r.personnages[0] * r.chacun[1]).toBeLessThanOrEqual(OBJETS_MAX);
      expect(r.personnages[1]).toBeLessThanOrEqual(PERSONNAGES.length);
      // Progression : les bornes ne baissent jamais d'un niveau à l'autre.
      if (n > 1) {
        const p = NIVEAUX_PANIER[n - 1];
        for (const cle of Object.keys(r)) expect(r[cle][1]).toBeGreaterThanOrEqual(p[cle][1]);
      }
      // K et la réponse de la division couvrent toute la table du générateur (paliers 1–5, 2–7, 6–10).
      const table = [NIVEAUX[n].multiplication(() => 0).a, NIVEAUX[n].multiplication(() => 0.9999).a];
      expect(r.parSachet).toEqual(table);
      expect(r.chacun).toEqual(table);
    }
  });

  it('bornesReceveurs : au plus ⌊OBJETS_MAX / K⌋ receveurs, jamais sous le minimum', () => {
    expect(bornesReceveurs([3, 5], 8)).toEqual([3, 5]);
    expect(bornesReceveurs([3, 5], 9)).toEqual([3, 4]);
    expect(bornesReceveurs([3, 5], 10)).toEqual([3, 4]);
    expect(bornesReceveurs([2, 3], 1)).toEqual([2, 3]);
  });

  it('niveau 3 : toute la table 6–10 est tirée, jamais plus de OBJETS_MAX objets à manipuler', () => {
    const al = hasard(42);
    const vusK = new Set();
    const vusChacun = new Set();
    for (let i = 0; i < 2000; i += 1) {
      const s = genererEnonceSachets(3, al);
      const p = genererEnoncePartage(3, al);
      vusK.add(s.parSachet);
      vusChacun.add(p.resultat);
      expect(s.total).toBeLessThanOrEqual(OBJETS_MAX);
      expect(p.total).toBeLessThanOrEqual(OBJETS_MAX);
      expect(s.sachets).toBeGreaterThanOrEqual(NIVEAUX_PANIER[3].sachets[0]);
      expect(p.personnages).toBeGreaterThanOrEqual(NIVEAUX_PANIER[3].personnages[0]);
    }
    expect([...vusK].sort((a, b) => a - b)).toEqual([6, 7, 8, 9, 10]);
    expect([...vusChacun].sort((a, b) => a - b)).toEqual([6, 7, 8, 9, 10]);
  });
});

describe('Mode sachets (multiplication)', () => {
  it.each([1, 2, 3])('niveau %i : N et K dans les bornes, total = N × K, 3 propositions dont la bonne', (niveau) => {
    const al = hasard(niveau);
    const r = NIVEAUX_PANIER[niveau];
    const sortes = new Set();
    for (let i = 0; i < 500; i += 1) {
      const e = genererEnonceSachets(niveau, al);
      sortes.add(e.objetPanier);
      expect(e).toMatchObject({ operation: 'multiplication', contexte: 'panier', mode: 'sachets' });
      expect(dans(e.sachets, r.sachets)).toBe(true);
      expect(dans(e.parSachet, r.parSachet)).toBe(true);
      expect(e.resultat).toBe(e.sachets * e.parSachet);
      expect(e.total).toBe(e.resultat);
      expect([e.a, e.b]).toEqual([e.sachets, e.parSachet]);
      expect(e.propositions).toHaveLength(3);
      expect(e.propositions.filter((p) => p === e.resultat)).toHaveLength(1);
    }
    expect(sortes.size).toBeGreaterThanOrEqual(8);
  });

  it('sachets justes : tous identiques et de K objets ; sinon la réponse est à revoir', () => {
    const e = { mode: 'sachets', sachets: 3, parSachet: 4, total: 12, resultat: 12 };
    expect(sachetsIdentiques([4, 4, 4])).toBe(true);
    expect(sachetsIdentiques([4, 5, 3])).toBe(false);
    expect(sachetsIdentiques([])).toBe(false);
    expect(sachetsJustes([4, 4, 4], e)).toBe(true);
    expect(sachetsJustes([4, 5, 3], e)).toBe(false); // même total, sachets différents
    expect(sachetsJustes([3, 3, 3], e)).toBe(false); // identiques mais pas K
    expect(sachetsJustes([4, 4], e)).toBe(false);
    expect(reponsePanier(e, [4, 4, 4], 12)).toBe(12);
    expect(reponsePanier(e, [4, 4, 4], 11)).toBe(11); // total choisi inexact
    expect(reponsePanier(e, [4, 5, 3], 12)).toBeNull(); // sachets différents : à revoir malgré le bon total
    expect(reponsePanier(e, [0, 0, 0], 12)).toBeNull();
  });
});

describe('Mode partage (division)', () => {
  it('1 000 tirages par niveau : total = réponse × personnages, la division tombe toujours juste', () => {
    for (const niveau of [1, 2, 3]) {
      const al = hasard(100 + niveau);
      const r = NIVEAUX_PANIER[niveau];
      for (let i = 0; i < 1000; i += 1) {
        const e = genererEnoncePartage(niveau, al);
        expect(e).toMatchObject({ operation: 'division', contexte: 'panier', mode: 'partage' });
        expect(e.total).toBe(e.resultat * e.personnages);
        expect(e.total % e.personnages).toBe(0);
        expect(e.total / e.personnages).toBe(e.resultat);
        expect([e.a, e.b]).toEqual([e.total, e.personnages]);
        expect(dans(e.personnages, r.personnages)).toBe(true);
        expect(dans(e.resultat, r.chacun)).toBe(true);
        expect(e.visages).toHaveLength(e.personnages);
        expect(new Set(e.visages).size).toBe(e.personnages);
        expect(e.propositions.filter((p) => p === e.resultat)).toHaveLength(1);
      }
    }
  });

  it('partage équitable : tout donné, chacun autant', () => {
    const e = { mode: 'partage', personnages: 3, total: 12, resultat: 4 };
    expect(partageEquitable([4, 4, 4], e)).toBe(true);
    expect(partageEquitable([3, 3, 3], e)).toBe(false); // il reste des objets
    expect(partageEquitable([5, 4, 3], e)).toBe(false);
    expect(reponsePanier(e, [4, 4, 4], 4)).toBe(4);
    expect(reponsePanier(e, [5, 4, 3], 4)).toBeNull();
  });
});

describe('Séries', () => {
  it.each(['multiplication', 'division'])('%s : 5 énoncés distincts, acceptés par partieValide (reprise)', (op) => {
    for (const niveau of [1, 2, 3]) {
      const serie = genererSeriePanier(op, niveau, hasard(niveau));
      expect(serie).toHaveLength(5);
      expect(new Set(serie.map((e) => e.enonce)).size).toBe(5);
      const partie = { niveau, serie, index: 2, premiers: [true, false], brouillon: { contenus: [], choisis: 0 } };
      expect(partieValide(JSON.parse(JSON.stringify(partie)), { operation: op, niveau })).not.toBeNull();
    }
  });

  it('opération sans panier : erreur', () => {
    expect(() => genererSeriePanier('addition', 1)).toThrow();
  });
});

describe('Manipulation au toucher', () => {
  const e = { mode: 'sachets', sachets: 2, parSachet: 3, total: 6, resultat: 6 };

  it('toucher des objets les prend, toucher un sachet les y pose, toucher le contenu en reprend un', () => {
    let etat = etatInitial(e);
    expect(etat).toEqual({ contenus: [0, 0], choisis: 0 });
    expect(deposer(etat, 0)).toBe(etat); // rien de pris : rien ne change
    etat = toucherObjet(etat, e, 0);
    etat = toucherObjet(etat, e, 1);
    etat = toucherObjet(etat, e, 2);
    expect(etat.choisis).toBe(3);
    etat = toucherObjet(etat, e, 0); // objet déjà pris : reposé
    expect(etat.choisis).toBe(2);
    etat = deposer(etat, 1);
    expect(etat).toEqual({ contenus: [0, 2], choisis: 0 });
    expect(resteReserve(etat, e)).toBe(4);
    etat = reprendre(etat, 1);
    expect(etat).toEqual({ contenus: [0, 1], choisis: 0 });
    expect(reprendre(etat, 0)).toBe(etat); // sachet vide
  });

  it('jamais plus d’objets pris que la réserve n’en contient', () => {
    let etat = { contenus: [3, 2], choisis: 0 };
    etat = toucherObjet(etat, e, 0);
    etat = toucherObjet(etat, e, 1);
    expect(etat.choisis).toBe(1);
  });

  it('état relu illisible ou incohérent : état de départ', () => {
    expect(etatPanierValide(null, e)).toEqual(etatInitial(e));
    expect(etatPanierValide({ contenus: [1], choisis: 0 }, e)).toEqual(etatInitial(e));
    expect(etatPanierValide({ contenus: [5, 5], choisis: 0 }, e)).toEqual(etatInitial(e));
    expect(etatPanierValide({ contenus: [1, 1], choisis: 9 }, e)).toEqual(etatInitial(e));
    expect(etatPanierValide({ contenus: [1, -1], choisis: 0 }, e)).toEqual(etatInitial(e));
    const ok = { contenus: [3, 1], choisis: 2 };
    expect(etatPanierValide(ok, e)).toBe(ok);
  });
});

describe('Correction expliquée', () => {
  it('sachets : calcul écrit, l’indice ne donne pas le résultat', () => {
    for (let g = 1; g <= 300; g += 1) {
      const e = genererEnonceSachets(1 + (g % 3), hasard(g));
      const x = expliquer(e);
      expect(x.panier).toBe(true);
      expect(x.solution).toBe(`${e.sachets} × ${e.parSachet} = ${e.resultat}`);
      expect(x.question).toBe(`${e.sachets} × ${e.parSachet} = ?`);
      expect(x.indice).not.toMatch(new RegExp(`\\b${e.resultat}\\b`));
      expect(x.phrase).toContain(String(e.resultat));
    }
  });

  it('partage : calcul écrit, l’indice ne contient aucun nombre', () => {
    for (let g = 1; g <= 300; g += 1) {
      const e = genererEnoncePartage(1 + (g % 3), hasard(g));
      const x = expliquer(e);
      expect(x.panier).toBe(true);
      expect(x.solution).toBe(`${e.total} ÷ ${e.personnages} = ${e.resultat}`);
      expect(x.indice).not.toMatch(/\d/);
    }
  });

  it('aucune minuterie dans le jeu', () => {
    for (const f of ['../src/logique/panier.js', '../src/pages/Panier.jsx', '../src/components/Panier.jsx']) {
      expect(readFileSync(new URL(f, import.meta.url), 'utf8')).not.toMatch(/setTimeout|setInterval/);
    }
  });
});
