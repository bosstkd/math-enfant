import { readdirSync, readFileSync } from 'node:fs';
import { profilDepuisCle } from '../../partage/profil.js';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { creerApp } from '../src/app.js';
import { demarrerApi } from './session.js';
import * as regleCommune from '../../partage/niveaux.js';
import { bilanSerie as clientBilan, compacterEnvois } from '../../client/src/logique/progression.js';
import {
  COLLECTION,
  creerDepotMemoire,
  creerDepotMongo,
  etapeNiveau,
  niveauRetenu,
  niveauxParOperation,
  progressionParOperation,
  dateSerie,
  serieValide,
} from '../src/progression.js';

// Profils dérivés de leur clé (partage/profil.js) : seule cette clé peut réserver le profil.
const PROFIL = profilDepuisCle('c'.repeat(64));
const AUTRE_CLE = 'f'.repeat(64);
const AUTRE = profilDepuisCle(AUTRE_CLE);
const DEFAUT = { addition: 1, soustraction: 1, multiplication: 1, division: 1, dizaines: 1 };
const SANS_SERIE = { addition: null, soustraction: null, multiplication: null, division: null, dizaines: null };
const ZERO = { bonnes: 0, exercices: 0 };
const SANS_TOTAUX = { addition: ZERO, soustraction: ZERO, multiplication: ZERO, division: ZERO, dizaines: ZERO };

// Champs écrits par une mise à jour par pipeline (étapes $set fusionnées).
const champs = (etapes) => Object.assign({}, ...etapes.map((e) => e.$set));

// Mini-évaluateur des expressions d'agrégation utilisées par le dépôt MongoDB (sans base) : permet de vérifier
// que la règle exprimée pour MongoDB (`etapeNiveau`) donne exactement `niveauRetenu`. La vraie base la rejoue
// dans test/mongo.integration.test.js.
function evaluer(expr, doc, vars = {}) {
  if (typeof expr === 'string' && expr.startsWith('$$')) return vars[expr.slice(2)];
  if (typeof expr === 'string' && expr.startsWith('$')) return expr.slice(1).split('.').reduce((o, k) => o?.[k], doc);
  if (Array.isArray(expr)) return expr.map((e) => evaluer(e, doc, vars));
  if (expr === null || typeof expr !== 'object' || expr instanceof Date) return expr;
  const [[op, args]] = Object.entries(expr);
  const v = (e) => evaluer(e, doc, vars);
  switch (op) {
    case '$literal': return args;
    case '$cond': return v(args[0]) ? v(args[1]) : v(args[2]);
    case '$in': return v(args[1]).includes(v(args[0]));
    case '$lte': return v(args[0]) <= v(args[1]);
    case '$max': return Math.max(...args.map(v));
    case '$add': return args.map(v).reduce((a, b) => a + b, 0);
    case '$ifNull': return v(args[0]) ?? v(args[1]);
    case '$let': return evaluer(args.in, doc, { ...vars, ...Object.fromEntries(Object.entries(args.vars).map(([k, e]) => [k, v(e)])) });
    default: throw new Error(`opérateur non simulé : ${op}`);
  }
}

let serveur;
// fetch du module : envoie le cookie de session ouverte par demarrer() (toutes les routes l'exigent, story #255).
let fetch = globalThis.fetch;
let base;
async function demarrer(options) {
  ({ serveur, base, fetch } = await demarrerApi(creerApp, options));
  return base;
}
afterEach(() => serveur?.close());

// Clé du profil (en-tête X-Cle-Parent) exigée par la progression : la même pour tous les appels de ces tests.
const CLE = 'c'.repeat(64);
const lire = (url, cle = CLE) => fetch(url, { headers: cle ? { 'X-Cle-Parent': cle } : {} });
const put = (url, corps, cle = CLE) =>
  fetch(url, { method: 'PUT', headers: { 'Content-Type': 'application/json', ...(cle ? { 'X-Cle-Parent': cle } : {}) }, body: typeof corps === 'string' ? corps : JSON.stringify(corps) });

// Monte une opération jusqu'au niveau voulu par des séries réussies (5/5), comme le ferait le client.
async function monter(url, profil, operation, cible) {
  for (let n = 1; n < cible; n++) {
    await put(`${url}/api/profils/${profil}/progression/${operation}`, { niveau: n + 1, serie: { niveau: n, bonnes: 5 } });
  }
}

