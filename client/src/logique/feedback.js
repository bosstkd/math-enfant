import { trouverOperation } from '../data/operations.js';
import { sceneRetenue } from './retenue.js';
import { texteSauts } from './grenouille.js';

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

// Objet dessiné dans l'illustration, par opération (nom de dessin SVG, voir components/Dessin.jsx).
export const OBJETS = {
  addition: 'pomme',
  soustraction: 'biscuit',
  multiplication: 'etoile',
  division: 'bonbon',
};

export function choisirMessage(correcte, aleatoire = Math.random) {
  const liste = correcte ? MESSAGES_BRAVO : MESSAGES_ENCOURAGEMENT;
  return liste[Math.min(liste.length - 1, Math.floor(aleatoire() * liste.length))];
}

const pluriel = (n, mot) => `${n} ${mot}${n > 1 ? 's' : ''}`;
const repeter = (n, groupe) => Array.from({ length: n }, () => ({ ...groupe }));

// Explication illustrée d'un exercice { operation, a, b, resultat, termes?, objet? }
// (`termes` : addition de plus de 2 nombres ; `objet` : objet dessiné à la place de celui de l'opération).
// `phrase` donne le résultat (montrée seulement quand l'enfant demande la solution) ;
// `indice` guide sans donner le résultat (montré avant « Réessayer »).
// `groupes` : chaque groupe est une boîte de `nombre` objets dont les `enleves` derniers sont barrés.
const MODELES = {
  // Addition de 2 termes (a, b) ou plus (`termes`, ex. panier de la petite boutique).
  addition: ({ resultat, termes }) => {
    const debut = termes.slice(0, -1).join(', ');
    const fin = termes[termes.length - 1];
    return {
      phrase: `${debut} et encore ${fin}, on compte tout : ${resultat}.`,
      indice: `${debut} et encore ${fin} : compte tout !`,
      signe: '+',
      groupes: termes.map((nombre) => ({ nombre, enleves: 0 })),
    };
  },
  soustraction: ({ a, b, resultat }) => ({
    phrase: `On en enlève ${b} sur ${a}, il en reste ${resultat}.`,
    indice: `On en enlève ${b} sur ${a} : compte ceux qui restent !`,
    signe: null,
    groupes: [{ nombre: a, enleves: b }],
  }),
  multiplication: ({ a, b, resultat }) => ({
    phrase: `${pluriel(a, 'groupe')} de ${b}, ça fait ${resultat} en tout.`,
    indice: `${pluriel(a, 'groupe')} de ${b} : compte tout !`,
    signe: null,
    groupes: repeter(a, { nombre: b, enleves: 0 }),
  }),
  // L'indice montre les `a` objets pas encore partagés (`groupesIndice`) : l'enfant fait lui-même les groupes ;
  // les groupes déjà faits (qui donnent le quotient en comptant un seul groupe) n'apparaissent qu'avec la solution.
  division: ({ a, b, resultat }) => ({
    phrase: `${a} partagés en ${pluriel(b, 'groupe')} : ${resultat} dans chaque groupe.`,
    indice: `Partage ${a} en ${pluriel(b, 'groupe')}${b > 1 ? ' pareils' : ''} !`,
    signe: null,
    groupes: repeter(b, { nombre: resultat, enleves: 0 }),
    groupesIndice: [{ nombre: a, enleves: 0 }],
  }),
};

// Petite boutique (`contexte: 'boutique'`) : explications propres à la multiplication et à la division.
// Multiplication = addition répétée du prix ; division = parts égales entre les enfants.
const MODELES_BOUTIQUE = {
  multiplication: ({ a, b, resultat }) => ({
    phrase: `${Array.from({ length: a }, () => b).join(' + ')} = ${resultat} €.`,
    indice: `Ajoute ${b} € ${a} fois !`,
    signe: null,
    groupes: repeter(a, { nombre: b, enleves: 0 }),
  }),
  division: ({ a, b, resultat, unite = '' }) => ({
    phrase: `On partage ${a}${unite && ` ${unite}`} entre ${b} enfants : ${resultat}${unite && ` ${unite}`} chacun.`,
    indice: `On partage ${a}${unite && ` ${unite}`} entre ${b} enfants : fais des parts égales !`,
    signe: null,
    groupes: repeter(b, { nombre: resultat, enleves: 0 }),
    groupesIndice: [{ nombre: a, enleves: 0 }],
  }),
};

// Marché, « Rendre la monnaie » (`contexte: 'marche'`, soustraction) : billet donné − prix de l'achat.
// La correction visuelle (billet, prix, monnaie en pièces et billets) est dessinée par <MonnaieRendue>.
const MODELES_MARCHE = {
  soustraction: ({ a, b, resultat }) => ({
    phrase: `Le client donne ${a} €, l’achat coûte ${b} € : tu rends ${resultat} €.`,
    indice: `Pars de ${b} € et compte jusqu’à ${a} € !`,
    signe: null,
    groupes: [{ nombre: a, enleves: b }],
  }),
};

