// Version de MongoDB, unique dans tout le dépôt : ligne `FROM mongo:<version>` de mongo/Dockerfile (image construite
// par les deux fichiers Compose ; source unique) — docker-compose*.yml, la CI et le mongod temporaire des tests
// (MONGOMS_VERSION, server/e2e/mongoTemporaire.js) doivent s'y aligner, voir test/deploiement.test.js et
// test/referencesMongo.test.js.
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const racine = join(dirname(fileURLToPath(import.meta.url)), '..', '..');

/** Digest de l'index multi-architecture de mongo:4.4.29 sur Docker Hub (story #219 : image figée par digest). */
export const DIGEST_MONGO = 'sha256:52c42cbab240b3c5b1748582cc13ef46d521ddacae002bbbda645cebed270ec0';

/** Version complète d'une image « mongo:<x.y.z>[@sha256:…] » (null si tag absent, partiel ou « latest »). */
export const versionImage = (image) => /^mongo:(\d+\.\d+\.\d+)(?:@sha256:[0-9a-f]{64})?$/.exec(image ?? '')?.[1] ?? null;

/** Digest d'une image « mongo:<tag>@sha256:… » (null si l'image n'est pas figée). */
export const digestImage = (image) => /^mongo:[\w.-]+@(sha256:[0-9a-f]{64})$/.exec(image ?? '')?.[1] ?? null;

/** Image figée attendue partout : « mongo:4.4.29@sha256:… ». */
export const imageMongoFigee = () => `mongo:${versionMongoProduction()}@${DIGEST_MONGO}`;

/** Image de base de mongo/Dockerfile (« mongo:4.4.29@sha256:… »). */
export const imageMongoProduction = () => /^FROM (\S+)$/m.exec(readFileSync(join(racine, 'mongo', 'Dockerfile'), 'utf8'))?.[1] ?? null;

export const versionMongoProduction = () => versionImage(imageMongoProduction());
