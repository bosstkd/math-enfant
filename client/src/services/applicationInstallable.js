// Service worker de l'application installable (story #244), sans texte affiché.
// Enregistré seulement dans le build de production (`production` = import.meta.env.PROD) et si le navigateur le
// permet ; jamais en développement ni dans les tests jsdom. Échec silencieux (l'application marche sans lui).
// Le fichier sw.js (vite-plugin-pwa, client/pwa.js) n'appelle ni skipWaiting ni clientsClaim : il contrôle la page
// à partir du chargement suivant, et une nouvelle version attend la fermeture de tous les onglets, ou que le parent
// touche « Mettre à jour » dans le mode parent (services/miseAJour.js, story #247).
export const FICHIER_SERVICE_WORKER = 'sw.js';

export function enregistrerServiceWorker({ production, base = '/', navigateur = globalThis.navigator } = {}) {
  if (!production || !navigateur?.serviceWorker?.register) return null;
  return navigateur.serviceWorker.register(`${base}${FICHIER_SERVICE_WORKER}`, { scope: base }).catch(() => null);
}
