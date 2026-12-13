// Vocabulaire interdit dans tout texte montré à l'enfant.
// Chaque entrée est une famille de mots (expression régulière sans bornes) : pluriels, féminins
// et accents sont couverts. Liste à compléter si un nouveau texte introduit un mot décourageant ;
// les textes de l'espace enfant sont de toute façon tous relus automatiquement par
// test/textesEnfant.test.js (aucun texte nouveau n'échappe au contrôle).
export const FAMILLES_NEGATIVES = [
  'faux', 'fausses?',
  'nul(le)?s?', 'null(e|ard)s?',
  'rat[ée]e?s?', 'loup[ée]e?s?', 'manqu[ée]e?s?',
  'mauvaise?s?', 'mal',
  'erreurs?', 'err\\p{L}*',
  'perd\\p{L}*', 'perdue?s?',
  '[ée]checs?', '[ée]chou\\p{L}*',
  'incorrecte?s?', 'inexacte?s?',
  'non', 'dommage', 'h[ée]las', 'oh non',
  'b[êe]tes?', 'b[êe]tises?', 'idiote?s?', 'stupides?', 'nigaude?s?',
  'z[ée]ro', 'pire', 'honte\\p{L}*', 'punie?s?', 'punition',
  'tromp\\p{L}*', 'trich\\p{L}*',
  'lente?s?', 'lentement', 'vite',
  'catastrophe', 'horrible', 'nulle part',
  'jamais',
  // Tristesse, déception, reproche
  'tristes?', 'tristesse', 'pleur\\p{L}*', 'd[ée]çue?s?', 'd[ée]cevante?s?', 'd[ée]cevoir',
  'fautes?', 'fauti(f|ve)s?', 'gronde\\p{L}*', 'f[âa]ch[ée]e?s?', 'col[èe]re',
  'cancres?', 'paresse\\p{L}*', 'paresseu\\p{L}*', 'insuffisante?s?', 'm[ée]diocres?', 'faibles?',
  'moches?', 'nullit[ée]s?', 'ridicules?', 'honteu\\p{L}*',
  'perdante?s?', 'classements?', 'derni[èe]re? place',
  // Difficulté et découragement
  'difficiles?', 'impossibles?', 'trop dure?s?', 'peurs?', 'ennuy\\p{L}*', 'p[ée]nibles?', 'aga[çc]ante?s?',
  'a[ïi]e', 'pf+', 'bof', 'beurk',
  // Pression du temps
  'd[ée]p[êe]che\\p{L}*', 'chrono\\p{L}*', 'minuteurs?', 'trop tard', 'retards?', 'temps [ée]coul[ée]', 'presse-toi',
];

const alternatives = FAMILLES_NEGATIVES.join('|');
// Bornes de mot « unicode » : \b ne gère pas les lettres accentuées.
export const MOTS_NEGATIFS = new RegExp(`(?<!\\p{L})(${alternatives})(?!\\p{L})`, 'iu');

// Tournures négatives (« ce n'est pas… », « tu ne sais pas ») : interdites aussi, quel que soit le mot.
export const NEGATIONS = /(?<!\p{L})(ne|n['’])\s*\p{L}+\s+(pas|plus|jamais|rien)(?!\p{L})|(?<!\p{L})pas (bon|juste|ça|ca|terrible)(?!\p{L})/iu;

// Vrai si le texte contient un mot ou une tournure négative.
export const estNegatif = (texte) => MOTS_NEGATIFS.test(texte) || NEGATIONS.test(texte);
