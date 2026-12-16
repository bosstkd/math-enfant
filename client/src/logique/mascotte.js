// Pilou réagit à ce que fait l'enfant (story #238) : quelle expression pour quel moment, et la petite fête
// (confettis) d'une bonne réponse ou d'un autocollant gagné. Logique pure ; le dessin est dans components/Mascotte.jsx.

// Les trois expressions de Pilou, plus son repos (accueil, progrès) :
// - `contente` : yeux rieurs, joues roses, ailes levées (bonne réponse, fin de série) ;
// - `encourageante` : grands yeux doux, sourire, aile levée « pouce » (réponse à revoir) ;
// - `curieuse` : tête penchée, regard en l'air, sourcil levé, aile qui salue (ouverture d'un exercice, d'un jeu, d'un monde).
// Aucune expression triste, fâchée ou moqueuse : il n'en existe pas de dessin, chaque bouche est un sourire.
export const EXPRESSIONS = ['contente', 'encourageante', 'curieuse'];
export const REPOS = 'neutre';
export const EXPRESSIONS_PILOU = [REPOS, ...EXPRESSIONS];

// Moment de jeu → expression.
export const CONTEXTES_MASCOTTE = {
  debutExercice: 'curieuse',
  ouvertureJeu: 'curieuse',
  bonneReponse: 'contente',
  reponseARevoir: 'encourageante',
  finSerie: 'contente',
  autocollantGagne: 'contente',
  accueil: REPOS,
  horsConnexion: 'encourageante',
};

// Donnée du serveur absente (progrès ou album lus hors ligne, story #246) : une phrase rassurante, jamais de
// message technique ; les jeux restent tous jouables (enveloppe en cache, réponses gardées dans la file d'envois).
export const MESSAGE_HORS_CONNEXION = 'Pas de connexion pour l’instant, tes jeux sont toujours là !';

export const expressionDe = (contexte) => CONTEXTES_MASCOTTE[contexte] ?? REPOS;
export const expressionValide = (expression) => (EXPRESSIONS_PILOU.includes(expression) ? expression : REPOS);

// Moments fêtés par des confettis (leur son est celui de l'événement, clochettes comprises : SONS_FETE) : jamais une réponse à revoir.
export const CONTEXTES_CELEBRES = ['bonneReponse', 'autocollantGagne'];
export const estCelebre = (contexte) => CONTEXTES_CELEBRES.includes(contexte);

// Célébration : courte (< 2 s, délai du dernier confetti compris), jamais bloquante (calque sans pointeur),
// rejouée seulement quand l'événement change. Mouvement réduit : aucun confetti, l'expression change seule.
export const DUREE_CONFETTI_MS = 1200;
export const DUREE_MAX_CELEBRATION_MS = 2000;

// Confettis : position horizontale (sur 100), vague de départ (délai `VAGUES_MS`, aussi écrit dans styles.css),
// forme (indice dans le dessin). Les couleurs sont celles du dessin (components/Mascotte.jsx).
export const VAGUES_MS = [0, 100, 200, 300];
export const NOMBRE_FORMES = 3;
export const CONFETTIS = [
  { x: 6, vague: 0, forme: 0 },
  { x: 18, vague: 2, forme: 1 },
  { x: 30, vague: 1, forme: 2 },
  { x: 42, vague: 3, forme: 0 },
  { x: 54, vague: 0, forme: 1 },
  { x: 66, vague: 2, forme: 2 },
  { x: 78, vague: 1, forme: 0 },
  { x: 88, vague: 3, forme: 2 },
  { x: 12, vague: 3, forme: 1 },
  { x: 60, vague: 1, forme: 0 },
];

export const dureeCelebration = (confettis = CONFETTIS) => DUREE_CONFETTI_MS + Math.max(0, ...confettis.map((c) => VAGUES_MS[c.vague]));

// La fête est dessinée seulement s'il y a un événement et que le mouvement n'est pas réduit.
export const celebrationAnimee = ({ celebration, mouvementReduit }) => Boolean(celebration) && !mouvementReduit;
