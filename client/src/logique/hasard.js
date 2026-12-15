// Petites aides de tirage au hasard, communes aux générateurs d'achats et de manipulations
// (logique/boutique.js, logique/marche.js, logique/panier.js) : une seule écriture, testée.
// `aleatoire` (nombre dans [0, 1[) est toujours injectable.

export const somme = (valeurs) => valeurs.reduce((s, v) => s + v, 0);

// Entier dans [min, max] (bornes comprises).
export const entier = (min, max, aleatoire) => min + Math.min(max - min, Math.floor(aleatoire() * (max - min + 1)));

// Un élément de `liste`.
export const choisir = (liste, aleatoire) => liste[entier(0, liste.length - 1, aleatoire)];

// `nombre` éléments distincts de `liste` (moins si la liste est plus courte), dans l'ordre du tirage.
export function tirer(liste, nombre, aleatoire) {
  const reste = [...liste];
  const choix = [];
  while (choix.length < nombre && reste.length > 0) choix.push(reste.splice(entier(0, reste.length - 1, aleatoire), 1)[0]);
  return choix;
}

// Repli exhaustif : première combinaison (ordre de `liste`) de `nombre` articles distincts dont la somme des prix
// est dans [min, max] ; null s'il n'y en a aucune.
export function achatPremier(liste, nombre, min, max, depart = 0, pris = []) {
  if (pris.length === nombre) {
    const total = somme(pris.map((a) => a.prix));
    return total >= min && total <= max ? pris : null;
  }
  for (let i = depart; i < liste.length; i += 1) {
    const trouve = achatPremier(liste, nombre, min, max, i + 1, [...pris, liste[i]]);
    if (trouve) return trouve;
  }
  return null;
}

// Série de `taille` énoncés ; évite deux énoncés identiques (`enonce.enonce`) quand c'est possible.
export function serieSansDoublon(generer, taille) {
  const serie = [];
  const vus = new Set();
  for (let essais = 1; serie.length < taille; essais += 1) {
    const enonce = generer();
    if (vus.has(enonce.enonce) && essais < taille * 20) continue;
    vus.add(enonce.enonce);
    serie.push(enonce);
  }
  return serie;
}
