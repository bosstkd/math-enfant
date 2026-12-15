// Jeu « Le marché » (espace Addition) : trois étals thématiques, chacun avec ses objets illustrés et leur prix.
// `dessin` = nom d'un dessin SVG local (components/Dessin.jsx). Prix en euros entiers (argent pour jouer),
// choisis pour permettre des paniers de 2 ou 3 objets à chaque niveau (≤ 20 € au niveau 1, 21 à 100 € ensuite)
// et une correction lisible (testé par test/marche.test.js).
export const ETALS = [
  {
    id: 'fruits',
    nom: 'Fruits et légumes',
    dessin: 'carotte',
    objets: [
      { id: 'pomme', nom: 'Pomme', dessin: 'pomme', prix: 1 },
      { id: 'carotte', nom: 'Carotte', dessin: 'carotte', prix: 2 },
      { id: 'banane', nom: 'Banane', dessin: 'banane', prix: 3 },
      { id: 'poire', nom: 'Poire', dessin: 'poire', prix: 4 },
      { id: 'fraises', nom: 'Fraises', dessin: 'fraise', prix: 5 },
      { id: 'salade', nom: 'Salade', dessin: 'salade', prix: 6 },
      { id: 'ananas', nom: 'Ananas', dessin: 'ananas', prix: 10 },
      { id: 'pasteque', nom: 'Pastèque', dessin: 'pasteque', prix: 15 },
      { id: 'citrouille', nom: 'Citrouille', dessin: 'citrouille', prix: 20 },
    ],
  },
  {
    id: 'boulangerie',
    nom: 'Boulangerie',
    dessin: 'croissant',
    objets: [
      { id: 'croissant', nom: 'Croissant', dessin: 'croissant', prix: 1 },
      { id: 'baguette', nom: 'Baguette', dessin: 'baguette', prix: 2 },
      { id: 'cookie', nom: 'Cookie', dessin: 'biscuit', prix: 3 },
      { id: 'brioche', nom: 'Brioche', dessin: 'brioche', prix: 4 },
      { id: 'part', nom: 'Part de gâteau', dessin: 'part-de-gateau', prix: 5 },
      { id: 'pain', nom: 'Gros pain', dessin: 'pain', prix: 6 },
      { id: 'tarte', nom: 'Tarte', dessin: 'tarte', prix: 12 },
      { id: 'gateau', nom: 'Gâteau', dessin: 'gateau', prix: 20 },
    ],
  },
  {
    id: 'jouets',
    nom: 'Jouets',
    dessin: 'toupie',
    objets: [
      { id: 'bille', nom: 'Bille', dessin: 'bille', prix: 1 },
      { id: 'toupie', nom: 'Toupie', dessin: 'toupie', prix: 3 },
      { id: 'yoyo', nom: 'Yoyo', dessin: 'yoyo', prix: 4 },
      { id: 'voiture', nom: 'Petite voiture', dessin: 'voiture', prix: 10 },
      { id: 'peluche', nom: 'Peluche', dessin: 'peluche', prix: 12 },
      { id: 'ballon', nom: 'Ballon', dessin: 'ballon-de-foot', prix: 15 },
      { id: 'robot', nom: 'Robot', dessin: 'robot', prix: 20 },
      { id: 'trottinette', nom: 'Trottinette', dessin: 'trottinette', prix: 30 },
    ],
  },
];

export const IDS_ETALS = ETALS.map((e) => e.id);
export const trouverEtal = (id) => ETALS.find((e) => e.id === id) ?? null;
