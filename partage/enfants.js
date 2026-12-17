// Profils d'enfants du compte parent (story #256) : règles communes à l'interface (formulaire « Mes enfants ») et à
// l'API (validation) : une seule source. Aucune autre information sur l'enfant : ni nom réel, ni âge, ni photo.
// - Surnom : 1 à SURNOM_MAX caractères (comptés un à un, accents et émojis compris) après retrait des espaces de
//   début et de fin ; aucun caractère de contrôle.
// - Avatar : un identifiant de IDS_AVATARS (illustrations SVG embarquées dans l'application, aucun service externe).
// - Au plus PROFILS_MAX profils par compte.

export const PROFILS_MAX = 6;
export const SURNOM_MAX = 20;

// Avatars proposés (dessins de client/src/components/Dessin.jsx, identifiants stables : base et API).
export const IDS_AVATARS = Object.freeze(['chat', 'chien', 'lapin', 'panda', 'renard', 'tortue', 'dauphin', 'licorne']);

const CONTROLE = /\p{Cc}/u;

/** Surnom tel qu'il est enregistré : espaces de début et de fin retirés ('' si ce n'est pas une chaîne). */
export const normaliserSurnom = (surnom) => (typeof surnom === 'string' ? surnom.trim() : '');

/** Vrai si le surnom (normalisé ou non) compte 1 à SURNOM_MAX caractères, sans caractère de contrôle. */
export function surnomValide(surnom) {
  const s = normaliserSurnom(surnom);
  const longueur = [...s].length;
  return longueur >= 1 && longueur <= SURNOM_MAX && !CONTROLE.test(s);
}

export const avatarValide = (id) => typeof id === 'string' && IDS_AVATARS.includes(id);
