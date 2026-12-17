// Stockage local du navigateur (localStorage), avec repli en mémoire s'il est indisponible. Aucun texte ici.
// Données de jeu rangées PAR PROFIL d'enfant (story #258) : `cleDuProfil(base, profilId)` = « base.profilId ».
// Sans profil (null : appareil encore jamais relié à un compte, ou entrée libre hors connexion), la clé de base
// sert : ce sont les « données de l'appareil sans profil », rattachées au premier profil du compte à la première
// connexion (services/migrationAppareil.js).

const memoire = new Map(); // repli si le stockage du navigateur est indisponible
function stockage() {
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null;
  }
}

export function lire(cle) {
  try {
    const s = stockage();
    return s ? s.getItem(cle) : (memoire.get(cle) ?? null);
  } catch {
    return memoire.get(cle) ?? null;
  }
}

export function ecrire(cle, valeur) {
  memoire.set(cle, valeur);
  try {
    stockage()?.setItem(cle, valeur);
  } catch {
    // stockage plein ou interdit : la mémoire suffit pour la session
  }
}

export function effacer(cle) {
  memoire.delete(cle);
  try {
    stockage()?.removeItem(cle);
  } catch {
    // stockage indisponible
  }
}

/** Clé locale d'une donnée de jeu pour un profil d'enfant (null → donnée de l'appareil sans profil). */
export const cleDuProfil = (base, profil) => (profil ? `${base}.${profil}` : base);