describe('API de progression', () => {
  it('profil inconnu : niveau 1 partout', async () => {
    const url = await demarrer({ obtenirDepot: () => creerDepotMemoire() });
    const rep = await lire(`${url}/api/profils/${PROFIL}/progression`);
    expect(rep.status).toBe(200);
    expect(await rep.json()).toEqual({ profilId: PROFIL, niveaux: DEFAUT, series: SANS_SERIE, totaux: SANS_TOTAUX });
  });

  it('enregistre le niveau par profil et par opération, puis le retrouve', async () => {
    const depot = creerDepotMemoire();
    const url = await demarrer({ obtenirDepot: () => depot });
    const rep = await put(`${url}/api/profils/${PROFIL}/progression/addition`, { niveau: 2, serie: { niveau: 1, bonnes: 4 } });
    expect(rep.status).toBe(200);
    expect(await rep.json()).toEqual({ profilId: PROFIL, operation: 'addition', niveau: 2 });
    await monter(url, PROFIL, 'division', 3);

    const lu = await (await lire(`${url}/api/profils/${PROFIL}/progression`)).json();
    expect(lu.niveaux).toEqual({ ...DEFAUT, addition: 2, division: 3 });
    const autre = await (await lire(`${url}/api/profils/${AUTRE}/progression`, AUTRE_CLE)).json();
    expect(autre.niveaux).toEqual(DEFAUT);
  });

  it('notion « Dizaines et unités » : progression enregistrée comme une opération', async () => {
    const depot = creerDepotMemoire();
    const url = await demarrer({ obtenirDepot: () => depot });
    const rep = await put(`${url}/api/profils/${PROFIL}/progression/dizaines`, { niveau: 2, serie: { niveau: 1, bonnes: 5 } });
    expect(rep.status).toBe(200);
    const lu = await (await lire(`${url}/api/profils/${PROFIL}/progression`)).json();
    expect(lu.niveaux.dizaines).toBe(2);
    expect(lu.series.dizaines).toMatchObject({ niveau: 1, bonnes: 5 });
    expect(lu.totaux.dizaines).toEqual({ bonnes: 5, exercices: 5 });
  });

  it('jamais de rétrogradation : un niveau plus bas est ignoré', async () => {
    const depot = creerDepotMemoire();
    const url = await demarrer({ obtenirDepot: () => depot });
    await monter(url, PROFIL, 'soustraction', 3);
    const rep = await put(`${url}/api/profils/${PROFIL}/progression/soustraction`, { niveau: 1, serie: { niveau: 1, bonnes: 0 } });
    expect((await rep.json()).niveau).toBe(3);
  });

  it('règle de niveau revérifiée : un niveau non justifié par une série réussie est ignoré', async () => {
    const depot = creerDepotMemoire();
    const url = await demarrer({ obtenirDepot: () => depot });
    const niveauApres = async (corps) => (await (await put(`${url}/api/profils/${PROFIL}/progression/addition`, corps)).json()).niveau;
    expect(await niveauApres({ niveau: 3 })).toBe(1); // sans série
    expect(await niveauApres({ niveau: 3, serie: { niveau: 1, bonnes: 3 } })).toBe(1); // 3/5 : on reste
    expect(await niveauApres({ niveau: 3, serie: { niveau: 3, bonnes: 5 } })).toBe(1); // niveau pas encore atteint
    expect(await niveauApres({ niveau: 3, serie: { niveau: 1, bonnes: 5 } })).toBe(2); // un seul niveau par série
    expect(await niveauApres({ niveau: 2, serie: { niveau: 2, bonnes: 5 } })).toBe(2); // plafonné par le niveau envoyé
    expect(await niveauApres({ niveau: 3, serie: { niveau: 2, bonnes: 4 } })).toBe(3);
    const lu = await (await lire(`${url}/api/profils/${PROFIL}/progression`)).json();
    expect(lu.niveaux.addition).toBe(3);
    expect(lu.totaux.addition).toEqual({ bonnes: 22, exercices: 25 }); // les séries restent toutes comptées
  });

  it.each([
    ['profil invalide', 'pas-un-uuid', 'addition', { niveau: 2 }],
    ['opération inconnue', PROFIL, 'racine', { niveau: 2 }],
    ['niveau trop haut', PROFIL, 'addition', { niveau: 4 }],
    ['niveau nul', PROFIL, 'addition', { niveau: 0 }],
    ['niveau non entier', PROFIL, 'addition', { niveau: 1.5 }],
    ['niveau en texte', PROFIL, 'addition', { niveau: '2' }],
    ['niveau absent', PROFIL, 'addition', {}],
    ['JSON illisible', PROFIL, 'addition', '{niveau'],
    ['série non objet', PROFIL, 'addition', { niveau: 2, serie: 4 }],
    ['série : bonnes > 5', PROFIL, 'addition', { niveau: 2, serie: { niveau: 1, bonnes: 6 } }],
    ['série : bonnes négatives', PROFIL, 'addition', { niveau: 2, serie: { niveau: 1, bonnes: -1 } }],
    ['série : niveau absent', PROFIL, 'addition', { niveau: 2, serie: { bonnes: 4 } }],
  ])('PUT refusé (400) : %s', async (_cas, profil, operation, corps) => {
    const url = await demarrer({ obtenirDepot: () => creerDepotMemoire() });
    const rep = await put(`${url}/api/profils/${profil}/progression/${operation}`, corps);
    expect(rep.status).toBe(400);
    expect((await rep.json()).erreur).toBeTruthy();
  });

  it('lecture de la progression : dernière série de chaque opération (la plus récente fait foi)', async () => {
    const depot = creerDepotMemoire();
    const url = await demarrer({ obtenirDepot: () => depot });
    const rep = await put(`${url}/api/profils/${PROFIL}/progression/addition`, { niveau: 2, serie: { niveau: 1, bonnes: 4 } });
    expect(rep.status).toBe(200);
    await put(`${url}/api/profils/${PROFIL}/progression/division`, { niveau: 1, serie: { niveau: 1, bonnes: 5 } });
    // la dernière série compte : 5/5 puis 3/5 → 3/5 renvoyée
    await put(`${url}/api/profils/${PROFIL}/progression/division`, { niveau: 1, serie: { niveau: 1, bonnes: 3 } });

    const lu = await (await lire(`${url}/api/profils/${PROFIL}/progression`)).json();
    expect(lu.niveaux).toEqual({ ...DEFAUT, addition: 2 });
    expect(lu.series.addition).toMatchObject({ niveau: 1, bonnes: 4 });
    expect(Number.isNaN(Date.parse(lu.series.addition.le))).toBe(false);
    expect(lu.series.division).toMatchObject({ niveau: 1, bonnes: 3 });
    expect(lu.series.soustraction).toBeNull();
    // aucun classement, aucune donnée d'un autre profil
    expect(Object.keys(lu).sort()).toEqual(['niveaux', 'profilId', 'series', 'totaux']);
  });

  it('cumule les réponses de toutes les séries (taux de bonnes réponses du mode parent)', async () => {
    const depot = creerDepotMemoire();
    const url = await demarrer({ obtenirDepot: () => depot });
    await put(`${url}/api/profils/${PROFIL}/progression/addition`, { niveau: 1, serie: { niveau: 1, bonnes: 2 } });
    await put(`${url}/api/profils/${PROFIL}/progression/addition`, { niveau: 2, serie: { niveau: 1, bonnes: 5 } });
    await put(`${url}/api/profils/${PROFIL}/progression/addition`, { niveau: 2 }); // sans série : pas de cumul
    const lu = await (await lire(`${url}/api/profils/${PROFIL}/progression`)).json();
    expect(lu.totaux).toEqual({ ...SANS_TOTAUX, addition: { bonnes: 7, exercices: 10 } });
  });

  it('série renvoyée (même id) : comptée une seule fois ; id illisible refusé', async () => {
    const depot = creerDepotMemoire();
    const url = await demarrer({ obtenirDepot: () => depot });
    const ID = '11111111-2222-4333-8444-555555555555';
    const route = `${url}/api/profils/${PROFIL}/progression/addition`;
    expect((await put(route, { niveau: 1, serie: { niveau: 1, bonnes: 3, id: ID } })).status).toBe(200);
    expect((await put(route, { niveau: 2, serie: { niveau: 1, bonnes: 3, id: ID } })).status).toBe(200); // renvoi
    expect((await put(route, { niveau: 2, serie: { niveau: 1, bonnes: 4, id: '11111111-2222-4333-8444-666666666666' } })).status).toBe(200);
    expect((await put(route, { niveau: 2, serie: { niveau: 1, bonnes: 4, id: 'x' } })).status).toBe(400);
    const lu = await (await lire(`${url}/api/profils/${PROFIL}/progression`)).json();
    expect(lu.totaux.addition).toEqual({ bonnes: 7, exercices: 10 });
    expect(lu.niveaux.addition).toBe(2);
    expect(JSON.stringify(lu)).not.toContain('idsSeries');
  });

  it('PUT sans série : la dernière série connue est conservée', async () => {
    const depot = creerDepotMemoire();
    const url = await demarrer({ obtenirDepot: () => depot });
    await put(`${url}/api/profils/${PROFIL}/progression/addition`, { niveau: 1, serie: { niveau: 1, bonnes: 2 } });
    await put(`${url}/api/profils/${PROFIL}/progression/addition`, { niveau: 2 });
    const lu = await (await lire(`${url}/api/profils/${PROFIL}/progression`)).json();
    expect(lu.series.addition.bonnes).toBe(2);
    expect(lu.niveaux.addition).toBe(1); // sans série réussie, le niveau n'est pas relevé
  });

  it('GET refusé (400) pour un identifiant de profil invalide', async () => {
    const url = await demarrer({ obtenirDepot: () => creerDepotMemoire() });
    expect((await lire(`${url}/api/profils/Lea/progression`)).status).toBe(400);
  });

  it('base indisponible : 503', async () => {
    let depot = creerDepotMemoire();
    const url = await demarrer({ obtenirDepot: () => depot });
    depot = null; // session ouverte, puis base perdue
    expect((await lire(`${url}/api/profils/${PROFIL}/progression`)).status).toBe(503);
    expect((await put(`${url}/api/profils/${PROFIL}/progression/addition`, { niveau: 2 })).status).toBe(503);
  });

  it('erreur du dépôt : 500 sans détail technique', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const depot = { ...creerDepotMemoire(), verifierCle: async () => true, lire: async () => { throw new Error('secret interne'); } };
    const url = await demarrer({ obtenirDepot: () => depot });
    const rep = await lire(`${url}/api/profils/${PROFIL}/progression`);
    expect(rep.status).toBe(500);
    expect(await rep.text()).not.toContain('secret');
  });
});

