import { etatSon } from '../logique/sons.js';
import { ecrire, lire } from './progression.js';
import { abonnerReglages, sonsAutorisesLocaux } from './reglages.js';

// Choix de l'enfant (bouton son, story #232) : gardé sur l'appareil seulement (aucune donnée personnelle,
// jamais envoyé au serveur), retrouvé après fermeture de l'application. Actif par défaut.
export const CLE_SON_ENFANT = 'maths-en-jouant.son';
export const SON_ACTIF = 'actif';
export const SON_COUPE = 'coupe';

export const sonEnfantLocal = () => lire(CLE_SON_ENFANT) !== SON_COUPE;

const abonnes = new Set();
const prevenir = () => {
  for (const fonction of [...abonnes]) fonction();
};

export function choisirSonEnfant(actif) {
  ecrire(CLE_SON_ENFANT, actif ? SON_ACTIF : SON_COUPE);
  prevenir();
}

// État appliqué : réglage du parent d'abord, puis choix de l'enfant.
export const etatSonLocal = () => etatSon({ parent: sonsAutorisesLocaux(), enfant: sonEnfantLocal() });

// Prévient `fonction` à chaque changement (choix de l'enfant ou réglage « Sons » du parent) ; renvoie l'arrêt.
export function abonnerSon(fonction) {
  abonnes.add(fonction);
  const arreterReglages = abonnerReglages(fonction);
  return () => {
    abonnes.delete(fonction);
    arreterReglages();
  };
}
