import { etatSon } from '../logique/sons.js';
import { abonnerJoueur, profilJoue } from './joueurs.js';
import { abonnerReglages, sonsAutorisesLocaux } from './reglages.js';
import { cleDuProfil, ecrire, lire } from './stockage.js';

// Choix de l'enfant (bouton son, story #232) : gardé sur l'appareil seulement (aucune donnée personnelle,
// jamais envoyé au serveur), retrouvé après fermeture de l'application. Actif par défaut. Propre à chaque profil
// d'enfant (story #258), comme le réglage « Sons » du parent.
export const CLE_SON_ENFANT = 'maths-en-jouant.son';
export const SON_ACTIF = 'actif';
export const SON_COUPE = 'coupe';

export const sonEnfantLocal = (profil = profilJoue()) => lire(cleDuProfil(CLE_SON_ENFANT, profil)) !== SON_COUPE;

const abonnes = new Set();
const prevenir = () => {
  for (const fonction of [...abonnes]) fonction();
};

export function choisirSonEnfant(actif, profil = profilJoue()) {
  ecrire(cleDuProfil(CLE_SON_ENFANT, profil), actif ? SON_ACTIF : SON_COUPE);
  prevenir();
}

// État appliqué : réglage du parent d'abord, puis choix de l'enfant.
export const etatSonLocal = () => etatSon({ parent: sonsAutorisesLocaux(), enfant: sonEnfantLocal() });

// Prévient `fonction` à chaque changement (choix de l'enfant, réglage « Sons » du parent, autre profil actif) ;
// renvoie l'arrêt.
export function abonnerSon(fonction) {
  abonnes.add(fonction);
  const arreterReglages = abonnerReglages(fonction);
  const arreterJoueur = abonnerJoueur(fonction);
  return () => {
    abonnes.delete(fonction);
    arreterReglages();
    arreterJoueur();
  };
}