// Le panier (`contexte: 'panier'`) : sachets identiques (multiplication) et partage équitable (division).
// La correction visuelle (sachets remplis, partage fait) est dessinée par <CorrectionPanier>.
// L'indice ne donne jamais le résultat (division : aucun nombre).
const MODELES_PANIER = {
  multiplication: ({ a, b, resultat }) => ({
    phrase: `${pluriel(a, 'sachet')} de ${b}, ça fait ${resultat} en tout.`,
    indice: `Mets ${b} dans chaque sachet, puis compte tout !`,
    signe: null,
    groupes: repeter(a, { nombre: b, enleves: 0 }),
  }),
  division: ({ a, b, resultat }) => ({
    phrase: `${a} partagés entre ${b} enfants : ${resultat} chacun.`,
    indice: 'Donne un objet à chaque enfant, chacun son tour, jusqu’au bout !',
    signe: null,
    groupes: repeter(b, { nombre: resultat, enleves: 0 }),
    groupesIndice: [{ nombre: a, enleves: 0 }],
  }),
};

// La grenouille qui saute (`contexte: 'grenouille'`) : additionner, c'est avancer ; soustraire, c'est reculer.
// La correction visuelle (sauts sur la ligne numérique) est dessinée par <CorrectionGrenouille>.
// L'indice donne le départ et les sauts, jamais l'arrivée.
const sautsGrenouille = (exercice) => texteSauts(exercice);
const MODELES_GRENOUILLE = {
  addition: (e) => ({
    phrase: `De ${e.a}, ${sautsGrenouille(e)} en avant : la grenouille arrive sur ${e.resultat}.`,
    indice: `Pars de ${e.a} et fais ${sautsGrenouille(e)} vers la droite !`,
    signe: '+',
    groupes: [],
  }),
  soustraction: (e) => ({
    phrase: `De ${e.a}, ${sautsGrenouille(e)} en arrière : la grenouille arrive sur ${e.resultat}.`,
    indice: `Pars de ${e.a} et fais ${sautsGrenouille(e)} vers la gauche !`,
    signe: null,
    groupes: [],
  }),
};

// La balance (`contexte: 'balance'`) : calcul à trou « depart + ? = fixe » / « depart − ? = fixe ».
// `question` / `solution` propres (le trou), illustration existante (objets à compter) ; l'indice dit où aller
// (de `depart` jusqu'à `fixe`), jamais combien en ajouter ou en retirer.
const MODELES_BALANCE = {
  addition: ({ depart, fixe, resultat }) => ({
    phrase: `${depart} et encore ${resultat}, ça fait ${fixe} : la balance est en équilibre.`,
    indice: `Compte de ${depart} jusqu’à ${fixe} !`,
    question: `${depart} + ? = ${fixe}`,
    solution: `${depart} + ${resultat} = ${fixe}`,
    signe: '+',
    groupes: [
      { nombre: depart, enleves: 0 },
      { nombre: resultat, enleves: 0 },
    ],
    groupesIndice: [{ nombre: depart, enleves: 0 }],
  }),
  soustraction: ({ depart, fixe, resultat }) => ({
    phrase: `On en retire ${resultat} sur ${depart}, il en reste ${fixe} : la balance est en équilibre.`,
    indice: `Retire jusqu’à en garder ${fixe} !`,
    question: `${depart} − ? = ${fixe}`,
    solution: `${depart} − ${resultat} = ${fixe}`,
    signe: null,
    groupes: [{ nombre: depart, enleves: resultat }],
    groupesIndice: [{ nombre: depart, enleves: 0 }],
  }),
};

// Représentation compacte des illustrations (lisible sur un téléphone de 360 px) :
// - une dizaine d'objets est dessinée comme un seul « paquet de 10 » (objet + nombre) ;
// - multiplication / division : au-delà de SEUIL_OBJETS objets, chaque groupe devient un seul paquet.
export const DIZAINE = 10;
export const SEUIL_OBJETS = 20;
export const MORCEAUX_MAX = 24; // nombre maximal d'éléments dessinés dans une illustration (testé)

// Décompose `n` objets en paquets de 10 puis objets seuls : [{ valeur, enleve }].
function enDizaines(n, enleve) {
  const paquets = Array.from({ length: Math.floor(n / DIZAINE) }, () => ({ valeur: DIZAINE, enleve }));
  const unites = Array.from({ length: n % DIZAINE }, () => ({ valeur: 1, enleve }));
  return [...paquets, ...unites];
}

// Éléments à dessiner pour un groupe : objets gardés puis objets enlevés (barrés).
export function morceauxGroupe({ nombre, enleves }, compact = false) {
  if (compact) return nombre > 0 ? [{ valeur: nombre, enleve: false }] : [];
  return [...enDizaines(nombre - enleves, false), ...enDizaines(enleves, true)];
}

const totalObjets = (groupes) => groupes.reduce((s, g) => s + g.nombre, 0);

