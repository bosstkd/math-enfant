// Version de MongoDB, unique dans tout le dépôt : ligne `FROM mongo:<version>` de mongo/Dockerfile (image construite
// par les deux fichiers Compose ; source unique) — docker-compose*.yml, la CI et le mongod temporaire des tests
// (MONGOMS_VERSION, server/e2e/mongoTemporaire.js) doivent s'y aligner, voir test/deploiement.test.js et
// test/referencesMongo.test.js.
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const racine = join(dirname(fileURLToPath(import.meta.url)), '..', '..');

/** Version complète d'une image « mongo:<x.y.z> » (null si tag absent, partiel ou « latest »). */
export const versionImage = (image) => /^mongo:(\d+\.\d+\.\d+)$/.exec(image ?? '')?.[1] ?? null;

/** Image de base de mongo/Dockerfile (« mongo:4.4.29 »). */
export const imageMongoProduction = () => /^FROM (\S+)$/m.exec(readFileSync(join(racine, 'mongo', 'Dockerfile'), 'utf8'))?.[1] ?? null;

export const versionMongoProduction = () => versionImage(imageMongoProduction());
