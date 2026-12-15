// Jeu « Le panier » : des objets illustrés à manipuler au toucher.
// - Mode sachets (espace Multiplication) : remplir N sachets identiques de K objets, puis dire le total (N × K).
// - Mode partage (espace Division) : partager équitablement des objets entre P personnages, puis dire combien
//   chacun reçoit. Le nombre à partager est construit à partir de la réponse : total = réponse × P (division exacte).
// Logique pure, sans React ; `aleatoire` injectable. La progression est celle de la notion de l'opération
// (aucune règle de niveau ni de notion ici).

import { TAILLE_SERIE, propositions } from './generateur.js';
import { niveauValide } from './progression.js';

// Jeu « Le panier » proposé dans chaque espace (seulement si le parent a activé l'opération).
// `mode` sert aussi de préfixe de partie mémorisée (`panier-<mode>`) et d'identifiant de présentation.
export const JEUX_PANIER = {
  multiplication: { mode: 'sachets', titre: 'Le panier' },
  division: { mode: 'partage', titre: 'Le panier' },
};
export const proposePanier = (operationId) => Object.hasOwn(JEUX_PANIER, operationId);
export const jeuPanier = (operationId) => JEUX_PANIER[operationId] ?? null;
export const clePartiePanier = (operationId) => `panier-${JEUX_PANIER[operationId].mode}`;

// Objets du panier (≥ 8 sortes) : `dessin` = nom d'un dessin SVG local (components/Dessin.jsx).
export const OBJETS_PANIER = [
  { id: 'pomme', nom: 'Pomme', dessin: 'pomme' },
  { id: 'fraise', nom: 'Fraise', dessin: 'fraise' },
  { id: 'bonbon', nom: 'Bonbon', dessin: 'bonbon' },
  { id: 'biscuit', nom: 'Biscuit', dessin: 'biscuit' },
  { id: 'etoile', nom: 'Étoile', dessin: 'etoile' },
  { id: 'bille', nom: 'Bille', dessin: 'bille' },
  { id: 'carotte', nom: 'Carotte', dessin: 'carotte' },
  { id: 'banane', nom: 'Banane', dessin: 'banane' },
  { id: 'croissant', nom: 'Croissant', dessin: 'croissant' },
  { id: 'poire', nom: 'Poire', dessin: 'poire' },
];
export const trouverObjetPanier = (id) => OBJETS_PANIER.find((o) => o.id === id) ?? null;

// Personnages du partage (visages d'enfants, sans prénom).
export const PERSONNAGES = ['enfant-1', 'enfant-2', 'enfant-3', 'enfant-4', 'enfant-5'];

// Bornes par niveau (mêmes paliers que les tables du générateur : 1–5, 2–7, 6–10, ramenées à ce qui se manipule
// au toucher sur un téléphone : au plus OBJETS_MAX objets à poser).
// sachets : N (nombre de sachets) ; parSachet : K ; personnages : P ; chacun : réponse de la division.
export const NIVEAUX_PANIER = {
  1: { sachets: [2, 3], parSachet: [1, 5], personnages: [2, 3], chacun: [1, 5] },
  2: { sachets: [2, 4], parSachet: [2, 7], personnages: [2, 4], chacun: [2, 7] },
  3: { sachets: [3, 5], parSachet: [6, 8], personnages: [3, 5], chacun: [6, 8] },
};
export const OBJETS_MAX = 40;

const entier = ([min, max], al) => min + Math.floor(al() * (max - min + 1));
const choisir = (liste, al) => liste[Math.min(liste.length - 1, Math.floor(al() * liste.length))];
const somme = (l) => l.reduce((s, v) => s + v, 0);

function tirer(liste, nombre, al) {
  const reste = [...liste];
  const choix = [];
  while (choix.length < nombre && reste.length > 0) choix.push(reste.splice(Math.floor(al() * reste.length), 1)[0]);
  return choix;
}

export function genererEnonceSachets(niveau = 1, aleatoire = Math.random) {
  const regle = NIVEAUX_PANIER[niveauValide(niveau)];
  const objet = choisir(OBJETS_PANIER, aleatoire);
  const sachets = entier(regle.sachets, aleatoire);
  const parSachet = entier(regle.parSachet, aleatoire);
  const resultat = sachets * parSachet;
  return {
    operation: 'multiplication',
    contexte: 'panier',
    mode: 'sachets',
    objetPanier: objet.id,
    nomObjet: objet.nom,
    objet: objet.dessin,
    sachets,
    parSachet,
    a: sachets,
    b: parSachet,
    resultat,
    total: resultat,
    enonce: `sachets:${sachets}x${parSachet}:${objet.id}`,
    propositions: propositions(resultat, aleatoire),
  };
}