// Jeu « Dizaines et unités » : la correction montre le bon assemblage (`assemblage` : barres de dix et cubes),
// dessiné par <Assemblage> au lieu de l'illustration à objets (`groupes` vide).
// L'indice et la question ne donnent pas la décomposition ; elle n'apparaît qu'avec la solution.
const INDICES_DIZAINES = {
  composer: 'Une barre vaut 10, un cube vaut 1 : regarde chaque chiffre !',
  lire: 'Compte les barres de dix, puis les cubes !',
  decomposer: 'Le premier chiffre compte les dizaines, le second les unités !',
};

export function expliquerDizaines({ mode, nombre, dizaines, unites }) {
  const barres = pluriel(dizaines, 'barre') + ' de dix';
  const cubes = pluriel(unites, 'cube');
  return {
    phrase: unites > 0 ? `${barres} et ${cubes}, ça fait ${nombre}.` : `${barres}, ça fait ${nombre}.`,
    indice: INDICES_DIZAINES[mode] ?? INDICES_DIZAINES.lire,
    question: mode === 'lire' ? '? dizaines + ? unités = ?' : `${nombre} = ? dizaines + ? unités`,
    solution: `${nombre} = ${pluriel(dizaines, 'dizaine')} + ${pluriel(unites, 'unité')}`,
    assemblage: { dizaines, unites },
    objet: null,
    signe: null,
    groupes: [],
  };
}

// Calcul avec retenue (addition ou soustraction, exercices et petite boutique) : une phrase courte
// propre à la retenue, et la scène animée `retenue` (barres et cubes) à la place des objets à compter.
const MODELES_RETENUE = {
  regroupement: ({ resultat }) => ({
    phrase: `Dix cubes font une barre de dix : ça fait ${resultat}.`,
    indice: 'Dix cubes font une barre de dix : regroupe-les !',
  }),
  echange: ({ b, resultat }) => ({
    phrase: `Une barre devient dix cubes, puis on enlève ${b} : il reste ${resultat}.`,
    indice: 'Échange une barre contre dix cubes, puis enlève !',
  }),
};

export function expliquer(exercice) {
  if (exercice.operation === 'dizaines') return expliquerDizaines(exercice);
  const modele =
    (exercice.contexte === 'boutique' && MODELES_BOUTIQUE[exercice.operation]) ||
    (exercice.contexte === 'marche' && MODELES_MARCHE[exercice.operation]) ||
    (exercice.contexte === 'panier' && MODELES_PANIER[exercice.operation]) ||
    (exercice.contexte === 'grenouille' && MODELES_GRENOUILLE[exercice.operation]) ||
    (exercice.contexte === 'balance' && MODELES_BALANCE[exercice.operation]) ||
    MODELES[exercice.operation];
  if (!modele) throw new Error(`Opération inconnue : ${exercice.operation}`);
  const { a, b, resultat, operation } = exercice;
  const termes = exercice.termes ?? [a, b];
  const base = modele({ ...exercice, termes });
  const compact = (operation === 'multiplication' || operation === 'division') && totalObjets(base.groupes) > SEUIL_OBJETS;
  const symbole = trouverOperation(operation).symbole;
  // Monnaie à rendre : la correction propre au marché remplace la scène de retenue.
  const monnaie = exercice.contexte === 'marche' && Boolean(MODELES_MARCHE[operation]);
  // Grenouille : la ligne numérique remplace aussi la scène de retenue.
  const grenouille = exercice.contexte === 'grenouille' && Boolean(MODELES_GRENOUILLE[operation]);
  // Balance : calcul à trou, la scène de retenue (qui calcule a ± b) n'a pas de sens.
  const balance = exercice.contexte === 'balance' && Boolean(MODELES_BALANCE[operation]);
  const retenue = monnaie || grenouille || balance ? null : sceneRetenue({ ...exercice, termes });
  return {
    ...base,
    ...(retenue && { ...MODELES_RETENUE[retenue.type](exercice), retenue }),
    groupes: base.groupes.map((g) => ({ ...g, morceaux: morceauxGroupe(g, compact) })),
    // Illustration de l'indice (avant « Réessayer ») : jamais un dessin où compter donne directement le résultat
    // de la division (objets non partagés, en paquets de 10) ; sinon la même que la solution.
    groupesIndice: base.groupesIndice
      ? base.groupesIndice.map((g) => ({ ...g, morceaux: morceauxGroupe(g) }))
      : base.groupes.map((g) => ({ ...g, morceaux: morceauxGroupe(g, compact) })),
    ...(monnaie && { monnaie: true }),
    ...(exercice.contexte === 'panier' && MODELES_PANIER[operation] && { panier: true }),
    ...(grenouille && { grenouille: true }),
    objet: exercice.objet ?? OBJETS[operation],
    question: base.question ?? `${termes.join(` ${symbole} `)} = ?`,
    solution: base.solution ?? `${termes.join(` ${symbole} `)} = ${resultat}`,
  };
}
