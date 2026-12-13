import { describe, expect, it, vi } from 'vitest';
import {
  CLE_NIVEAUX,
  CLE_PROFIL,
  enregistrerNiveau,
  niveauLocal,
  niveauxLocaux,
  obtenirProfil,
  synchroniserNiveaux,
} from '../src/services/progression.js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const reponseJson = (corps, status = 200) => Promise.resolve(new Response(JSON.stringify(corps), { status }));

describe('Profil anonyme', () => {
  it('génère un identifiant aléatoire (UUID), sans nom, et le réutilise', () => {
    const id = obtenirProfil();
    expect(id).toMatch(UUID);
    expect(localStorage.getItem(CLE_PROFIL)).toBe(id);
    expect(obtenirProfil()).toBe(id);
  });

  it('remplace un identifiant illisible', () => {
    localStorage.setItem(CLE_PROFIL, 'Léa');
    expect(obtenirProfil()).toMatch(UUID);
  });
});

describe('Niveaux enregistrés', () => {
  it('niveau 1 par défaut pour chaque opération', () => {
    expect(niveauxLocaux()).toEqual({ addition: 1, soustraction: 1, multiplication: 1, division: 1 });
  });

  it('valeurs corrompues : ramenées entre 1 et 3', () => {
    localStorage.setItem(CLE_NIVEAUX, '{"addition": 9, "division": "x"}');
    expect(niveauLocal('addition')).toBe(3);
    expect(niveauLocal('division')).toBe(1);
    localStorage.setItem(CLE_NIVEAUX, 'pas du json');
    expect(niveauLocal('addition')).toBe(1);
  });

  it('enregistrerNiveau garde le niveau localement et l’envoie à l’API (chemin relatif)', async () => {
    fetch.mockImplementation(() => reponseJson({ niveau: 2 }));
    await enregistrerNiveau('addition', 2);
    expect(niveauLocal('addition')).toBe(2);
    const [url, options] = fetch.mock.calls[0];
    expect(url).toBe(`/api/profils/${obtenirProfil()}/progression/addition`);
    expect(options.method).toBe('PUT');
    expect(JSON.parse(options.body)).toEqual({ niveau: 2 });
  });

  it('jamais de rétrogradation : un niveau plus bas ne remplace pas le niveau atteint', async () => {
    await enregistrerNiveau('soustraction', 3);
    expect(await enregistrerNiveau('soustraction', 1)).toBe(3);
    expect(niveauLocal('soustraction')).toBe(3);
  });

  it('hors ligne : le niveau reste enregistré dans le navigateur', async () => {
    await expect(enregistrerNiveau('division', 2)).resolves.toBe(2);
    expect(niveauLocal('division')).toBe(2);
  });

  it('synchroniserNiveaux récupère le niveau du serveur et garde le plus haut', async () => {
    localStorage.setItem(CLE_NIVEAUX, JSON.stringify({ addition: 3 }));
    fetch.mockImplementation(() => reponseJson({ niveaux: { addition: 1, multiplication: 2 } }));
    expect(await synchroniserNiveaux()).toEqual({ addition: 3, soustraction: 1, multiplication: 2, division: 1 });
    expect(fetch.mock.calls[0][0]).toBe(`/api/profils/${obtenirProfil()}/progression`);
  });

  it('synchroniserNiveaux sans API : niveaux locaux', async () => {
    localStorage.setItem(CLE_NIVEAUX, JSON.stringify({ division: 2 }));
    expect((await synchroniserNiveaux()).division).toBe(2);
    fetch.mockImplementation(() => reponseJson({ erreur: 'x' }, 503));
    expect((await synchroniserNiveaux()).division).toBe(2);
  });

  it('stockage du navigateur indisponible : pas de plantage', async () => {
    const espion = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('quota');
    });
    try {
      expect(obtenirProfil()).toMatch(UUID);
      await expect(enregistrerNiveau('addition', 2)).resolves.toBe(2);
    } finally {
      espion.mockRestore();
    }
  });
});