describe('Modèle MongoDB de progression', () => {
  function fausseCollection(documents = [], existant = null) {
    return {
      createIndex: vi.fn(async () => 'index'),
      find: vi.fn(() => ({ toArray: async () => documents })),
      findOne: vi.fn(async () => existant),
      findOneAndUpdate: vi.fn(async (_filtre, etapes) => ({ niveau: evaluer(etapes[0].$set.niveau, existant ?? {}) })),
    };
  }
  const fausseBase = (collection) => ({ collection: vi.fn(() => collection) });

  it('collection « progressions » avec index unique (profil, opération)', async () => {
    const col = fausseCollection();
    const db = fausseBase(col);
    await creerDepotMongo(db).initialiser();
    expect(db.collection).toHaveBeenCalledWith(COLLECTION);
    expect(COLLECTION).toBe('progressions');
    expect(col.createIndex).toHaveBeenCalledWith({ profilId: 1, operation: 1 }, { unique: true });
  });

  it('enregistrer : une seule requête atomique (pipeline), sans lecture préalable du niveau', async () => {
    const col = fausseCollection([], { niveau: 2 });
    const niveau = await creerDepotMongo(fausseBase(col)).enregistrer(PROFIL, 'addition', 3);
    expect(niveau).toBe(2); // sans série : pas de montée
    expect(col.findOne).not.toHaveBeenCalled();
    expect(col.findOneAndUpdate).toHaveBeenCalledTimes(1);
    const [filtre, etapes, options] = col.findOneAndUpdate.mock.calls[0];
    expect(filtre).toEqual({ profilId: PROFIL, operation: 'addition' });
    expect(Array.isArray(etapes)).toBe(true);
    expect(etapes[0]).toEqual(etapeNiveau(3, undefined));
    const set = champs(etapes);
    expect(set.misAJourLe.$literal).toBeInstanceOf(Date);
    expect(set.creeLe.$ifNull[0]).toBe('$creeLe');
    expect(options).toEqual({ upsert: true, returnDocument: 'after', projection: { _id: 0, niveau: 1 } });
    expect(set.derniereSerie).toBeUndefined();
  });

  it('enregistrer avec série : dernière série datée, cumul ajouté par la base', async () => {
    const col = fausseCollection();
    expect(await creerDepotMongo(fausseBase(col)).enregistrer(PROFIL, 'addition', 2, { niveau: 1, bonnes: 4 })).toBe(2);
    const [, etapes] = col.findOneAndUpdate.mock.calls[0];
    const set = champs(etapes);
    expect(set.derniereSerie.$literal).toMatchObject({ niveau: 1, bonnes: 4 });
    expect(set.derniereSerie.$literal.le).toBeInstanceOf(Date);
    expect(evaluer(set['totaux.bonnes'], { totaux: { bonnes: 10, exercices: 15 } })).toBe(14);
    expect(evaluer(set['totaux.exercices'], {})).toBe(5);
  });

  it('enregistrer avec série identifiée : filtre $ne + identifiants bornés ; doublon → niveau seul', async () => {
    const col = fausseCollection();
    const ID = '11111111-2222-4333-8444-555555555555';
    const depot = creerDepotMongo(fausseBase(col));
    await depot.enregistrer(PROFIL, 'addition', 2, { niveau: 1, bonnes: 4, id: ID });
    const [filtre, etapes] = col.findOneAndUpdate.mock.calls[0];
    expect(filtre).toEqual({ profilId: PROFIL, operation: 'addition', idsSeries: { $ne: ID } });
    expect(champs(etapes).idsSeries).toEqual({ $slice: [{ $concatArrays: [{ $ifNull: ['$idsSeries', []] }, [ID]] }, -100] });

    col.findOneAndUpdate.mockRejectedValueOnce(Object.assign(new Error('E11000'), { code: 11000 }));
    col.findOneAndUpdate.mockResolvedValueOnce({ niveau: 3 });
    expect(await depot.enregistrer(PROFIL, 'addition', 3, { niveau: 2, bonnes: 4, id: ID })).toBe(3);
    const [filtre2, etapes2] = col.findOneAndUpdate.mock.calls[2];
    expect(filtre2).toEqual({ profilId: PROFIL, operation: 'addition' });
    expect(etapes2[0]).toEqual(etapeNiveau(3, { niveau: 2, bonnes: 4 }));
    expect(evaluer(etapes2[0].$set.niveau, { niveau: 2 })).toBe(3);
    expect(champs(etapes2)['totaux.bonnes']).toBeUndefined();
    expect(champs(etapes2).derniereSerie).toBeUndefined();
  });

  it('enregistrer sans série : aucun cumul', async () => {
    const col = fausseCollection();
    await creerDepotMongo(fausseBase(col)).enregistrer(PROFIL, 'addition', 2);
    expect(champs(col.findOneAndUpdate.mock.calls[0][1])['totaux.bonnes']).toBeUndefined();
  });

  it('progressionParOperation : totaux valides gardés, incohérents ignorés', () => {
    const p = progressionParOperation([
      { operation: 'addition', niveau: 1, totaux: { bonnes: 7, exercices: 10 } },
      { operation: 'division', niveau: 1, totaux: { bonnes: 12, exercices: 10 } },
      { operation: 'soustraction', niveau: 1, totaux: { bonnes: -1, exercices: 5 } },
    ]);
    expect(p.totaux).toEqual({ ...SANS_TOTAUX, addition: { bonnes: 7, exercices: 10 } });
  });

  it('lire : niveaux du profil, 1 par défaut, valeurs invalides ignorées', async () => {
    const col = fausseCollection([
      { operation: 'addition', niveau: 3 },
      { operation: 'division', niveau: 7 },
      { operation: 'racine', niveau: 2 },
    ]);
    expect((await creerDepotMongo(fausseBase(col)).lire(PROFIL)).niveaux).toEqual({ ...DEFAUT, addition: 3 });
    expect(col.find.mock.calls[0][0]).toEqual({ profilId: PROFIL });
  });

  it('progressionParOperation : séries valides datées, séries invalides ignorées, aucune notion calculée', () => {
    const le = new Date('2026-12-01T10:00:00Z');
    const p = progressionParOperation([
      { operation: 'addition', niveau: 2, derniereSerie: { niveau: 1, bonnes: 5, le } },
      { operation: 'multiplication', niveau: 1, derniereSerie: { niveau: 1, bonnes: 9, le } },
    ]);
    expect(p.series.addition).toEqual({ niveau: 1, bonnes: 5, le: le.toISOString() });
    expect(p.series.multiplication).toBeNull();
    expect(p).not.toHaveProperty('notions');
  });

  it('règle « notion acquise » : une seule source, côté client (aucune copie serveur à garder alignée)', async () => {
    const serveur = await import('../src/progression.js');
    expect(serveur).not.toHaveProperty('etatNotion');
    expect(serveur).not.toHaveProperty('SEUIL_ACQUISE');
    const sources = readdirSync(new URL('../src/', import.meta.url))
      .filter((f) => f.endsWith('.js'))
      .map((f) => readFileSync(new URL(`../src/${f}`, import.meta.url), 'utf8'));
    for (const texte of sources) {
      expect(texte).not.toMatch(/'acquise'|'a-revoir'|'a-decouvrir'|SEUIL_ACQUISE/);
    }
  });

  it('règle de passage de niveau : source unique partage/niveaux.js, aucune copie du seuil côté serveur ni client', async () => {
    const serveur = await import('../src/progression.js');
    const client = await import('../../client/src/logique/progression.js');
    for (const nom of ['NIVEAU_MIN', 'NIVEAU_MAX', 'SEUIL_MONTEE', 'TAILLE_SERIE']) {
      expect(serveur[nom], nom).toBe(regleCommune[nom]);
      expect(client[nom], nom).toBe(regleCommune[nom]);
    }
    // Aucune redéclaration du seuil ni comparaison écrite en dur (« >= 4 ») dans le client ou le serveur.
    const fichiers = [
      ['server/src/progression.js', readFileSync(new URL('../src/progression.js', import.meta.url), 'utf8')],
      ['client/src/logique/progression.js', readFileSync(new URL('../../client/src/logique/progression.js', import.meta.url), 'utf8')],
    ];
    for (const [nom, texte] of fichiers) {
      expect(texte, nom).not.toMatch(/(SEUIL_MONTEE|NIVEAU_MAX|NIVEAU_MIN|TAILLE_SERIE)\s*=\s*\d/);
      expect(texte, nom).not.toMatch(/bonnes\s*>=\s*[1-9]/);
      expect(texte, nom).toContain('partage/niveaux.js');
    }
  });

  it('client (bilanSerie) et serveur (niveauRetenu) appliquent la même règle, pour toute série', () => {
    for (let niveau = 1; niveau <= 3; niveau += 1) {
      for (let bonnes = 0; bonnes <= 5; bonnes += 1) {
        const attendu = clientBilan(niveau, bonnes).niveau;
        expect(niveauRetenu(niveau, attendu, { niveau, bonnes }), `${niveau}/${bonnes}`).toBe(attendu);
        expect(regleCommune.niveauApresSerie(niveau, bonnes)).toBe(attendu);
      }
    }
  });

  it('règle exprimée pour MongoDB (etapeNiveau) = niveauRetenu, pour tout niveau enregistré, demandé et série', () => {
    for (const stocke of [undefined, 1, 2, 3, 9])
      for (let demande = 1; demande <= 3; demande += 1)
        for (const serie of [
          undefined,
          ...[1, 2, 3].flatMap((niveau) =>
            [0, 3, 4, 5].flatMap((bonnes) =>
              [undefined, [1], [2], [1, 2], [2, 1, 3]].map((niveauxReussis) => ({ niveau, bonnes, niveauxReussis })),
            ),
          ),
        ]) {
          const doc = stocke === undefined ? {} : { niveau: stocke };
          expect(evaluer(etapeNiveau(demande, serie).$set.niveau, doc), JSON.stringify({ stocke, demande, serie })).toBe(
            niveauRetenu(stocke, demande, serie),
          );
        }
  });

  it('règle de niveau écrite une seule fois : opérations élémentaires JS et MongoDB équivalentes, aucune copie serveur', () => {
    const { CALCUL_JS, CALCUL_MONGO } = regleCommune;
    expect(Object.keys(CALCUL_MONGO).sort()).toEqual(Object.keys(CALCUL_JS).sort());
    const valeurs = [undefined, null, 0, 1, 2, 3, 4, 2.5, '2'];
    for (const x of valeurs) expect(evaluer(CALCUL_MONGO.niveauLu('$x'), { x }), String(x)).toBe(CALCUL_JS.niveauLu(x));
    for (const a of [1, 2, 3])
      for (const b of [1, 2, 3]) {
        expect(evaluer(CALCUL_MONGO.auPlus('$a', '$b'), { a, b })).toBe(CALCUL_JS.auPlus(a, b));
        expect(evaluer(CALCUL_MONGO.max('$a', '$b'), { a, b })).toBe(CALCUL_JS.max(a, b));
        for (const c of [true, false]) expect(evaluer(CALCUL_MONGO.si('$c', a, b), { c })).toBe(CALCUL_JS.si(c, a, b));
        expect(evaluer(CALCUL_MONGO.avec('$a', (v) => CALCUL_MONGO.max(v, b)), { a })).toBe(CALCUL_JS.avec(a, (v) => CALCUL_JS.max(v, b)));
      }
    // Le serveur ne réécrit pas la règle : il la traduit (aucun opérateur de la règle dans server/src).
    const source = readFileSync(new URL('../src/progression.js', import.meta.url), 'utf8');
    expect(source).toContain('regleNiveau(');
    expect(source).toContain('CALCUL_MONGO');
    expect(source).not.toMatch(/\$(lte|let|max)\b/);
  });

  it('niveauRetenu : seule une série ≥ 4/5 jouée au niveau atteint débloque le suivant', () => {
    expect(niveauRetenu(undefined, 3)).toBe(1);
    expect(niveauRetenu(1, 2, { niveau: 1, bonnes: 4 })).toBe(2);
    expect(niveauRetenu(1, 3, { niveau: 1, bonnes: 5 })).toBe(2);
    expect(niveauRetenu(1, 2, { niveau: 1, bonnes: 3 })).toBe(1);
    expect(niveauRetenu(1, 3, { niveau: 2, bonnes: 5 })).toBe(1);
    expect(niveauRetenu(2, 1, { niveau: 2, bonnes: 5 })).toBe(2);
    expect(niveauRetenu(3, 3, { niveau: 3, bonnes: 5 })).toBe(3);
    expect(niveauRetenu(3, 1)).toBe(3);
    expect(niveauRetenu(9, 3, { niveau: 1, bonnes: 5 })).toBe(2); // valeur stockée illisible → 1
  });

  it('niveauRetenu : envoi compacté (séries réussies regroupées) → chaque montée rejouée dans l’ordre', () => {
    // séries 5/5 au niveau 1 puis 2, fusionnées dans un envoi dont la série (niveau 2) est la plus récente
    expect(niveauRetenu(1, 3, { niveau: 2, bonnes: 4, niveauxReussis: [1] })).toBe(3);
    expect(niveauRetenu(1, 3, { niveau: 3, bonnes: 1, niveauxReussis: [2, 1] })).toBe(3);
    expect(niveauRetenu(1, 2, { niveau: 3, bonnes: 1, niveauxReussis: [1, 2] })).toBe(2); // plafond = niveau demandé
    expect(niveauRetenu(1, 3, { niveau: 3, bonnes: 5, niveauxReussis: [2] })).toBe(1); // niveau 1 jamais réussi
    expect(niveauRetenu(2, 3, { niveau: 2, bonnes: 0, niveauxReussis: [1] })).toBe(2); // jamais de baisse
  });

  it('client → serveur : une file compactée donne au serveur le même niveau que les envois un par un', async () => {
    const file = [
      { id: 'a', operation: 'addition', niveau: 2, serie: { niveau: 1, bonnes: 5, numero: 1 } },
      { id: 'b', operation: 'addition', niveau: 2, serie: { niveau: 2, bonnes: 2, numero: 2 } },
      { id: 'c', operation: 'addition', niveau: 3, serie: { niveau: 2, bonnes: 4, numero: 3 } },
      { id: 'd', operation: 'addition', niveau: 3, serie: { niveau: 3, bonnes: 5, numero: 4 } },
    ];
    for (let max = 1; max <= file.length; max += 1) {
      const depot = creerDepotMemoire();
      for (const e of compacterEnvois(file, max)) await depot.enregistrer(PROFIL, e.operation, e.niveau, e.serie);
      const lu = await depot.lire(PROFIL);
      expect(lu.niveaux.addition, `file de ${max}`).toBe(3);
      expect(lu.totaux.addition, `file de ${max}`).toEqual({ bonnes: 16, exercices: 20 });
    }
  });

  it('niveauxParOperation : aucune donnée → niveau 1 partout', () => {
    expect(niveauxParOperation([])).toEqual(DEFAUT);
  });
});

