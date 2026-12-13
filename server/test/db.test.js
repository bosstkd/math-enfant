import { afterEach, describe, expect, it, vi } from 'vitest';
import { baseJoignable, connecter, fermer } from '../src/db.js';

// Faux client MongoDB : connexion réussie ou refusée, fermeture espionnée.
function fauxClient({ echec = false, ping = true } = {}) {
  return {
    connect: vi.fn(async () => {
      if (echec) throw new Error('injoignable');
    }),
    close: vi.fn(async () => {}),
    db: vi.fn(() => ({
      command: vi.fn(async () => {
        if (!ping) throw new Error('ping');
        return { ok: 1 };
      }),
    })),
  };
}

afterEach(() => fermer());

describe('Connexion MongoDB (db.js)', () => {
  it('sans URI : aucun client créé', async () => {
    const creerClient = vi.fn();
    expect(await connecter(undefined, { creerClient })).toBeNull();
    expect(creerClient).not.toHaveBeenCalled();
    expect(await baseJoignable()).toBe(false);
  });

  it('nouvelle tentative : le client précédent est fermé avant d’en créer un autre', async () => {
    const premier = fauxClient();
    const second = fauxClient();
    await connecter('mongodb://base', { creerClient: () => premier });
    expect(premier.close).not.toHaveBeenCalled();
    await connecter('mongodb://base', { creerClient: () => second });
    expect(premier.close).toHaveBeenCalledTimes(1);
    expect(second.close).not.toHaveBeenCalled();
    expect(await baseJoignable()).toBe(true);
    expect(second.db).toHaveBeenCalled();
  });

  it('connexion échouée : le client est fermé aussitôt et la base reste injoignable', async () => {
    const rate = fauxClient({ echec: true });
    await expect(connecter('mongodb://base', { creerClient: () => rate })).rejects.toThrow('injoignable');
    expect(rate.close).toHaveBeenCalledTimes(1);
    expect(await baseJoignable()).toBe(false);
  });

  it('essais successifs en échec puis succès : un seul client reste ouvert', async () => {
    const clients = [fauxClient({ echec: true }), fauxClient({ echec: true }), fauxClient()];
    let i = 0;
    const creerClient = () => clients[i++];
    for (let essai = 0; essai < 3; essai++) await connecter('mongodb://base', { creerClient }).catch(() => {});
    expect(clients.map((c) => c.close.mock.calls.length)).toEqual([1, 1, 0]);
  });

  it('fermer : ferme le client courant, puis base injoignable ; erreur de fermeture ignorée', async () => {
    const c = fauxClient();
    c.close.mockRejectedValueOnce(new Error('déjà fermé'));
    await connecter('mongodb://base', { creerClient: () => c });
    await expect(fermer()).resolves.toBeUndefined();
    expect(c.close).toHaveBeenCalledTimes(1);
    expect(await baseJoignable()).toBe(false);
    await expect(fermer()).resolves.toBeUndefined();
  });

  it('ping en échec : base injoignable', async () => {
    await connecter('mongodb://base', { creerClient: () => fauxClient({ ping: false }) });
    expect(await baseJoignable()).toBe(false);
  });
});
