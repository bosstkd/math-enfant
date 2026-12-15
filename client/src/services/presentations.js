import { ecrire, lire } from './progression.js';

// Présentations des jeux déjà vues (simple état d'interface, gardé dans le navigateur, non envoyé au serveur) :
// { [idJeu]: true }. Jeux concernés : `boutique`, `marche`, `monnaie`, `panier-sachets`, `panier-partage`, `grenouille-addition`, `grenouille-soustraction`, `balance-addition`, `balance-soustraction`, `dizaines`.
export const CLE_PRESENTATIONS = 'maths-en-jouant.presentations';

function vues() {
  try {
    const brut = JSON.parse(lire(CLE_PRESENTATIONS) ?? '{}');
    return brut && typeof brut === 'object' && !Array.isArray(brut) ? brut : {};
  } catch {
    return {};
  }
}

export const presentationVue = (jeu) => vues()[jeu] === true;

export function marquerPresentationVue(jeu) {
  ecrire(CLE_PRESENTATIONS, JSON.stringify({ ...vues(), [jeu]: true }));
}
