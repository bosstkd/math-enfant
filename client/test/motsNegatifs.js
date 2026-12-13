// Mots (et familles de mots) interdits dans tout message montré à l'enfant.
// Bornes de mot « unicode » : \b ne gère pas les lettres accentuées.
export const MOTS_NEGATIFS =
  /(?<!\p{L})(faux|fausse|nul|nulle|rat[ée]e?s?|mauvaise?s?|erreurs?|perdue?s?|[ée]chec|[ée]chou\p{L}*|incorrecte?s?|non|dommage|b[êe]te|z[ée]ro)(?!\p{L})/iu;
