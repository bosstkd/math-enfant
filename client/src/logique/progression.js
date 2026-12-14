// Règle de passage de niveau (logique pure, sans React).
// Une série compte les calculs réussis du premier coup (« Réessayer » ne change pas le bilan).
// Seuil et niveaux : source unique partagée avec le serveur (partage/niveaux.js, revérifiée par `niveauRetenu`).
import { NIVEAU_MAX, NIVEAU_MIN, SEUIL_MONTEE, TAILLE_SERIE, niveauApresSerie, niveauxReussis, serieReussie } from '../../../partage/niveaux.js';

export { NIVEAU_MAX, NIVEAU_MIN, SEUIL_MONTEE, TAILLE_SERIE };
export const SEUIL_REJOUER = 2; // ≤ 2 bonnes réponses sur 5 : on propose de rejouer le même niveau

// Ramène une valeur quelconque à un niveau valide (1 par défaut).
export function niveauValide(valeur) {
  const n = Number(valeur);
  if (!Number.isInteger(n)) return NIVEAU_MIN;
  return Math.min(NIVEAU_MAX, Math.max(NIVEAU_MIN, n));
}

// Bilan d'une série : { niveau, issue }. Jamais de rétrogradation.
// issue : 'monte' (niveau suivant débloqué), 'sommet' (déjà au niveau max),
//         'continue' (3 sur 5 : même niveau), 'rejouer' (≤ 2 : rejouer le même niveau).
export function bilanSerie(niveau, bonnes) {
  const actuel = niveauValide(niveau);
  const suivant = niveauApresSerie(actuel, bonnes);
  if (suivant > actuel) return { niveau: suivant, issue: 'monte' };
  if (serieReussie(bonnes)) return { niveau: actuel, issue: 'sommet' };
  if (bonnes <= SEUIL_REJOUER) return { niveau: actuel, issue: 'rejouer' };
  return { niveau: actuel, issue: 'continue' };
}

// Messages de Pilou en fin de série (une phrase, aucun mot négatif, aucun score).
export const MESSAGES_FIN = {
  monte: 'Bravo, nouveau niveau débloqué !',
  sommet: 'Champion, tu es tout en haut !',
  continue: 'Bien joué, encore une série ?',
  rejouer: 'On rejoue ce niveau ensemble ?',
};

// Libellé du bouton de fin de série.
export const BOUTONS_FIN = {
  monte: 'Continuer',
  sommet: 'Rejouer',
  continue: 'Rejouer',
  rejouer: 'Rejouer',
};

// Tableau de progression : état d'une notion (une opération) d'après sa dernière série.
// 'acquise' si la dernière série est réussie à 4 sur 5 ou plus, 'a-revoir' sinon, 'a-decouvrir' si jamais jouée.
// Seule source de cette règle : l'API renvoie les séries brutes (`series`), jamais d'état de notion calculé.
export const SEUIL_ACQUISE = SEUIL_MONTEE;

export function etatNotion(serie) {
  if (!serie) return 'a-decouvrir';
  return serie.bonnes >= SEUIL_ACQUISE ? 'acquise' : 'a-revoir';
}

// Ramène une série enregistrée à { niveau, bonnes, le } ou null si illisible.
export function serieValide(serie) {
  if (!serie || typeof serie !== 'object') return null;
  const bonnes = Number(serie.bonnes);
  if (!Number.isInteger(bonnes) || bonnes < 0 || bonnes > TAILLE_SERIE) return null;
  const n = Number(serie.niveau);
  if (!Number.isInteger(n) || n < NIVEAU_MIN || n > NIVEAU_MAX) return null;
  const le = typeof serie.le === 'string' && !Number.isNaN(Date.parse(serie.le)) ? serie.le : null;
  return { niveau: n, bonnes, le };
}

// Fusion de la dernière série navigateur/serveur, sans comparer d'horloges (les dates `le` du navigateur et du
// serveur peuvent être décalées). On s'appuie sur les compteurs, comme `fusionnerTotaux` :
// - une série encore en attente d'envoi (`enAttente.exercices` > 0) est forcément la plus récente : navigateur ;
// - le navigateur a compté plus de calculs que le serveur (sauvegarde serveur perdue) : navigateur ;
// - sinon le serveur a reçu toutes les séries de ce navigateur, dans l'ordre : sa dernière série fait foi.
export function fusionnerSerie(local, serveur, { totalLocal, totalServeur, enAttente } = {}) {
  const l = serieValide(local);
  const s = serieValide(serveur);
  if (!s) return l;
  if (!l) return s;
  if (totauxValides(enAttente).exercices > 0) return l;
  return totauxValides(totalLocal).exercices > totauxValides(totalServeur).exercices ? l : s;
}

