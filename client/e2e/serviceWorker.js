// Aides communes aux tests navigateur du service worker (e2e/*.pwa.js, Chromium, `serviceWorkers: 'allow'`).
// Ce fichier n'est pas un test (testMatch = **/*.pwa.js).

/** Attend le service worker actif (état « activated ») de la page ; renvoie son état, son script et sa portée. */
export async function serviceWorkerActif(page) {
  return page.evaluate(async () => {
    const enregistrement = await navigator.serviceWorker.ready;
    const actif = enregistrement.active;
    // « ready » peut se résoudre pendant l'activation : on attend l'état final.
    if (actif.state !== 'activated') {
      await new Promise((fin) => actif.addEventListener('statechange', () => actif.state === 'activated' && fin()));
    }
    return { etat: enregistrement.active?.state, script: enregistrement.active?.scriptURL, portee: enregistrement.scope };
  });
}

/** Charge l'accueil, attend le service worker actif puis recharge : la page est alors contrôlée par lui. */
export async function pageControlee(page, adresse = './') {
  await page.goto(adresse);
  const actif = await serviceWorkerActif(page);
  await page.reload();
  await page.waitForFunction((script) => navigator.serviceWorker.controller?.scriptURL === script, actif.script);
  return actif;
}

/** Adresses (chemin + recherche) de toutes les entrées de tous les caches du navigateur. */
export async function entreesCaches(page) {
  return page.evaluate(async () => {
    const adresses = [];
    for (const nom of await caches.keys()) {
      for (const requete of await (await caches.open(nom)).keys()) adresses.push(requete.url);
    }
    return adresses;
  });
}

/**
 * Relais HTTP local (127.0.0.1, port libre) vers l'interface `cible`, même préfixe : il sert le vrai build, sauf
 * `sw.js` une fois `publier(texte)` appelé (nouvelle version de l'application). Playwright n'intercepte pas le
 * téléchargement du script d'un service worker par le navigateur : seul un serveur peut publier une mise à jour.
 */
export async function relaisAvecMiseAJour(cible, fichierServiceWorker) {
  const etat = { suivante: null, telechargements: 0 };
  const { createServer } = await import('node:http');
  const serveur = createServer(async (req, res) => {
    try {
      const url = new URL(req.url, cible);
      if (url.pathname.endsWith(`/${fichierServiceWorker}`)) etat.telechargements += 1;
      if (etat.suivante && url.pathname.endsWith(`/${fichierServiceWorker}`)) {
        res.writeHead(200, { 'content-type': 'text/javascript', 'cache-control': 'no-cache' });
        res.end(etat.suivante);
        return;
      }
      const rep = await fetch(url, { method: req.method, headers: { accept: req.headers.accept ?? '*/*' } });
      const entetes = {};
      const retirees = ['content-encoding', 'content-length', 'transfer-encoding', 'connection'];
      rep.headers.forEach((valeur, nom) => !retirees.includes(nom) && (entetes[nom] = valeur));
      res.writeHead(rep.status, entetes);
      res.end(Buffer.from(await rep.arrayBuffer()));
    } catch {
      res.writeHead(502);
      res.end();
    }
  });
  await new Promise((pret) => serveur.listen(0, '127.0.0.1', pret));
  return {
    url: `http://127.0.0.1:${serveur.address().port}${new URL(cible).pathname}`,
    etat,
    publier: (texte) => {
      etat.suivante = texte;
      etat.telechargements = 0;
    },
    fermer: () => {
      serveur.closeAllConnections();
      return new Promise((fin) => serveur.close(fin));
    },
  };
}
