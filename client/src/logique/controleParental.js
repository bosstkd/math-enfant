// Contrôle parental : une addition de deux nombres à deux chiffres écrite en toutes lettres,
// hors de portée d'un enfant de 6 ans (lecture + calcul), immédiate pour un adulte.

const UNITES = [
  'zéro', 'un', 'deux', 'trois', 'quatre', 'cinq', 'six', 'sept', 'huit', 'neuf',
  'dix', 'onze', 'douze', 'treize', 'quatorze', 'quinze', 'seize', 'dix-sept', 'dix-huit', 'dix-neuf',
];
const DIZAINES = ['', '', 'vingt', 'trente', 'quarante', 'cinquante', 'soixante', 'soixante', 'quatre-vingt', 'quatre-vingt'];

// Nombre entier de 0 à 99 en toutes lettres (orthographe traditionnelle).
export function nombreEnLettres(n) {
  if (!Number.isInteger(n) || n < 0 || n > 99) throw new RangeError(`Nombre hors limites : ${n}`);
  if (n < 20) return UNITES[n];
  const d = Math.floor(n / 10);
  // 70–79 et 90–99 : soixante-dix…, quatre-vingt-dix…
  const reste = d === 7 || d === 9 ? n - (d - 1) * 10 : n % 10;
  const dizaine = DIZAINES[d];
  if (reste === 0) return d === 8 ? 'quatre-vingts' : dizaine;
  if ((reste === 1 || reste === 11) && d !== 8 && d !== 9) return `${dizaine} et ${UNITES[reste]}`;
  return `${dizaine}-${UNITES[reste]}`;
}

const entre = (min, max, aleatoire) => min + Math.floor(aleatoire() * (max - min + 1));

// Question de contrôle : { a, b, enonce, reponse } avec a ∈ 21–69, b ∈ 12–29 (somme < 100).
export function genererQuestion(aleatoire = Math.random) {
  const a = entre(21, 69, aleatoire);
  const b = entre(12, 29, aleatoire);
  return { a, b, enonce: `Combien font ${nombreEnLettres(a)} plus ${nombreEnLettres(b)} ?`, reponse: a + b };
}

// Vrai si la saisie (texte) est le bon résultat en chiffres.
export function reponseCorrecte(question, saisie) {
  const texte = String(saisie ?? '').trim();
  return /^\d{1,3}$/.test(texte) && Number(texte) === question.reponse;
}
