// Mise à jour de l'application (story #247), règle pure. Le service worker (client/pwa.js) n'appelle jamais
// skipWaiting de lui-même : une nouvelle version téléchargée attend. Elle n'est proposée qu'au parent (mode parent,
// après le contrôle) : jamais de message dans l'espace enfant ni de rechargement pendant une partie.
export const ETATS_MISE_A_JOUR = ['aJour', 'disponible', 'enCours'];
// Message compris par le service worker de Workbox (generateSW sans skipWaiting) : il active la version en attente.
export const MESSAGE_ACTIVER = Object.freeze({ type: 'SKIP_WAITING' });

/**
 * - `controlee` : la page est servie par une version installée (sinon il ne s'agit pas d'une mise à jour mais de la
 *   première installation) ;
 * - `enAttente` : une nouvelle version est installée et attend ;
 * - `demandee` : le parent a touché « Mettre à jour ».
 */
export function etatMiseAJour({ controlee = false, enAttente = false, demandee = false } = {}) {
  if (!controlee || !enAttente) return 'aJour';
  return demandee ? 'enCours' : 'disponible';
}
