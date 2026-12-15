// Story #218 : version du serveur MongoDB visé par MONGODB_URI_E2E (conteneur mongo:4.4.29 de scripts/mongo-e2e.sh),
// lue par buildInfo avec la fonction même de l'API e2e (verifierVersionServeur) et exigée en « 4.4. ».
// Lancé par scripts/preuve-mongodb-44.sh (poste WSL2 du décideur) ; sauté sans MONGODB_URI_E2E (suite ordinaire,
// image des tests), sauf VERSION_E2E_OBLIGATOIRE=1 qui exige la variable.
import { MongoClient } from 'mongodb';
import { describe, expect, it } from 'vitest';
import { verifierVersionServeur } from '../e2e/apiE2e.js';

const uri = process.env.MONGODB_URI_E2E;
const obligatoire = process.env.VERSION_E2E_OBLIGATOIRE === '1';

describe('MongoDB des tests e2e (MONGODB_URI_E2E) : version réelle', () => {
  it.runIf(obligatoire && !uri)('VERSION_E2E_OBLIGATOIRE=1 exige MONGODB_URI_E2E', () => {
    expect.fail('VERSION_E2E_OBLIGATOIRE=1 : MONGODB_URI_E2E doit viser le conteneur mongo (scripts/mongo-e2e.sh demarrer).');
  });

  it.skipIf(!uri)('buildInfo du serveur visé commence par « 4.4. »', async () => {
    const client = new MongoClient(uri, { serverSelectionTimeoutMS: 10_000 });
    try {
      await client.connect();
      // Écrit hors console : Vitest masque les console.* des tests réussis ; la preuve relit cette ligne.
      const version = await verifierVersionServeur(client.db(), (ligne) => process.stdout.write(`${ligne}\n`));
      expect(version).toMatch(/^4\.4\./);
    } finally {
      await client.close();
    }
  }, 30_000);
});
