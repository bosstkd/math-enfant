// Règles du compte parent communes à l'interface (formulaires) et à l'API (validation) : une seule source.
// - E-mail : enregistré en minuscules, sans espaces autour ; forme « nom@domaine.ext », 254 caractères au plus.
// - Mot de passe : au moins MOT_DE_PASSE_MIN caractères ; au plus MOT_DE_PASSE_MAX_OCTETS octets UTF-8
//   (bcrypt ignore tout ce qui dépasse 72 octets : refusé plutôt que tronqué en silence).

export const MOT_DE_PASSE_MIN = 8;
export const MOT_DE_PASSE_MAX_OCTETS = 72;
export const EMAIL_MAX = 254;

const FORMAT_EMAIL = /^[^\s@]+@[^\s@.]+(\.[^\s@.]+)+$/;

/** E-mail tel qu'il est enregistré : sans espaces autour, en minuscules. */
export const normaliserEmail = (email) => (typeof email === 'string' ? email.trim().toLowerCase() : '');

/** Vrai si l'e-mail (normalisé ou non) a une forme valide. */
export function emailValide(email) {
  const e = normaliserEmail(email);
  return e.length > 0 && e.length <= EMAIL_MAX && FORMAT_EMAIL.test(e);
}

/** Nombre d'octets UTF-8 d'une chaîne. */
const octets = (texte) => new TextEncoder().encode(texte).length;

/** `'court'`, `'long'` ou `'valide'` (caractères comptés un à un, accents et émojis compris). */
export function verdictMotDePasse(motDePasse) {
  if (typeof motDePasse !== 'string' || [...motDePasse].length < MOT_DE_PASSE_MIN) return 'court';
  if (octets(motDePasse) > MOT_DE_PASSE_MAX_OCTETS) return 'long';
  return 'valide';
}

export const motDePasseValide = (motDePasse) => verdictMotDePasse(motDePasse) === 'valide';
