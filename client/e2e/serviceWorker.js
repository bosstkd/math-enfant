// Aides communes aux tests navigateur du service worker (e2e/*.pwa.js, `serviceWorkers: 'allow'` ; horsConnexion.pwa.js
// dans Chromium, Firefox et WebKit : aucune aide propre à un moteur).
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
 * API simulée côté serveur, avec un vrai état : PUT progression enregistre la série, GET progression la relit
 * (en-tête `x-lecture-serveur` = numéro de lecture). Servie par le relais : elle voit donc aussi les requêtes faites
 * par le service worker, dans les trois moteurs (Playwright n'intercepte celles-ci que dans Chromium).
 */
export function apiAvecEtat() {
  const etat = { niveaux: {}, series: {}, totaux: {}, lectures: 0, envois: [] };
  const repondre = (methode, chemin, corps) => {
    const put = /\/progression\/([a-z]+)$/.exec(chemin);
    if (methode === 'PUT' && put) {
      const { niveau, serie } = JSON.parse(corps || '{}');
      const op = put[1];
      etat.envois.push({ op, niveau, serie });
      etat.niveaux[op] = Math.max(etat.niveaux[op] ?? 1, niveau);
      if (serie) {
        etat.series[op] = { niveau: serie.niveau, bonnes: serie.bonnes, le: serie.le };
        const t = etat.totaux[op] ?? { bonnes: 0, exercices: 0 };
        etat.totaux[op] = { bonnes: t.bonnes + serie.bonnes, exercices: t.exercices + 5 };
      }
      return { statut: 200, corps: {} };
    }
    if (methode === 'GET' && /\/progression$/.test(chemin)) {
      etat.lectures += 1;
      const { niveaux, series, totaux, lectures } = etat;
      return { statut: 200, corps: { profilId: 'simule', niveaux, series, totaux }, entetes: { 'x-lecture-serveur': String(lectures) } };
    }
    // compte parent connecté (story #255) : session du parent ouverte sur cet appareil
    if (methode === 'GET' && /\/api\/session$/.test(chemin)) return { statut: 200, corps: { email: 'parent@exemple.fr' } };
    return { statut: 404, corps: {} };
  };
  return { etat, repondre };
}

// Connexion fermée après **chaque** réponse (API, fichiers du build, sw.js, 502) : aucune connexion inactive ne reste
// dans le pool du navigateur. Story #262 ne le faisait que pour l'API ; une connexion gardée d'un fichier du build,
// détruite par `couper()`, pouvait être réutilisée par WebKit au retour du réseau : le premier envoi relancé par
// `online` échouait et la série n'était renvoyée qu'au renvoi périodique (15 s), après le délai d'`expect.poll`
// (hypothèse de la story #266, gardée par précaution). Cause réelle du WebKit rouge des runs 91/94/102 (story #299) :
// `navigator.onLine` faux sur un hôte sans route par défaut — voir RESEAU_NAVIGATEURS de playwright.config.js.
export const FERMER = Object.freeze({ connection: 'close' });

/**
 * Relais HTTP local (127.0.0.1, port libre, origine propre à chaque test) vers l'interface `cible`, même préfixe :
 * il sert le vrai build et l'API simulée (`api`, chemins contenant `/api/`).
 * - `couper()` : serveur injoignable (connexions refusées puis fermées, celles déjà ouvertes comprises), comme un
 *   appareil sans réseau ; `retablir()` le rouvre. Même modèle dans les trois moteurs : le mode hors ligne émulé de
 *   Firefox et de WebKit (`context.setOffline`) bloque la navigation avant le service worker, contrairement à un
 *   vrai appareil sans réseau.
 * - `publier(texte)` : sert ce texte à la place de `sw.js` (nouvelle version de l'application). Playwright
 *   n'intercepte pas le téléchargement du script d'un service worker : seul un serveur peut publier une mise à jour.
 */
export async function relaisApplication(cible, { fichierServiceWorker = 'sw.js', api = apiAvecEtat() } = {}) {
  const etat = { suivante: null, telechargements: 0, coupe: false, requetes: 0 };
  const connexions = new Set();
  const { createServer } = await import('node:http');
  const serveur = createServer(async (req, res) => {
    if (etat.coupe) {
      req.socket.destroy();
      return;
    }
    etat.requetes += 1;
    try {
      const url = new URL(req.url, cible);
      if (url.pathname.includes('/api/')) {
        const morceaux = [];
        for await (const m of req) morceaux.push(m);
        const { statut, corps, entetes = {} } = api.repondre(req.method, url.pathname, Buffer.concat(morceaux).toString());
        res.writeHead(statut, { 'content-type': 'application/json', 'cache-control': 'no-store', ...FERMER, ...entetes });
        res.end(JSON.stringify(corps));
        return;
      }
      if (url.pathname.endsWith(`/${fichierServiceWorker}`)) etat.telechargements += 1;
      if (etat.suivante && url.pathname.endsWith(`/${fichierServiceWorker}`)) {
        res.writeHead(200, { 'content-type': 'text/javascript', 'cache-control': 'no-cache', ...FERMER });
        res.end(etat.suivante);
        return;
      }
      const rep = await fetch(url, { method: req.method, headers: { accept: req.headers.accept ?? '*/*' } });
      const entetes = {};
      const retirees = ['content-encoding', 'content-length', 'transfer-encoding', 'connection'];
      rep.headers.forEach((valeur, nom) => !retirees.includes(nom) && (entetes[nom] = valeur));
      res.writeHead(rep.status, { ...entetes, ...FERMER });
      res.end(Buffer.from(await rep.arrayBuffer()));
    } catch {
      res.writeHead(502, FERMER);
      res.end();
    }
  });
  serveur.on('connection', (s) => {
    if (etat.coupe) return s.destroy();
    connexions.add(s);
    s.on('close', () => connexions.delete(s));
  });
  await new Promise((pret) => serveur.listen(0, '127.0.0.1', pret));
  return {
    url: `http://127.0.0.1:${serveur.address().port}${new URL(cible).pathname}`,
    etat,
    api: api.etat,
    couper: () => {
      etat.coupe = true;
      for (const s of connexions) s.destroy();
    },
    retablir: () => {
      etat.coupe = false;
    },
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
