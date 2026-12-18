// Rattachement manuel des anciens progrès d'un appareil (story #298, src/rattachement.js) : anciens profils anonymes
// restés sous leur identifiant après la migration automatique (conflit), fusionnés dans un profil d'enfant du compte
// sur preuve de la clé de l'appareil.
import { randomBytes, randomUUID } from 'node:crypto';
import { afterEach, describe, expect, it } from 'vitest';
import { creerApp } from '../src/app.js';
import {
  ancienProfilValide, cleAncienneValide, empreinteCleAncienne, fusionAlbum, fusionProgression, profilDepuisCleAncienne,
} from '../src/rattachement.js';
import { creerDepotMemoire } from '../src/progression.js';
import { creerProfils, demarrerApi, fetchAvecCookie, ouvrirSession } from './session.js';

let serveur;
afterEach(() => serveur?.close());

const nouvelleCle = () => randomBytes(32).toString('hex');
const json = (corps) => ({ method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(corps) });

// Ancien profil anonyme d'un appareil (comme avant les comptes) : identifiant dérivé de la clé, ou UUID aléatoire
// dont la clé a été enregistrée par l'ancien serveur (réglages).
async function ancienAppareil(depot, { derive = true, bonnes = 5, niveau = 2, le = '2026-11-01T10:00:00.000Z' } = {}) {
  const cle = nouvelleCle();
  const profil = derive ? profilDepuisCleAncienne(cle) : randomUUID();
  if (!derive) await depot.poserAncienneCle(profil, empreinteCleAncienne(cle));
  await depot.enregistrer(profil, 'addition', niveau, { niveau: 1, bonnes, numero: 1, le });
  await depot.enregistrer(profil, 'division', 1, { niveau: 1, bonnes: 2, numero: 2, le });
  await depot.ajouterAutocollant(profil, 'soleil', randomUUID());
  await depot.ajouterAutocollant(profil, 'lune', randomUUID());
  return { cle, profil };
}

describe('Règles pures', () => {
  it('identifiant dérivé de la clé : format UUID v4, stable, propre à chaque clé', () => {
    const cle = nouvelleCle();
    expect(profilDepuisCleAncienne(cle)).toBe(profilDepuisCleAncienne(cle));
    expect(ancienProfilValide(profilDepuisCleAncienne(cle))).toBe(true);
    expect(profilDepuisCleAncienne(cle)).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    expect(profilDepuisCleAncienne(nouvelleCle())).not.toBe(profilDepuisCleAncienne(cle));
    // valeur de l'ancien client (partage/profil.js, retiré par la story #258) pour la clé « 0…0 »
    expect(profilDepuisCleAncienne('0'.repeat(64))).toMatch(/^[0-9a-f-]{36}$/);
    expect(cleAncienneValide('a'.repeat(64))).toBe(true);
    for (const cle of ['A'.repeat(64), 'a'.repeat(63), '', null, 42]) expect(cleAncienneValide(cle)).toBe(false);
  });

  it('fusion : niveau le plus haut, totaux additionnés, dernière série la plus récente ; album additionné', () => {
    const cible = { niveau: 1, totaux: { bonnes: 3, exercices: 5 }, derniereSerie: { niveau: 1, bonnes: 3, le: new Date('2026-12-01') } };
    const ancien = { niveau: 3, totaux: { bonnes: 9, exercices: 10 }, derniereSerie: { niveau: 2, bonnes: 4, le: new Date('2026-10-01') } };
    expect(fusionProgression(cible, ancien)).toEqual({ niveau: 3, totaux: { bonnes: 12, exercices: 15 }, derniereSerie: cible.derniereSerie });
    expect(fusionProgression(undefined, ancien)).toEqual({ niveau: 3, totaux: { bonnes: 9, exercices: 10 }, derniereSerie: ancien.derniereSerie });
    expect(fusionProgression({ niveau: 2 }, { niveau: 1 })).toEqual({ niveau: 2, totaux: { bonnes: 0, exercices: 0 } });
    expect(fusionAlbum({ soleil: 2 }, { soleil: 1, lune: 3 })).toEqual({ soleil: 3, lune: 3 });
  });
});

