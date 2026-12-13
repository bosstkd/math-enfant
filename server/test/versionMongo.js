// Version majeure de MongoDB en production : image `mongo:<n>` du service « mongo » de docker-compose.devpilot.yml
// (source unique ; docker-compose.yml, la CI et le mongod temporaire des tests doivent s'y aligner, voir
// test/deploiement.test.js).
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parse } from 'yaml';

const racine = join(dirname(fileURLToPath(import.meta.url)), '..', '..');

export const majeureImage = (image) => {
  const m = /^mongo:(\d+)(?:\.\d+)*$/.exec(image ?? '');
  return m ? Number(m[1]) : null;
};

export function majeureMongoProduction() {
  const compose = parse(readFileSync(join(racine, 'docker-compose.devpilot.yml'), 'utf8'));
  return majeureImage(compose.services.mongo.image);
}
