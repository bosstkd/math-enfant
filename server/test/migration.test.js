// Migration des données sans profil (story #258, src/migration.js) : rattachées une seule fois au premier profil du
// premier compte, rejouable sans effet de bord, aucun document effacé (même nombre avant et après).
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { creerApp } from '../src/app.js';
import { COLLECTIONS_DU_PROFIL } from '../src/enfants.js';
import { COLLECTION_MIGRATIONS, MIGRATION_DONNEES_SANS_PROFIL, depotMigrationMongo, migrerDonneesSansProfil } from '../src/migration.js';
import { creerDepotMemoire } from '../src/progression.js';
import { creerProfils, demarrerApi, fetchAvecCookie, ouvrirSession } from './session.js';

let serveur;
afterEach(() => serveur?.close());

// Données d'avant les profils d'enfants : progression, album et réglages d'un profil anonyme d'appareil.
async function donneesAnonymes(depot, profil = randomUUID(), { bonnes = 5 } = {}) {
  await depot.enregistrer(profil, 'addition', 2, { niveau: 1, bonnes, numero: 1 });
  await depot.enregistrer(profil, 'dizaines', 1, { niveau: 1, bonnes: 2, numero: 2 });
  await depot.ajouterAutocollant(profil, 'soleil', randomUUID());
  await depot.enregistrerReglages(profil, ['addition', 'division'], false);
  return profil;
}

describe('Migration des données sans profil (dépôt mémoire, par l’API)', () => {
  it('rattachées au premier profil créé par le premier compte, une seule fois, sans rien effacer', async () => {
    const depot = creerDepotMemoire();
    const ancien = await donneesAnonymes(depot);
    const avant = await depot.compterDocuments();
    expect(avant).toEqual({ progressions: 2, albums: 1, reglages: 1 });

    // Premier compte de l'installation (créé par demarrerApi), encore sans profil : rien à faire.
    let base;
    let fetch;
    ({ serveur, base, fetch } = await demarrerApi(creerApp, { obtenirDepot: () => depot, profils: 0 }));
    expect((await depot.migrerDonneesSansProfil()).etat).toBe('en-attente');

    // Un second compte crée un profil le premier : ce n'est pas le premier compte, rien n'est rattaché.
    const cookieB = await ouvrirSession(base);
    const [profilB] = await creerProfils(base, cookieB, 1);
    expect((await depot.lire(profilB)).niveaux.addition).toBe(1);
    expect(await depot.lireMigration(MIGRATION_DONNEES_SANS_PROFIL)).toBeNull();

    // Premier profil du premier compte : la migration se fait.
    const ids = [];
    for (const surnom of ['Lou', 'Sam']) {
      const rep = await fetch(`${base}/api/profils`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ surnom, avatarId: 'chat' }),
      });
      ids.push((await rep.json()).id);
    }
    const [premier, second] = ids;
    const progression = await (await fetch(`${base}/api/profils/${premier}/progression`)).json();
    expect(progression.niveaux).toMatchObject({ addition: 2, dizaines: 1 });
    expect(progression.totaux.addition).toEqual({ bonnes: 5, exercices: 5 });
    expect((await (await fetch(`${base}/api/profils/${premier}/album`)).json()).autocollants).toEqual({ soleil: 1 });
    expect(await (await fetch(`${base}/api/profils/${premier}/reglages`)).json()).toMatchObject({
      operationsActives: ['addition', 'division'],
      sons: false,
      version: 1,
    });
    // le second profil du même compte et le profil de l'autre compte restent vierges
    expect((await depot.lire(second)).niveaux.addition).toBe(1);
    expect((await depot.lireAlbum(profilB)).autocollants).toEqual({});
    expect(depot.contientDonnees(ancien)).toBe(false);

    // Même nombre de documents ; marqueur posé ; relancée : aucun effet.
    expect(await depot.compterDocuments()).toEqual(avant);
    const marque = await depot.lireMigration(MIGRATION_DONNEES_SANS_PROFIL);
    expect(marque).toMatchObject({ profilId: premier, bilan: { progressions: { deplaces: 2, gardes: 0 } } });
    const relance = await depot.migrerDonneesSansProfil();
    expect(relance).toMatchObject({ etat: 'deja-faite', profilId: premier });
    expect(await depot.compterDocuments()).toEqual(avant);
    expect((await depot.lire(premier)).totaux.addition).toEqual({ bonnes: 5, exercices: 5 });
    // l'autre compte ne voit rien de ces données
    expect((await fetchAvecCookie(cookieB)(`${base}/api/profils/${premier}/progression`)).status).toBe(403);
  });

  it('conflit (plusieurs anciens profils pour la même notion) : le plus récent est rattaché, les autres gardés tels quels', async () => {
    const depot = creerDepotMemoire();
    const ancien = await donneesAnonymes(depot, randomUUID(), { bonnes: 1 });
    await new Promise((r) => setTimeout(r, 5));
    const recent = await donneesAnonymes(depot, randomUUID(), { bonnes: 4 });
    const avant = await depot.compterDocuments();
    ({ serveur } = await demarrerApi(creerApp, { obtenirDepot: () => depot, profils: 1 }));
    const { profilId, bilan } = await depot.lireMigration(MIGRATION_DONNEES_SANS_PROFIL);
    expect((await depot.lire(profilId)).totaux.addition).toEqual({ bonnes: 4, exercices: 5 });
    expect(bilan.progressions).toEqual({ deplaces: 2, gardes: 2 });
    expect(depot.contientDonnees(recent)).toBe(false);
    expect((await depot.lire(ancien)).totaux.addition).toEqual({ bonnes: 1, exercices: 5 }); // jamais effacé
    expect(await depot.compterDocuments()).toEqual(avant);
  });

  it('aucune donnée sans profil : marqueur posé, données des profils jamais déplacées', async () => {
    const depot = creerDepotMemoire();
    let fetch;
    let base;
    let profils;
    ({ serveur, base, fetch, profils } = await demarrerApi(creerApp, { obtenirDepot: () => depot, profils: 2 }));
    await fetch(`${base}/api/profils/${profils[1]}/album/lune`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: randomUUID() }),
    });
    expect((await depot.migrerDonneesSansProfil()).etat).toBe('deja-faite');
    expect((await depot.lireAlbum(profils[1])).autocollants).toEqual({ lune: 1 });
    expect((await depot.lireAlbum(profils[0])).autocollants).toEqual({});
  });

  it('échec de la migration : la création du profil réussit quand même (nouvel essai plus tard)', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const depot = creerDepotMemoire();
    depot.migrerDonneesSansProfil = async () => {
      throw new Error('base occupée');
    };
    const { serveur: s, profils } = await demarrerApi(creerApp, { obtenirDepot: () => depot, profils: 1 });
    serveur = s;
    expect(profils).toHaveLength(1);
    expect(console.error).toHaveBeenCalled();
  });
});