describe('POST /api/profils/:profilId/rattachement (dépôt mémoire, par l’API)', () => {
  it('anciens progrès fusionnés dans le profil choisi (rien écrasé) ; relancé → 404 ; l’ancien profil ne garde rien', async () => {
    const depot = creerDepotMemoire();
    let base;
    let fetch;
    let profils;
    ({ serveur, base, fetch, profils } = await demarrerApi(creerApp, { obtenirDepot: () => depot }));
    const [lou] = profils;
    // Lou a déjà joué : addition niveau 1 (3/5), un soleil, ses réglages
    await fetch(`${base}/api/profils/${lou}/progression/addition`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ niveau: 1, serie: { niveau: 1, bonnes: 3, numero: 1, le: '2026-12-10T10:00:00.000Z' } }) });
    await fetch(`${base}/api/profils/${lou}/album/soleil`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: randomUUID() }) });
    await fetch(`${base}/api/profils/${lou}/reglages`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ operationsActives: ['addition'], sons: true }) });
    const { cle, profil: ancien } = await ancienAppareil(depot, { niveau: 2, bonnes: 5 });
    await depot.enregistrerReglages(ancien, ['division'], false);

    const rep = await fetch(`${base}/api/profils/${lou}/rattachement`, json({ ancienProfil: ancien, cle }));
    expect(rep.status).toBe(200);
    expect(await rep.json()).toEqual({ profilId: lou, bilan: { progressions: 2, albums: 1, reglages: 1 } });

    const progression = await (await fetch(`${base}/api/profils/${lou}/progression`)).json();
    expect(progression.niveaux).toMatchObject({ addition: 2, division: 1 });
    expect(progression.totaux.addition).toEqual({ bonnes: 8, exercices: 10 });
    expect(progression.totaux.division).toEqual({ bonnes: 2, exercices: 5 });
    // dernière série la plus récente (date de jeu) : celle de Lou
    expect(progression.series.addition).toMatchObject({ niveau: 1, bonnes: 3 });
    expect((await (await fetch(`${base}/api/profils/${lou}/album`)).json()).autocollants).toEqual({ soleil: 2, lune: 1 });
    // réglages du profil gardés
    expect(await (await fetch(`${base}/api/profils/${lou}/reglages`)).json()).toMatchObject({ operationsActives: ['addition'], sons: true });
    expect(depot.contientDonnees(ancien)).toBe(false);

    const relance = await fetch(`${base}/api/profils/${lou}/rattachement`, json({ ancienProfil: ancien, cle }));
    expect(relance.status).toBe(404);
    expect(await relance.json()).toMatchObject({ code: 'aucune-donnee' });
    expect((await depot.lire(lou)).totaux.addition).toEqual({ bonnes: 8, exercices: 10 });
  });

  it('identifiant aléatoire protégé par la clé (ancien serveur) : accepté avec la bonne clé ; réglages adoptés si le profil n’en a pas', async () => {
    const depot = creerDepotMemoire();
    let base;
    let fetch;
    let profils;
    ({ serveur, base, fetch, profils } = await demarrerApi(creerApp, { obtenirDepot: () => depot }));
    const [, sam] = profils;
    const { cle, profil: ancien } = await ancienAppareil(depot, { derive: false });
    await depot.enregistrerReglages(ancien, ['division'], false);
    const autreCle = nouvelleCle();
    const refus = await fetch(`${base}/api/profils/${sam}/rattachement`, json({ ancienProfil: ancien, cle: autreCle }));
    expect(refus.status).toBe(403);
    expect(await refus.json()).toMatchObject({ code: 'preuve-refusee' });
    expect(depot.contientDonnees(ancien)).toBe(true);

    expect((await fetch(`${base}/api/profils/${sam}/rattachement`, json({ ancienProfil: ancien, cle }))).status).toBe(200);
    expect(await (await fetch(`${base}/api/profils/${sam}/reglages`)).json()).toMatchObject({ operationsActives: ['division'], sons: false });
    expect((await depot.lire(sam)).niveaux.addition).toBe(2);
  });

  it('refus : identifiant seul (sans clé), clé illisible → 400 ; profil d’enfant actuel → 409 ; profil d’un autre compte → 403', async () => {
    const depot = creerDepotMemoire();
    let base;
    let fetch;
    let profils;
    ({ serveur, base, fetch, profils } = await demarrerApi(creerApp, { obtenirDepot: () => depot }));
    const [lou, sam] = profils;
    const { cle, profil: ancien } = await ancienAppareil(depot);
    for (const corps of [{ ancienProfil: ancien }, { ancienProfil: ancien, cle: 'courte' }, { ancienProfil: 'x', cle }, {}]) {
      const rep = await fetch(`${base}/api/profils/${lou}/rattachement`, json(corps));
      expect(rep.status, JSON.stringify(corps)).toBe(400);
      expect(await rep.json()).toMatchObject({ code: 'invalide' });
    }
    // un profil d'enfant actuel n'est jamais vidé, même avec une clé quelconque
    const actuel = await fetch(`${base}/api/profils/${lou}/rattachement`, json({ ancienProfil: sam, cle: nouvelleCle() }));
    expect(actuel.status).toBe(409);
    // une autre famille ne peut pas rattacher à un profil de ce compte
    const cookieB = await ouvrirSession(base);
    const autre = fetchAvecCookie(cookieB);
    expect((await autre(`${base}/api/profils/${lou}/rattachement`, json({ ancienProfil: ancien, cle }))).status).toBe(403);
    // sans session
    expect((await globalThis.fetch(`${base}/api/profils/${lou}/rattachement`, json({ ancienProfil: ancien, cle }))).status).toBe(401);
    // une autre famille peut, elle, rattacher à SON profil un ancien appareil dont elle a la clé
    const [profilB] = await creerProfils(base, cookieB, 1);
    expect((await autre(`${base}/api/profils/${profilB}/rattachement`, json({ ancienProfil: ancien, cle }))).status).toBe(200);
    expect(depot.contientDonnees(ancien)).toBe(false);
  });

  it('conflit laissé par la migration automatique : l’ancien profil non rattaché est récupéré ; celui déjà migré → 404', async () => {
    const depot = creerDepotMemoire();
    // deux anciens appareils jouent l'addition ; le plus récent sera rattaché par la migration
    const vieux = await ancienAppareil(depot, { derive: false, niveau: 2, bonnes: 4 });
    await depot.enregistrerReglages(vieux.profil, ['addition'], true);
    await new Promise((r) => setTimeout(r, 5));
    const recent = await ancienAppareil(depot, { niveau: 2, bonnes: 3 });
    let base;
    let fetch;
    let profils;
    ({ serveur, base, fetch, profils } = await demarrerApi(creerApp, { obtenirDepot: () => depot, profils: 1 }));
    const [premier] = profils;
    // migration faite à la création du premier profil (demarrerApi)
    expect(await depot.migrerDonneesSansProfil()).toMatchObject({ etat: 'deja-faite', profilId: premier });
    expect(depot.contientDonnees(vieux.profil)).toBe(true); // conflit : gardé sous son identifiant
    expect((await depot.lire(premier)).niveaux.addition).toBe(1);

    const rep = await fetch(`${base}/api/profils/${premier}/rattachement`, json({ ancienProfil: vieux.profil, cle: vieux.cle }));
    expect(rep.status).toBe(200);
    expect((await depot.lire(premier)).niveaux.addition).toBe(2);
    expect((await depot.lire(premier)).totaux.addition).toEqual({ bonnes: 7, exercices: 10 });
    expect(depot.contientDonnees(vieux.profil)).toBe(false);
    const deja = await fetch(`${base}/api/profils/${premier}/rattachement`, json({ ancienProfil: recent.profil, cle: recent.cle }));
    expect(deja.status).toBe(404);
  });

  it('deux demandes simultanées : chaque ancien document compté une seule fois', async () => {
    const depot = creerDepotMemoire();
    let base;
    let fetch;
    let profils;
    ({ serveur, base, fetch, profils } = await demarrerApi(creerApp, { obtenirDepot: () => depot }));
    const [lou] = profils;
    const { cle, profil: ancien } = await ancienAppareil(depot);
    const reps = await Promise.all([1, 2].map(() => fetch(`${base}/api/profils/${lou}/rattachement`, json({ ancienProfil: ancien, cle }))));
    expect(reps.map((r) => r.status).sort()).toEqual([200, 404]);
    expect((await depot.lire(lou)).totaux.addition).toEqual({ bonnes: 5, exercices: 5 });
  });
});