describe('Anti-doublon exact et sans borne (numéro de série)', () => {
  it('API : une série renvoyée (numéro déjà reçu) n’est jamais recomptée, même après plus de 100 séries', async () => {
    const depot = creerDepotMemoire();
    // 150 séries d'affilée : limites de requêtes levées (testées dans test/limiteur.test.js)
    const url = await demarrer({ obtenirDepot: () => depot, limites: {} });
    const route = `${url}/api/profils/${PROFIL}/progression/addition`;
    for (let numero = 1; numero <= 150; numero += 1) {
      expect((await put(route, { niveau: 1, serie: { niveau: 1, bonnes: 1, numero } })).status).toBe(200);
    }
    // renvoi tardif de la toute première série (réponse perdue) : ignoré malgré les 149 séries reçues depuis
    expect((await put(route, { niveau: 1, serie: { niveau: 1, bonnes: 1, numero: 1 } })).status).toBe(200);
    expect((await put(route, { niveau: 1, serie: { niveau: 1, bonnes: 1, numero: 150 } })).status).toBe(200);
    const lu = await (await lire(`${url}/api/profils/${PROFIL}/progression`)).json();
    expect(lu.totaux.addition).toEqual({ bonnes: 150, exercices: 750 });
    expect(JSON.stringify(lu)).not.toContain('dernierNumero');
  });

  it('numéro illisible refusé (400)', async () => {
    const url = await demarrer({ obtenirDepot: () => creerDepotMemoire() });
    for (const numero of [0, -1, 1.5, '3', null]) {
      expect((await put(`${url}/api/profils/${PROFIL}/progression/addition`, { niveau: 1, serie: { niveau: 1, bonnes: 1, numero } })).status).toBe(400);
    }
  });

  it('cumul (séries regroupées par la file compactée) ajouté exactement aux totaux ; cumul incohérent refusé', async () => {
    const depot = creerDepotMemoire();
    const url = await demarrer({ obtenirDepot: () => depot });
    const route = `${url}/api/profils/${PROFIL}/progression/division`;
    expect((await put(route, { niveau: 1, serie: { niveau: 1, bonnes: 3, numero: 4, cumul: { bonnes: 6, exercices: 15 } } })).status).toBe(200);
    const lu = await (await lire(`${url}/api/profils/${PROFIL}/progression`)).json();
    expect(lu.totaux.division).toEqual({ bonnes: 9, exercices: 20 });
    expect(lu.series.division).toMatchObject({ niveau: 1, bonnes: 3 });
    for (const cumul of [{ bonnes: 6, exercices: 4 }, { bonnes: 7, exercices: 5 }, { bonnes: 0, exercices: 500005 }, null, 'x']) {
      expect((await put(route, { niveau: 1, serie: { niveau: 1, bonnes: 1, numero: 9, cumul } })).status).toBe(400);
    }
  });

  it('API : niveaux réussis regroupés (file compactée) rejoués ; liste illisible refusée (400)', async () => {
    const depot = creerDepotMemoire();
    const url = await demarrer({ obtenirDepot: () => depot });
    const route = `${url}/api/profils/${PROFIL}/progression/soustraction`;
    const serie = { niveau: 2, bonnes: 5, numero: 2, cumul: { bonnes: 5, exercices: 5 }, niveauxReussis: [1] };
    const rep = await put(route, { niveau: 3, serie });
    expect(rep.status).toBe(200);
    expect((await rep.json()).niveau).toBe(3);
    for (const niveauxReussis of [[0], [4], [1.5], ['1'], [1, 2, 3, 1], {}, null, 'x']) {
      expect((await put(route, { niveau: 3, serie: { ...serie, numero: 3, niveauxReussis } })).status, JSON.stringify(niveauxReussis)).toBe(400);
    }
  });

  it('MongoDB : filtre dernierNumero $lt + $set, aucun tableau d’identifiants ; doublon → niveau seul', async () => {
    const col = { findOneAndUpdate: vi.fn(async (_f, etapes) => ({ niveau: evaluer(etapes[0].$set.niveau, {}) })) };
    const depot = creerDepotMongo({ collection: () => col });
    await depot.enregistrer(PROFIL, 'addition', 2, { niveau: 1, bonnes: 4, numero: 7, cumul: { bonnes: 2, exercices: 5 } });
    const [filtre, etapes] = col.findOneAndUpdate.mock.calls[0];
    expect(filtre).toEqual({
      profilId: PROFIL,
      operation: 'addition',
      $or: [{ dernierNumero: { $exists: false } }, { dernierNumero: { $lt: 7 } }],
    });
    const set = champs(etapes);
    expect(set.dernierNumero).toEqual({ $literal: 7 });
    expect(set.idsSeries).toBeUndefined();
    expect(evaluer(set['totaux.bonnes'], {})).toBe(6);
    expect(evaluer(set['totaux.exercices'], {})).toBe(10);

    col.findOneAndUpdate.mockRejectedValueOnce(Object.assign(new Error('E11000'), { code: 11000 }));
    expect(await depot.enregistrer(PROFIL, 'addition', 2, { niveau: 1, bonnes: 4, numero: 7 })).toBe(2);
    expect(champs(col.findOneAndUpdate.mock.calls[2][1])['totaux.bonnes']).toBeUndefined();
  });
});

