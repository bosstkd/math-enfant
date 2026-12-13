// Contrôle de santé du conteneur « api » (healthcheck Docker Compose) :
// l'API répond sur /api/sante et, si une base est configurée (MONGODB_URI), MongoDB est connecté.
// Usage : node src/verifierSante.js  → code 0 si prêt, 1 sinon.
import { fileURLToPath } from 'node:url';

export async function verifierSante({ port = 3000, exigerBase = true, obtenir = fetch, delaiMs = 2000 } = {}) {
  try {
    const reponse = await obtenir(`http://127.0.0.1:${port}/api/sante`, { signal: AbortSignal.timeout(delaiMs) });
    if (!reponse.ok) return false;
    const sante = await reponse.json();
    return sante?.statut === 'ok' && (!exigerBase || sante.base === 'connectee');
  } catch {
    return false;
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const pret = await verifierSante({
    port: Number(process.env.PORT) || 3000,
    exigerBase: Boolean(process.env.MONGODB_URI),
  });
  process.exit(pret ? 0 : 1);
}
