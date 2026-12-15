// Installation de l'application (story #244/#245) : règles pures, sans navigateur ni texte affiché.
// États exposés au mode parent : disponible (invite du navigateur mise en attente), ios (mode d'emploi « Partager »
// puis « Sur l'écran d'accueil »), installee (déjà lancée comme une application, ou événement appinstalled),
// autre-navigateur (navigateur sans installation, Firefox par exemple).
export const ETATS_INSTALLATION = ['disponible', 'ios', 'installee', 'autre-navigateur'];

/**
 * iPhone, iPod ou iPad — iPadOS compris quand il se présente comme un Mac (« Macintosh » / MacIntel) tactile.
 * @param {{userAgent?: string, platform?: string, maxTouchPoints?: number}} navigateur
 */
export function estIos({ userAgent = '', platform = '', maxTouchPoints = 0 } = {}) {
  if (/\b(iPhone|iPad|iPod)\b/.test(userAgent) || /^(iPhone|iPad|iPod)/.test(platform)) return true;
  const mac = platform === 'MacIntel' || /\bMacintosh\b/.test(userAgent);
  return mac && Number(maxTouchPoints) > 1;
}

/** Application déjà lancée comme application installée : display-mode standalone, ou navigator.standalone (iOS). */
export function estInstallee({ standaloneMedia = false, standaloneIos = false } = {}) {
  return standaloneMedia === true || standaloneIos === true;
}

/**
 * État affiché au parent. L'installation faite (lancement en mode application ou appinstalled) prime sur tout ;
 * puis l'invite mise en attente ; puis iOS (aucune invite, mode d'emploi) ; sinon non supportée.
 */
export function etatInstallation({ installee = false, invite = false, ios = false } = {}) {
  if (installee) return 'installee';
  if (invite) return 'disponible';
  if (ios) return 'ios';
  return 'autre-navigateur';
}
