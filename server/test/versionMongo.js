// Version majeure de MongoDB en production : ligne `FROM mongo:<n>` de mongo/Dockerfile (image construite par les
// deux fichiers Compose ; source unique) — docker-compose*.yml, la CI et le mongod temporaire des tests doivent s'y
// aligner, voir test/deploiement.test.js.
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const racine = join(dirname(fileURLToPath(import.meta.url)), '..', '..');

export const majeureImage = (image) => {
  const m = /^mongo:(\d+)(?:\.\d+)*$/.exec(image ?? '');
  return m ? Number(m[1]) : null;
};

/** Image de base de mongo/Dockerfile (« mongo:8 »). */
export const imageMongoProduction = () => /^FROM (\S+)$/m.exec(readFileSync(join(racine, 'mongo', 'Dockerfile'), 'utf8'))?.[1] ?? null;

export const majeureMongoProduction = () => majeureImage(imageMongoProduction());
