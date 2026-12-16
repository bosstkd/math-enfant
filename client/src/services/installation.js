// Invite d'installation du navigateur (story #245), sans texte affiché.
// `demarrerInstallation()` est appelé par main.jsx AVANT le premier rendu : beforeinstallprompt est intercepté
// (preventDefault → aucun bandeau ni mini-barre du navigateur dans l'espace enfant) et mis en attente ; seul le
// bouton du mode parent (components/InstallerApplication.jsx, après le contrôle parental) le déclenche.
// appinstalled → état « installee » (bouton et mode d'emploi masqués).
import { estInstallee, estIos, etatInstallation } from '../logique/installation.js';

export const EVENEMENT_INVITE = 'beforeinstallprompt';
export const EVENEMENT_INSTALLEE = 'appinstalled';
export const REQUETE_STANDALONE = '(display-mode: standalone)';

export function creerServiceInstallation({ fenetre = globalThis.window } = {}) {
  const navigateur = fenetre?.navigator ?? {};
  let invite = null;
  let installee = false;
  const abonnes = new Set();

  const standaloneMedia = () => {
    try {
      return Boolean(fenetre?.matchMedia?.(REQUETE_STANDALONE)?.matches);
    } catch {
      return false;
    }
  };
  const etat = () =>
    etatInstallation({
      installee: installee || estInstallee({ standaloneMedia: standaloneMedia(), standaloneIos: navigateur.standalone }),
      invite: invite !== null,
      ios: estIos(navigateur),
    });
  const prevenir = () => {
    const courant = etat();
    for (const f of abonnes) f(courant);
  };

  const surInvite = (evenement) => {
    evenement.preventDefault();
    invite = evenement;
    prevenir();
  };
  const surInstallee = () => {
    installee = true;
    invite = null;
    prevenir();
  };
  fenetre?.addEventListener?.(EVENEMENT_INVITE, surInvite);
  fenetre?.addEventListener?.(EVENEMENT_INSTALLEE, surInstallee);

  return {
    etat,
    abonner(f) {
      abonnes.add(f);
      return () => abonnes.delete(f);
    },
    /**
     * Déclenche l'invite mise en attente. Refus (ou échec) → l'invite reste en attente et le bouton disponible
     * (Chromium relance d'ordinaire beforeinstallprompt, qui la remplace). Résultat : 'accepted' | 'dismissed' | null.
     */
    async installer() {
      if (!invite) return null;
      const courante = invite;
      try {
        await courante.prompt();
        const choix = await courante.userChoice;
        const issue = choix?.outcome ?? null;
        if (issue === 'accepted') surInstallee();
        return issue;
      } catch {
        return null;
      }
    },
    arreter() {
      fenetre?.removeEventListener?.(EVENEMENT_INVITE, surInvite);
      fenetre?.removeEventListener?.(EVENEMENT_INSTALLEE, surInstallee);
      abonnes.clear();
    },
  };
}

let service = null;

/** Singleton : démarré une seule fois (main.jsx, puis à la demande du composant parent). */
export function demarrerInstallation(fenetre = globalThis.window) {
  if (!service) service = creerServiceInstallation({ fenetre });
  return service;
}

/** Tests seulement : oublie le singleton (écouteurs retirés). */
export function reinitialiserInstallation() {
  service?.arreter();
  service = null;
}
