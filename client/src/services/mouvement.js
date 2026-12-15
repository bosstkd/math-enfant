// Préférence « réduire les animations » de l'appareil (prefers-reduced-motion), sans texte affiché.
// Navigateur sans matchMedia (ou tests jsdom) : mouvement non réduit.
export const REQUETE_MOUVEMENT_REDUIT = '(prefers-reduced-motion: reduce)';

function requete(fenetre = globalThis.window) {
  try {
    return typeof fenetre?.matchMedia === 'function' ? fenetre.matchMedia(REQUETE_MOUVEMENT_REDUIT) : null;
  } catch {
    return null;
  }
}

export function mouvementReduit(fenetre) {
  return Boolean(requete(fenetre)?.matches);
}

// Suit les changements de la préférence ; renvoie la fonction d'arrêt.
export function suivreMouvementReduit(rappel, fenetre) {
  const liste = requete(fenetre);
  if (!liste) return () => {};
  const suivre = () => rappel(Boolean(liste.matches));
  if (typeof liste.addEventListener === 'function') {
    liste.addEventListener('change', suivre);
    return () => liste.removeEventListener('change', suivre);
  }
  liste.addListener?.(suivre);
  return () => liste.removeListener?.(suivre);
}