describe('Date de la série : celle où elle a été jouée', () => {
  it('API : une série envoyée en retard garde sa date de jeu', async () => {
    const depot = creerDepotMemoire();
    const url = await demarrer({ obtenirDepot: () => depot });
    const jouee = new Date(Date.now() - 3 * 24 * 3600 * 1000).toISOString();
    await put(`${url}/api/profils/${PROFIL}/progression/addition`, { niveau: 1, serie: { niveau: 1, bonnes: 2, numero: 1, le: jouee } });
    const lu = await (await lire(`${url}/api/profils/${PROFIL}/progression`)).json();
    expect(lu.series.addition.le).toBe(jouee);
    expect((await put(`${url}/api/profils/${PROFIL}/progression/addition`, { niveau: 1, serie: { niveau: 1, bonnes: 2, le: 'hier' } })).status).toBe(400);
  });

  it('dateSerie : date de jeu gardée ; absente, illisible ou dans le futur → date de réception', () => {
    const maintenant = new Date('2026-12-13T12:00:00.000Z');
    expect(dateSerie('2026-12-10T08:00:00.000Z', maintenant).toISOString()).toBe('2026-12-10T08:00:00.000Z');
    expect(dateSerie(undefined, maintenant)).toBe(maintenant);
    expect(dateSerie('n’importe quoi', maintenant)).toBe(maintenant);
    expect(dateSerie('2027-01-01T00:00:00.000Z', maintenant)).toBe(maintenant);
    // légère avance d'horloge (≤ 5 min) : ramenée à la date de réception
    expect(dateSerie('2026-12-13T12:02:00.000Z', maintenant).toISOString()).toBe(maintenant.toISOString());
  });

  it('MongoDB : derniereSerie.le = date de jeu envoyée', async () => {
    const col = { findOneAndUpdate: vi.fn(async () => ({ niveau: 1 })) };
    await creerDepotMongo({ collection: () => col }).enregistrer(PROFIL, 'addition', 1, { niveau: 1, bonnes: 1, le: '2026-12-01T09:00:00.000Z' });
    expect(champs(col.findOneAndUpdate.mock.calls[0][1]).derniereSerie.$literal.le.toISOString()).toBe('2026-12-01T09:00:00.000Z');
  });

  it('serieValide : champs facultatifs numero, le, cumul', () => {
    expect(serieValide({ niveau: 1, bonnes: 3, numero: 2, le: '2026-12-01T09:00:00.000Z', cumul: { bonnes: 0, exercices: 5 } })).toBe(true);
    expect(serieValide({ niveau: 1, bonnes: 3, le: 12 })).toBe(false);
    expect(serieValide({ niveau: 1, bonnes: 3, cumul: { bonnes: 1, exercices: 3 } })).toBe(false);
  });
});

