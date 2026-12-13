import { trouverOperation } from '../data/operations.js';

// Banque de messages d'encouragement et modèles d'explication (logique pure, sans React).
// Règle : aucun mot négatif (« faux », « nul », « raté »…) — vérifié par test/feedback.test.js.

// Après une bonne réponse.
export const MESSAGES_BRAVO = [
  'Bravo, c’est juste !',
  'Super, bien joué !',
  'Génial, tu as trouvé !',
  'Excellent, continue !',
  'Youpi, c’est ça !',
];

// Après une réponse à revoir : bienveillant, puis on explique.
export const MESSAGES_ENCOURAGEMENT = [
  'Presque ! Regardons ensemble.',
  'Bien essayé ! Voici l’astuce.',
  'Courage, on compte ensemble !',
  'Tu progresses ! Regarde bien.',
  'Bonne idée de chercher ! Voyons ça.',
];

// Objet dessiné dans l'illustration, par opération.
export const OBJETS = {
  addition: '🍎',
  soustraction: '🍪',
  multiplication: '⭐',
  division: '🍬',
};

export function choisirMessage(correcte, aleatoire = Math.random) {
  const liste = correcte ? MESSAGES_BRAVO : MESSAGES_ENCOURAGEMENT;
  return liste[Math.min(liste.length - 1, Math.floor(aleatoire() * liste.length))];
}

const pluriel = (n, mot) => `${n} ${mot}${n > 1 ? 's' : ''}`;
const repeter = (n, groupe) => Array.from({ length: n }, () => ({ ...groupe }));

// Explication illustrée d'un exercice { operation, a, b, resultat }.
// Renvoie { phrase, solution, objet, signe, groupes: [{ nombre, enleves }] } :
// chaque groupe est une boîte de `nombre` objets dont les `enleves` derniers sont barrés.
const MODELES = {
  addition: ({ a, b, resultat }) => ({
    phrase: `${a} et encore ${b}, on compte tout : ${resultat}.`,
    signe: '+',
    groupes: [
      { nombre: a, enleves: 0 },
      { nombre: b, enleves: 0 },
    ],
  }),
  soustraction: ({ a, b, resultat }) => ({
    phrase: `On en enlève ${b} sur ${a}, il en reste ${resultat}.`,
    signe: null,
    groupes: [{ nombre: a, enleves: b }],
  }),
  multiplication: ({ a, b, resultat }) => ({
    phrase: `${pluriel(a, 'groupe')} de ${b}, ça fait ${resultat} en tout.`,
    signe: null,
    groupes: repeter(a, { nombre: b, enleves: 0 }),
  }),
  division: ({ a, b, resultat }) => ({
    phrase: `${a} partagés en ${pluriel(b, 'groupe')} : ${resultat} dans chaque groupe.`,
    signe: null,
    groupes: repeter(b, { nombre: resultat, enleves: 0 }),
  }),
};

export function expliquer(exercice) {
  const modele = MODELES[exercice.operation];
  if (!modele) throw new Error(`Opération inconnue : ${exercice.operation}`);
  const { a, b, resultat, operation } = exercice;
  return {
    ...modele(exercice),
    objet: OBJETS[operation],
    solution: `${a} ${trouverOperation(operation).symbole} ${b} = ${resultat}`,
  };
}
