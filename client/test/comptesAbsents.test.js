// Story #282 : séries, autocollants et réglages en attente d'un compte qui ne revient plus sur l'appareil — oubliés
// après DELAI_COMPTE_ABSENT_MS (90 jours sans être vu), jamais ceux du compte connu de l'appareil.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DELAI_COMPTE_ABSENT_MS, JOUR_MS, comptesAbsents, vusValides } from '../src/logique/comptesAbsents.js';
import { envoisAlbumEnAttente, gagnerAutocollant } from '../src/services/album.js';
import {
  CLE_COMPTES_VUS, compteDuProfil, comptesVus, rattacherProfils, retenirCompte,
} from '../src/services/compteAppareil.js';
import { oublierComptesAbsents } from '../src/services/comptesAbsents.js';
import { joueurActif, joueursMemorises, profilsDeLAppareil } from '../src/services/joueurs.js';
import { cleParties, ecrirePartie } from '../src/services/parties.js';
import { enregistrerNiveau, envoisEnAttente } from '../src/services/progression.js';
import { relancerEnvois } from '../src/services/renvoi.js';
import { AUTRE_JOUEUR, JOUEUR_TEST, PROFIL_TEST, jouerAvecProfil } from './joueurTest.js';

const COMPTE_A = '65a1b2c3d4e5f60718293a4b';
const COMPTE_B = '65a1b2c3d4e5f60718293a4c';
const T0 = Date.UTC(2026, 0, 10);

afterEach(() => vi.restoreAllMocks());

describe('Règle des comptes absents (logique pure)', () => {
  it('90 jours ; jamais le compte connu, ni un compte sans date, ni une date dans le futur', () => {
    expect(DELAI_COMPTE_ABSENT_MS).toBe(90 * JOUR_MS);
    const vus = { a: T0, b: T0, c: T0 + 200 * JOUR_MS };
    const maintenant = T0 + DELAI_COMPTE_ABSENT_MS + 1;
    expect(comptesAbsents({ vus, comptes: ['a', 'b', 'c', 'd', 'a'], connu: 'b', maintenant })).toEqual(['a']);
    expect(comptesAbsents({ vus, comptes: ['a'], connu: null, maintenant: T0 + DELAI_COMPTE_ABSENT_MS })).toEqual([]);
    expect(vusValides({ a: 1, b: 'x', '': 2, c: -1 })).toEqual({ a: 1 });
    expect(vusValides([1])).toEqual({});
  });
});

// Appareil : le compte A y a joué hors ligne (série + autocollant + partie en cours), puis le compte B s'y connecte.
async function appareilPrete() {
  vi.spyOn(Date, 'now').mockReturnValue(T0);
  retenirCompte(COMPTE_A);
  rattacherProfils([PROFIL_TEST], COMPTE_A);
  jouerAvecProfil(JOUEUR_TEST);
  await enregistrerNiveau('addition', 1, { niveau: 1, bonnes: 4 }); // hors ligne (fetch simulé) : reste en file
  gagnerAutocollant(() => 0);
  ecrirePartie('calcul-addition', { niveau: 1, serie: [], index: 2, premiers: [] });
  expect(envoisEnAttente(PROFIL_TEST)).toHaveLength(1);
  expect(envoisAlbumEnAttente(PROFIL_TEST)).toHaveLength(1);
  retenirCompte(COMPTE_B);
  jouerAvecProfil(AUTRE_JOUEUR);
  rattacherProfils([AUTRE_JOUEUR.id], COMPTE_B);
}

describe('Oubli des comptes absents sur l’appareil', () => {
  it('compte vu à la connexion et à chaque série d’un de ses profils', async () => {
    await appareilPrete();
    expect(comptesVus()).toEqual({ [COMPTE_A]: T0, [COMPTE_B]: T0 });
    vi.spyOn(Date, 'now').mockReturnValue(T0 + 10 * JOUR_MS);
    jouerAvecProfil(JOUEUR_TEST);
    await enregistrerNiveau('addition', 1, { niveau: 1, bonnes: 2 });
    expect(comptesVus()[COMPTE_A]).toBe(T0 + 10 * JOUR_MS);
  });

  it('moins de 90 jours : rien n’est oublié, la file attend son compte', async () => {
    await appareilPrete();
    expect(oublierComptesAbsents(T0 + DELAI_COMPTE_ABSENT_MS)).toEqual({ comptes: [], profils: [] });
    expect(envoisEnAttente(PROFIL_TEST)).toHaveLength(1);
  });

  it('plus de 90 jours sans être vu : séries, autocollants, parties et rattachement du profil oubliés ; autre compte gardé', async () => {
    await appareilPrete();
    const r = oublierComptesAbsents(T0 + DELAI_COMPTE_ABSENT_MS + 1);
    expect(r).toEqual({ comptes: [COMPTE_A], profils: [PROFIL_TEST] });
    expect(envoisEnAttente(PROFIL_TEST)).toEqual([]);
    expect(envoisAlbumEnAttente(PROFIL_TEST)).toEqual([]);
    expect(localStorage.getItem(cleParties(PROFIL_TEST))).toBeNull();
    expect(compteDuProfil(PROFIL_TEST)).toBeNull();
    expect(profilsDeLAppareil()).not.toContain(PROFIL_TEST);
    expect(joueursMemorises().map((j) => j.id)).toEqual([AUTRE_JOUEUR.id]);
    expect(joueurActif()?.id).toBe(AUTRE_JOUEUR.id);
    expect(comptesVus()).toEqual({ [COMPTE_B]: T0 });
    expect(compteDuProfil(AUTRE_JOUEUR.id)).toBe(COMPTE_B); // compte connu : jamais oublié, même ancien
  });

  it('le compte connu de l’appareil n’est jamais oublié (session expirée depuis longtemps)', async () => {
    await appareilPrete();
    retenirCompte(COMPTE_A); // A revient : il est de nouveau le compte connu
    expect(oublierComptesAbsents(T0 + 400 * JOUR_MS).comptes).toEqual([COMPTE_B]);
    expect(envoisEnAttente(PROFIL_TEST)).toHaveLength(1);
  });

  it('compte sans date (données d’une version précédente) : son délai commence à sa découverte', async () => {
    await appareilPrete();
    localStorage.removeItem(CLE_COMPTES_VUS);
    expect(oublierComptesAbsents(T0 + 400 * JOUR_MS).comptes).toEqual([]);
    expect(comptesVus()[COMPTE_A]).toBe(T0 + 400 * JOUR_MS);
    expect(oublierComptesAbsents(T0 + 491 * JOUR_MS).comptes).toEqual([COMPTE_A]);
  });

  it('le renvoi automatique oublie les comptes absents avant de relancer les files', async () => {
    await appareilPrete();
    vi.spyOn(Date, 'now').mockReturnValue(T0 + DELAI_COMPTE_ABSENT_MS + JOUR_MS);
    await relancerEnvois();
    expect(envoisEnAttente(PROFIL_TEST)).toEqual([]);
    expect(compteDuProfil(PROFIL_TEST)).toBeNull();
  });
});