describe('Clé du profil : dépôts', () => {
  it('mémoire : la première empreinte reçue protège le profil', async () => {
    const depot = creerDepotMemoire();
    expect(await depot.verifierCle(PROFIL, 'e1')).toBe(true);
    expect(await depot.verifierCle(PROFIL, 'e1')).toBe(true);
    expect(await depot.verifierCle(PROFIL, 'e2')).toBe(false);
    expect(await depot.enregistrerReglages(PROFIL, ['addition'], 'e2')).toBeNull();
    expect(await depot.enregistrerReglages(PROFIL, ['addition'], 'e1')).toMatchObject({ version: 1 });
  });

  it('MongoDB : lecture puis appropriation atomique (upsert filtré) ; course perdue (E11000) → relecture', async () => {
    const col = {
      findOne: vi.fn(async () => null),
      findOneAndUpdate: vi.fn(async (_f, maj) => ({ empreinteCleParent: maj.$set.empreinteCleParent })),
    };
    const depot = creerDepotMongo({ collection: () => col });
    expect(await depot.verifierCle(PROFIL, 'e1')).toBe(true);
    const [filtre, maj, options] = col.findOneAndUpdate.mock.calls[0];
    expect(filtre).toEqual({ profilId: PROFIL, empreinteCleParent: { $exists: false } });
    expect(maj.$set).toEqual({ empreinteCleParent: 'e1' });
    expect(maj).not.toHaveProperty('$inc'); // l'appropriation ne crée pas de version de réglages
    expect(options).toMatchObject({ upsert: true });

    col.findOne.mockResolvedValueOnce({ empreinteCleParent: 'e1' });
    expect(await depot.verifierCle(PROFIL, 'e2')).toBe(false);
    expect(col.findOneAndUpdate).toHaveBeenCalledTimes(1);

    col.findOneAndUpdate.mockRejectedValueOnce(Object.assign(new Error('E11000'), { code: 11000 }));
    col.findOne.mockResolvedValueOnce(null).mockResolvedValueOnce({ empreinteCleParent: 'e3' });
    expect(await depot.verifierCle(PROFIL, 'e2')).toBe(false);
  });
});
