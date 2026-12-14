#!/usr/bin/env node
// Relais HTTP qui reproduit le proxy de l'environnement de test DevPilot : l'interface est consultée sous
// /test/les-maths-en-jouant/ et chaque requête arrive au service « web » SANS ce préfixe.
// Usage : node scripts/relais-prefixe.mjs <port d'écoute> <cible, ex. http://127.0.0.1:8090> [préfixe]
// Écoute sur 127.0.0.1 uniquement ; chemin hors préfixe → 404 ; « / » seul → redirection vers le préfixe.
// Utilisé par scripts/preuve-wsl2-redeploiement.sh (curl et tests Playwright contre les services démarrés).
import { request, createServer } from 'node:http';
import { fileURLToPath } from 'node:url';

export const PREFIXE = '/test/les-maths-en-jouant';

/** Chemin demandé au service web : préfixe retiré (« /test/x/assets/a.js » → « /assets/a.js »), null hors préfixe. */
export function cheminCible(url, prefixe = PREFIXE) {
  if (url === prefixe) return '/';
  if (!url.startsWith(`${prefixe}/`) && !url.startsWith(`${prefixe}?`)) return null;
  const reste = url.slice(prefixe.length);
  return reste.startsWith('?') ? `/${reste}` : reste;
}

/** Serveur relais vers `cible` (URL http sans chemin). */
export function creerRelais(cible, prefixe = PREFIXE) {
  const { hostname, port } = new URL(cible);
  return createServer((req, res) => {
    const chemin = cheminCible(req.url, prefixe);
    if (chemin === null) {
      if (req.url === '/') {
        res.writeHead(302, { Location: `${prefixe}/` });
      } else {
        res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      }
      res.end(req.url === '/' ? '' : 'Hors du préfixe de l’application\n');
      return;
    }
    const amont = request(
      { hostname, port, path: chemin, method: req.method, headers: { ...req.headers, host: `${hostname}:${port}` } },
      (reponse) => {
        res.writeHead(reponse.statusCode, reponse.headers);
        reponse.pipe(res);
      },
    );
    amont.on('error', (e) => {
      if (!res.headersSent) res.writeHead(502, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end(`Service web injoignable : ${e.code || e.message}\n`);
    });
    req.pipe(amont);
  });
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const [port, cible, prefixe = PREFIXE] = process.argv.slice(2);
  if (!/^\d+$/.test(port || '') || !/^http:\/\/[^/]+$/.test(cible || '')) {
    console.error('Usage : node scripts/relais-prefixe.mjs <port> <http://hôte:port> [préfixe]');
    process.exit(2);
  }
  creerRelais(cible, prefixe).listen(Number(port), '127.0.0.1', () => {
    console.log(`Relais prêt : http://127.0.0.1:${port}${prefixe}/ → ${cible}/`);
  });
}
