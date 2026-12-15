// Mise à jour de l'application proposée au parent (story #247), sans texte affiché.
// Suit l'inscription du service worker : version en attente (`waiting`, ou version en cours d'installation qui le
// devient) → « disponible ». `mettreAJour()` envoie MESSAGE_ACTIVER à la version en attente (Workbox appelle alors
// skipWaiting) ; au changement de contrôleur (`controllerchange`), seule la page qui l'a demandé se recharge.
// Les autres onglets ouverts (espace enfant) ne sont jamais rechargés : la nouvelle version les sert au chargement
// suivant. Aucun échec n'est montré (l'application marche avec la version installée).
import { MESSAGE_ACTIVER, etatMiseAJour } from '../logique/miseAJour.js';

export function creerServiceMiseAJour({ fenetre = globalThis.window } = {}) {
  const sw = fenetre?.navigator?.serviceWorker;
  let inscription = null;
  let demandee = false;
  let arrete = false;
  const abonnes = new Set();

  const etat = () =>
    etatMiseAJour({ controlee: Boolean(sw?.controller), enAttente: Boolean(inscription?.waiting), demandee });
  const prevenir = () => {
    const courant = etat();
    for (const f of abonnes) f(courant);
  };
  const suivre = (worker) => worker?.addEventListener?.('statechange', prevenir);
  const surVersionTrouvee = () => {
    suivre(inscription?.installing);
    prevenir();
  };
  const surChangement = () => {
    if (demandee && !arrete) fenetre.location.reload();
  };

  const pret = Promise.resolve()
    .then(() => sw?.getRegistration?.())
    .then((r) => {
      if (arrete || !r) return null;
      inscription = r;
      r.addEventListener?.('updatefound', surVersionTrouvee);
      suivre(r.installing);
      prevenir();
      return r;
    })
    .catch(() => null);
  sw?.addEventListener?.('controllerchange', surChangement);

  return {
    etat,
    pret,
    abonner(f) {
      abonnes.add(f);
      return () => abonnes.delete(f);
    },
    /** Cherche une nouvelle version (le navigateur le fait aussi seul) ; résout l'état ensuite, jamais en échec. */
    chercher() {
      return pret
        .then((r) => r?.update?.())
        .catch(() => null)
        .then(() => etat());
    },
    /** Active la version en attente ; false s'il n'y en a pas. La page se recharge au changement de contrôleur. */
    mettreAJour() {
      const attente = inscription?.waiting;
      if (!attente || !sw?.controller) return false;
      demandee = true;
      attente.postMessage(MESSAGE_ACTIVER);
      prevenir();
      return true;
    },
    arreter() {
      arrete = true;
      inscription?.removeEventListener?.('updatefound', surVersionTrouvee);
      sw?.removeEventListener?.('controllerchange', surChangement);
      abonnes.clear();
    },
  };
}

let service = null;

/** Singleton : démarré à la première ouverture de la consultation parent. */
export function demarrerMiseAJour(fenetre = globalThis.window) {
  if (!service) service = creerServiceMiseAJour({ fenetre });
  return service;
}

/** Tests seulement : oublie le singleton (écouteurs retirés). */
export function reinitialiserMiseAJour() {
  service?.arreter();
  service = null;
}
