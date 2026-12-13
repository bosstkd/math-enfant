// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { AUTOCOLLANTS, IDS_AUTOCOLLANTS } from '../src/data/autocollants.js';
import { DESSINS } from '../src/components/Dessin.jsx';
import {
  NOMBRE_AUTOCOLLANTS,
  ajouterAutocollant,
  albumComplet,
  albumValide,
  autocollantsGagnes,
  choisirAutocollant,
  fusionnerAlbum,
  manquants,
} from '../src/logique/album.js';

const tirages = (n) => Array.from({ length: n }, (_, i) => () => i / n);
const albumAvec = (ids) => Object.fromEntries(ids.map((id) => [id, 1]));

describe('Collection d’autocollants', () => {
  it('24 autocollants illustrés, identifiants uniques', () => {
    expect(NOMBRE_AUTOCOLLANTS).toBe(24);
    expect(new Set(IDS_AUTOCOLLANTS).size).toBe(24);
    for (const a of AUTOCOLLANTS) {
      expect(a.id).toMatch(/^[a-z-]+$/);
      expect(DESSINS[a.dessin], a.id).toBeTypeOf('function');
      expect(a.nom.length).toBeGreaterThan(0);
      expect(a.couleur).toMatch(/^#[0-9a-f]{6}$/);
    }
  });
});

describe('Règle d’attribution', () => {
  it('série terminée : 1 autocollant ; série abandonnée : 0', () => {
    expect(autocollantsGagnes({ repondues: 5, total: 5 })).toBe(1);
    for (const repondues of [0, 1, 2, 3, 4]) expect(autocollantsGagnes({ repondues, total: 5 })).toBe(0);
    expect(autocollantsGagnes({ repondues: 0, total: 0 })).toBe(0);
  });

  it('le score ne compte jamais : la règle ne reçoit ni bonnes réponses ni réussite', () => {
    expect(autocollantsGagnes({ repondues: 5, total: 5, bonnes: 0 })).toBe(autocollantsGagnes({ repondues: 5, total: 5, bonnes: 5 }));
    // choisirAutocollant(album, aleatoire) : aucun paramètre de score
    expect(choisirAutocollant.length).toBeLessThanOrEqual(2);
  });

  it('tous les autocollants peuvent sortir dès la première série (aucun réservé aux bonnes réponses)', () => {
    const sortis = new Set(tirages(240).map((a) => choisirAutocollant({}, a)));
    expect([...sortis].sort()).toEqual([...IDS_AUTOCOLLANTS].sort());
  });

  it('les autocollants manquants sortent en priorité', () => {
    const possedes = IDS_AUTOCOLLANTS.slice(0, 20);
    const album = albumAvec(possedes);
    for (const a of tirages(100)) expect(possedes).not.toContain(choisirAutocollant(album, a));
    // un seul manquant : il sort à coup sûr
    const presqueComplet = albumAvec(IDS_AUTOCOLLANTS.filter((id) => id !== 'licorne'));
    for (const a of [() => 0, () => 0.5, () => 0.999999]) expect(choisirAutocollant(presqueComplet, a)).toBe('licorne');
  });

  it('24 séries terminées remplissent l’album sans doublon, puis des doublons peuvent sortir', () => {
    let album = {};
    for (let i = 0; i < 24; i++) album = ajouterAutocollant(album, choisirAutocollant(album, Math.random));
    expect(albumComplet(album)).toBe(true);
    expect(Object.values(album).every((n) => n === 1)).toBe(true);
    const doublon = choisirAutocollant(album, () => 0.5);
    expect(IDS_AUTOCOLLANTS).toContain(doublon);
    expect(ajouterAutocollant(album, doublon)[doublon]).toBe(2);
  });

  it('hasard hors bornes : reste dans la collection', () => {
    expect(IDS_AUTOCOLLANTS).toContain(choisirAutocollant({}, () => 1));
    expect(IDS_AUTOCOLLANTS).toContain(choisirAutocollant({}, () => -1));
  });
});

describe('Album stocké', () => {
  it('albumValide écarte inconnus et nombres invalides', () => {
    expect(albumValide({ soleil: 2, inconnu: 3, lune: 0, chat: 1.5, chien: '1' })).toEqual({ soleil: 2 });
    expect(albumValide(null)).toEqual({});
    expect(albumValide([1])).toEqual({});
    expect(manquants({ soleil: 1 })).toHaveLength(23);
  });

  it('fusion sans horloge : serveur + en attente, ou local s’il en compte plus', () => {
    expect(fusionnerAlbum({ soleil: 1 }, { lune: 2 }, {})).toEqual({ soleil: 1, lune: 2 });
    expect(fusionnerAlbum({ soleil: 2 }, { soleil: 1 }, { soleil: 1 })).toEqual({ soleil: 2 });
    expect(fusionnerAlbum({ soleil: 1 }, { soleil: 3 }, { soleil: 1 })).toEqual({ soleil: 4 });
    expect(fusionnerAlbum({ soleil: 5 }, { soleil: 1 }, {})).toEqual({ soleil: 5 });
    expect(fusionnerAlbum({}, null, undefined)).toEqual({});
  });
});