// Division construite à partir de la réponse : `chacun` et `personnages` tirés, total = chacun × personnages.
export function genererEnoncePartage(niveau = 1, aleatoire = Math.random) {
  const regle = NIVEAUX_PANIER[niveauValide(niveau)];
  const objet = choisir(OBJETS_PANIER, aleatoire);
  const personnages = entier(regle.personnages, aleatoire);
  const chacun = entier(regle.chacun, aleatoire);
  const total = chacun * personnages;
  return {
    operation: 'division',
    contexte: 'panier',
    mode: 'partage',
    objetPanier: objet.id,
    nomObjet: objet.nom,
    objet: objet.dessin,
    personnages,
    visages: tirer(PERSONNAGES, personnages, aleatoire),
    a: total,
    b: personnages,
    resultat: chacun,
    total,
    enonce: `partage:${total}/${personnages}:${objet.id}`,
    propositions: propositions(chacun, aleatoire),
  };
}

function serieSansDoublon(generer, taille) {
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

// Série du panier de l'opération (signature de `generer` de <Exercice> : (operationId, niveau, aleatoire)).
export function genererSeriePanier(operationId, niveau = 1, aleatoire = Math.random, taille = TAILLE_SERIE) {
  if (operationId === 'multiplication') return serieSansDoublon(() => genererEnonceSachets(niveau, aleatoire), taille);
  if (operationId === 'division') return serieSansDoublon(() => genererEnoncePartage(niveau, aleatoire), taille);
  throw new Error(`Panier indisponible pour : ${operationId}`);
}

// ---------- Manipulation (état de l'énoncé, gardé en brouillon) ----------
// État : { contenus: [n par sachet ou par personnage], choisis: objets touchés dans la réserve, prêts à être posés }.

export const nombreReceveurs = (exercice) => (exercice.mode === 'sachets' ? exercice.sachets : exercice.personnages);
export const etatInitial = (exercice) => ({ contenus: Array(nombreReceveurs(exercice)).fill(0), choisis: 0 });
export const resteReserve = (etat, exercice) => exercice.total - somme(etat.contenus);

// État relu (brouillon, partie reprise) : illisible ou incohérent → état de départ.
export function etatPanierValide(etat, exercice) {
  const n = nombreReceveurs(exercice);
  if (!etat || !Array.isArray(etat.contenus) || etat.contenus.length !== n) return etatInitial(exercice);
  if (!etat.contenus.every((c) => Number.isInteger(c) && c >= 0)) return etatInitial(exercice);
  const reste = exercice.total - somme(etat.contenus);
  if (reste < 0 || !Number.isInteger(etat.choisis) || etat.choisis < 0 || etat.choisis > reste) return etatInitial(exercice);
  return etat;
}

// Toucher un objet de la réserve : le prendre (un de plus) ou, s'il est déjà pris, le reposer.
export function toucherObjet(etat, exercice, index) {
  const reste = resteReserve(etat, exercice);
  if (index < etat.choisis) return { ...etat, choisis: etat.choisis - 1 };
  return { ...etat, choisis: Math.min(reste, etat.choisis + 1) };
}

// Toucher un sachet / un personnage : les objets pris y sont posés (rien de pris → rien ne change).
export function deposer(etat, receveur) {
  if (etat.choisis === 0) return etat;
  const contenus = etat.contenus.map((c, i) => (i === receveur ? c + etat.choisis : c));
  return { contenus, choisis: 0 };
}

// Reprendre un objet d'un sachet / d'un personnage : il retourne dans la réserve.
export function reprendre(etat, receveur) {
  if (!(etat.contenus[receveur] > 0)) return etat;
  return { contenus: etat.contenus.map((c, i) => (i === receveur ? c - 1 : c)), choisis: 0 };
}

// ---------- Validation ----------

export const sachetsIdentiques = (contenus) => Array.isArray(contenus) && contenus.length > 0 && contenus.every((c) => c === contenus[0]);

// Sachets justes : autant de sachets que demandé, tous identiques, de K objets chacun (donc N × K en tout).
export const sachetsJustes = (contenus, exercice) =>
  sachetsIdentiques(contenus) && contenus.length === exercice.sachets && contenus[0] === exercice.parSachet;

// Partage équitable : tous les objets donnés, chacun en reçoit autant.
export const partageEquitable = (contenus, exercice) =>
  sachetsIdentiques(contenus) && contenus.length === exercice.personnages && somme(contenus) === exercice.total;

// Réponse transmise à <Exercice> : le nombre choisi seulement si la manipulation est juste (sachets identiques
// de K objets / partage équitable) ; sinon null, ce qui donne une réponse à revoir.
export function reponsePanier(exercice, contenus, choix) {
  const juste = exercice.mode === 'sachets' ? sachetsJustes(contenus, exercice) : partageEquitable(contenus, exercice);
  return juste ? choix : null;
}
