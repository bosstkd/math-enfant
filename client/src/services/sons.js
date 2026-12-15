// Service sonore unique de l'espace enfant (story #231) : préchargement, déblocage au premier toucher,
// lecture par type d'événement. Appelé seulement par les composants partagés (Exercice, PorteMonnaie,
// Mascotte (dont le son de célébration), PresentationJeu, LigneNumerique (saut de la grenouille)) et par l'écoute des boutons installée ici : les jeux n'ont aucun code sonore.
// - Aucun son avant le premier toucher : le contexte audio (Web Audio) n'est créé que pendant ce geste
//   (Chrome Android : aucun avertissement d'autoplay ; Safari iOS : tampon vide joué pour déverrouiller la sortie).
// - Les fichiers sont des ressources de l'application (import Vite → même origine, sous BASE_HREF) : aucune adresse externe.
// - Web Audio respecte le mode silencieux de l'iPhone (session « ambient » demandée quand elle existe).
// - Aucune musique de fond : seulement des sons courts déclenchés par un geste de l'enfant.
// - Bouton son (story #232) : `autorise()` est relu à chaque son ; réglage « Sons » du parent puis choix de l'enfant.
// - Toute impossibilité (navigateur sans Web Audio, fichier illisible) est silencieuse : jamais d'erreur en console.
import bravo from '../assets/sons/bravo.wav';
import celebration from '../assets/sons/celebration.wav';
import caisse from '../assets/sons/caisse.wav';
import clic from '../assets/sons/clic.wav';
import encourage from '../assets/sons/encourage.wav';
import fanfare from '../assets/sons/fanfare.wav';
import mascotte from '../assets/sons/mascotte.wav';
import piece from '../assets/sons/piece.wav';
import saut from '../assets/sons/saut.wav';
import { etatSonLocal } from './preferenceSon.js';

// Son de la célébration de Pilou (story #238 : confettis d'une bonne réponse ou d'un autocollant gagné).
export const SON_CELEBRATION = 'celebration';

export const FICHIERS_SONS = { bravo, encourage, clic, piece, caisse, fanfare, mascotte, celebration, saut };

// Gestes qui comptent comme premier toucher (activation utilisateur reconnue par Safari et Chrome).
export const EVENEMENTS_DEBLOCAGE = ['touchend', 'pointerup', 'click', 'keydown'];

// Zone sans son (mode parent) : attribut posé sur la page.
export const ATTRIBUT_SANS_SON = 'data-sans-son';

const classeContexte = (fenetre) => fenetre?.AudioContext ?? fenetre?.webkitAudioContext ?? null;
const ignorer = () => {};
const silencieux = (promesse) => {
  promesse?.catch?.(ignorer);
};