describe('Migration : primitives MongoDB', () => {
  const fausseCollection = () => ({
    findOne: vi.fn(async () => null),
    insertOne: vi.fn(async () => ({})),
    find: vi.fn(() => ({ toArray: async () => [{ _id: 'x', profilId: 'p', misAJourLe: new Date(0) }] })),
    updateOne: vi.fn(async () => ({ modifiedCount: 1 })),
    countDocuments: vi.fn(async () => 3),
  });

  it('rattacher : $set profilId + profilIdOrigine filtré sur l’ancien ; index unique (E11000) → document gardé', async () => {
    const col = fausseCollection();
    const db = { collection: vi.fn(() => col) };
    const depot = depotMigrationMongo(db);
    expect(await depot.rattacher('progressions', 'x', 'ancien', 'cible')).toBe(true);
    expect(col.updateOne).toHaveBeenCalledWith({ _id: 'x', profilId: 'ancien' }, { $set: { profilId: 'cible', profilIdOrigine: 'ancien' } });
    col.updateOne.mockRejectedValueOnce(Object.assign(new Error('E11000'), { code: 11000 }));
    expect(await depot.rattacher('progressions', 'x', 'ancien', 'cible')).toBe(false);
    col.updateOne.mockRejectedValueOnce(new Error('réseau'));
    await expect(depot.rattacher('progressions', 'x', 'ancien', 'cible')).rejects.toThrow('réseau');
    expect(await depot.documentsRattaches('albums')).toEqual([{ cle: 'x', profilId: 'p', misAJourLe: new Date(0) }]);
    expect(await depot.compterDocuments()).toEqual(Object.fromEntries(COLLECTIONS_DU_PROFIL.map((n) => [n, 3])));
  });

  it('marqueur : collection « migrations », écrit une seule fois (deux migrations simultanées : doublon ignoré)', async () => {
    const col = fausseCollection();
    const db = { collection: vi.fn(() => col) };
    const depot = depotMigrationMongo(db);
    await depot.noterMigration(MIGRATION_DONNEES_SANS_PROFIL, { profilId: 'p' });
    expect(db.collection).toHaveBeenCalledWith(COLLECTION_MIGRATIONS);
    expect(col.insertOne).toHaveBeenCalledWith({ _id: MIGRATION_DONNEES_SANS_PROFIL, profilId: 'p' });
    col.insertOne.mockRejectedValueOnce(Object.assign(new Error('E11000'), { code: 11000 }));
    await expect(depot.noterMigration(MIGRATION_DONNEES_SANS_PROFIL, {})).resolves.toBeUndefined();
  });

  it('algorithme commun : sans compte ou sans profil → en attente, rien n’est lu ni écrit', async () => {
    const depot = {
      lireMigration: async () => null,
      premierCompteId: async () => null,
      documentsRattaches: vi.fn(),
      noterMigration: vi.fn(),
    };
    expect(await migrerDonneesSansProfil(depot)).toEqual({ etat: 'en-attente', profilId: null });
    expect(depot.documentsRattaches).not.toHaveBeenCalled();
    expect(depot.noterMigration).not.toHaveBeenCalled();
  });

  it('script rejouable `node src/migrer.js` : même migration que l’API, compte les documents avant et après', () => {
    const script = readFileSync(new URL('../src/migrer.js', import.meta.url), 'utf8');
    expect(script).toContain('migrerDonneesSansProfil()');
    expect(script).toContain('compterDocuments()');
    expect(script).not.toMatch(/deleteMany|deleteOne|drop\(/);
    const migration = readFileSync(new URL('../src/migration.js', import.meta.url), 'utf8');
    expect(migration).not.toMatch(/deleteMany|deleteOne|drop\(|\$unset/);
  });
});