// Libellés courts affichés à l'enfant (aucun mot négatif).
export const LIBELLES_NOTION = {
  acquise: 'Acquis',
  'a-revoir': 'À revoir',
  'a-decouvrir': 'À découvrir',
};
// Noms de dessins SVG (components/Dessin.jsx).
export const ICONES_NOTION = {
  acquise: 'coche',
  'a-revoir': 'boucle',
  'a-decouvrir': 'pousse',
};

// Cumul des réponses d'une opération (mode parent) : { bonnes, exercices }, bonnes = réussis du 1er coup.
export function totauxValides(totaux) {
  const bonnes = Number(totaux?.bonnes);
  const exercices = Number(totaux?.exercices);
  if (!Number.isInteger(bonnes) || !Number.isInteger(exercices) || bonnes < 0 || bonnes > exercices) {
    return { bonnes: 0, exercices: 0 };
  }
  return { bonnes, exercices };
}

// Taux de bonnes réponses en pourcentage entier, ou null si aucun calcul joué.
export function tauxReussite(totaux) {
  const { bonnes, exercices } = totauxValides(totaux);
  return exercices === 0 ? null : Math.round((100 * bonnes) / exercices);
}

// Somme de deux cumuls.
export function additionnerTotaux(a, b) {
  const ta = totauxValides(a);
  const tb = totauxValides(b);
  return { bonnes: ta.bonnes + tb.bonnes, exercices: ta.exercices + tb.exercices };
}

// Fusion exacte du cumul : celui du serveur + les séries pas encore reçues par le serveur (`enAttente`).
// Le cumul du navigateur ne l'emporte que s'il compte davantage de calculs (sauvegarde serveur perdue).
export function fusionnerTotaux(local, serveur, enAttente) {
  const tl = totauxValides(local);
  const ts = additionnerTotaux(serveur, enAttente);
  return tl.exercices > ts.exercices ? tl : ts;
}

// File d'envois de progression (navigateur) : [{ id, operation, niveau, serie?: { niveau, bonnes, numero?, le?, cumul?, niveauxReussis? } }].
// Taille bornée sans rien perdre du cumul : au-delà de `max`, l'envoi le plus ancien qui a un successeur pour la
// même notion est fusionné dans ce successeur (niveau max, série la plus récente, ancienne série ajoutée à `cumul`, ses niveaux
// réussis à `niveauxReussis`).
export const ENVOIS_MAX = 100;

// Cumul porté par un envoi (sa série + les séries regroupées avec elle).
export function totauxEnvoi(envoi) {
  if (!envoi?.serie) return { bonnes: 0, exercices: 0 };
  return additionnerTotaux({ bonnes: envoi.serie.bonnes, exercices: TAILLE_SERIE }, envoi.serie.cumul);
}

function fusionnerEnvois(ancien, recent) {
  const niveau = Math.max(ancien.niveau, recent.niveau);
  if (!ancien.serie) return { ...recent, niveau };
  if (!recent.serie) return { ...recent, niveau, serie: ancien.serie };
  const cumul = additionnerTotaux(recent.serie.cumul, totauxEnvoi(ancien));
  // Séries réussies de l'envoi absorbé : gardées pour que le serveur rejoue chaque montée (partage/niveaux.js).
  const reussis = niveauxReussis({ niveauxReussis: [...(recent.serie.niveauxReussis ?? []), ...niveauxReussis(ancien.serie)] });
  const serie = { ...recent.serie, cumul };
  if (reussis.length) serie.niveauxReussis = reussis;
  return { ...recent, niveau, serie };
}

export function compacterEnvois(envois, max = ENVOIS_MAX) {
  const file = [...envois];
  while (file.length > max) {
    const i = file.findIndex((e, k) => file.some((f, l) => l > k && f.operation === e.operation));
    if (i < 0) {
      file.shift(); // impossible dès que max ≥ nombre de notions (garde-fou)
      continue;
    }
    const j = file.findIndex((f, l) => l > i && f.operation === file[i].operation);
    file[j] = fusionnerEnvois(file[i], file[j]);
    file.splice(i, 1);
  }
  return file;
}