export function creerServiceSon({
  fichiers = FICHIERS_SONS,
  charger = (url) => fetch(url).then((r) => (r.ok ? r.arrayBuffer() : null)),
  autorise = () => true,
} = {}) {
  let fenetre = null;
  let contexte = null;
  const bruts = new Map(); // nom → promesse du fichier (ArrayBuffer | null)
  const tampons = new Map(); // nom → AudioBuffer décodé
  let sonDuGeste = false; // un son a déjà été joué pendant le clic en cours (pas de « clic » en plus)
  const sonAutorise = () => {
    try {
      return autorise() !== false;
    } catch {
      return false;
    }
  };

  // Préchargement : les fichiers sont téléchargés dès le démarrage (aucun son, aucun contexte audio).
  function precharger() {
    for (const [nom, url] of Object.entries(fichiers)) {
      if (bruts.has(nom)) continue;
      let promesse;
      try {
        promesse = Promise.resolve(charger(url)).catch(() => null);
      } catch {
        promesse = Promise.resolve(null);
      }
      bruts.set(nom, promesse);
    }
  }

  function decoder(nom) {
    return bruts.get(nom)?.then((brut) => {
      if (!brut || !contexte) return;
      return new Promise((ok, ko) => {
        // Forme à rappels (anciens Safari) et forme promesse : les deux gérées.
        silencieux(contexte.decodeAudioData(brut.slice(0), ok, ko));
      }).then((tampon) => tampons.set(nom, tampon), ignorer);
    }, ignorer);
  }

  // Appelé pendant le premier geste : crée le contexte audio, déverrouille la sortie, décode les sons.
  function debloquer() {
    if (contexte) return true;
    const Classe = classeContexte(fenetre);
    if (!Classe) return false;
    try {
      contexte = new Classe();
    } catch {
      contexte = null;
      return false;
    }
    try {
      if (fenetre.navigator?.audioSession) fenetre.navigator.audioSession.type = 'ambient';
    } catch {
      // session audio non réglable : ignoré
    }
    try {
      const source = contexte.createBufferSource();
      source.buffer = contexte.createBuffer(1, 1, 22050);
      source.connect(contexte.destination);
      source.start(0);
    } catch {
      // déverrouillage inutile sur ce navigateur
    }
    if (contexte.state !== 'running') silencieux(contexte.resume?.());
    precharger();
    for (const nom of Object.keys(fichiers)) silencieux(decoder(nom));
    retirerDeblocage();
    return true;
  }

  // Joue le son `nom` ; rien avant le premier toucher, rien si le son n'est pas encore prêt ni si les sons
  // sont coupés (parent ou enfant). Renvoie true si joué.
  function jouer(nom) {
    sonDuGeste = true;
    if (!contexte || !sonAutorise()) return false;
    const tampon = tampons.get(nom);
    if (!tampon) return false;
    try {
      if (contexte.state !== 'running') silencieux(contexte.resume?.());
      const source = contexte.createBufferSource();
      source.buffer = tampon;
      source.connect(contexte.destination);
      source.start(0);
      return true;
    } catch {
      return false;
    }
  }

  // Écoute des boutons : un « clic » pour tout bouton touché dans l'espace enfant, sauf si le geste
  // a déjà son propre son (bonne réponse, pièce, fanfare…), joué par le composant pendant ce même clic.
  const avantClic = () => {
    sonDuGeste = false;
  };
  const apresClic = (evenement) => {
    const cible = evenement.target;
    const bouton = typeof cible?.closest === 'function' ? cible.closest('button') : null;
    if (!sonDuGeste && bouton && !bouton.closest(`[${ATTRIBUT_SANS_SON}]`)) jouer('clic');
    sonDuGeste = false;
  };
  const surGeste = () => {
    debloquer();
  };

  let doc = null;
  function retirerDeblocage() {
    for (const type of EVENEMENTS_DEBLOCAGE) fenetre?.removeEventListener(type, surGeste, true);
  }

  // Installe l'écoute (premier toucher + boutons) ; renvoie la fonction d'arrêt.
  function demarrer(f = globalThis.window, d = globalThis.document) {
    fenetre = f;
    doc = d;
    if (!classeContexte(fenetre)) return ignorer; // navigateur sans Web Audio (ou tests) : aucun son, aucun téléchargement
    precharger();
    if (!contexte) for (const type of EVENEMENTS_DEBLOCAGE) fenetre.addEventListener(type, surGeste, true);
    doc.addEventListener('click', avantClic, true);
    doc.addEventListener('click', apresClic, false);
    return () => {
      retirerDeblocage();
      doc.removeEventListener('click', avantClic, true);
      doc.removeEventListener('click', apresClic, false);
    };
  }

  return { demarrer, jouer, debloquer, estDebloque: () => contexte !== null, estPret: (nom) => tampons.has(nom) };
}

const service = creerServiceSon({ autorise: () => etatSonLocal().actif });
export const demarrerSons = (fenetre, doc) => service.demarrer(fenetre, doc);
export const jouerSon = (nom) => service.jouer(nom);
