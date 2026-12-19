// Anciens progrès de l'appareil (story #298). Aucun texte ici (messages : components/AnciensProgres.jsx).
// Avant les comptes, cet appareil rangeait sa progression sur le serveur sous un profil anonyme
// (`maths-en-jouant.profil`) protégé par une clé secrète (`maths-en-jouant.cle-parent`, 64 caractères hexadécimaux),
// toujours présents dans le stockage des anciens appareils. Quand la migration automatique du serveur n'a pas pu les
// rattacher (conflit avec un autre ancien appareil), le parent connecté les rattache au profil d'enfant de son choix :
// `POST api/profils/{profil}/rattachement` `{ ancienProfil, cle }` (la clé prouve l'ancien profil).
// Issue définitive (rattachés, rien à rattacher, clé refusée) → l'identifiant et la clé sont effacés de l'appareil :
// la proposition ne revient plus.
import { sessionPerdue } from './compteAppareil.js';
import { effacer, lire } from './stockage.js';

export const CLE_ANCIEN_PROFIL = 'maths-en-jouant.profil';
export const CLE_ANCIENNE_CLE = 'maths-en-jouant.cle-parent';

const FORMAT_CLE = /^[0-9a-f]{64}$/;
const FORMAT_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

/** `{ ancienProfil, cle }` si l'appareil garde un ancien profil anonyme et sa clé, sinon null. */
export function anciensProgresDeLAppareil() {
  const ancienProfil = lire(CLE_ANCIEN_PROFIL);
  const cle = lire(CLE_ANCIENNE_CLE);
  if (!FORMAT_UUID.test(ancienProfil ?? '') || !FORMAT_CLE.test(cle ?? '')) return null;
  return { ancienProfil, cle };
}

/**
 * Story #322 : identifiant de l'ancien profil anonyme d'un appareil qui n'a pas (ou plus) sa clé, sinon null. Sans
 * clé, l'API ne peut rien rattacher : le parent communique ce code à l'exploitant, qui rattache les progrès depuis le
 * serveur (`node src/anciensProgres.js`).
 */
export function ancienProfilSansCle() {
  const ancienProfil = lire(CLE_ANCIEN_PROFIL);
  if (!FORMAT_UUID.test(ancienProfil ?? '') || FORMAT_CLE.test(lire(CLE_ANCIENNE_CLE) ?? '')) return null;
  return ancienProfil;
}

/** Le parent a transmis le code (ou n'en veut plus) : il n'est plus affiché. */
export function oublierAncienProfil() {
  effacer(CLE_ANCIEN_PROFIL);
  effacer(CLE_ANCIENNE_CLE);
}

/**
 * Rattache les anciens progrès de l'appareil au profil d'enfant `profil` du compte connecté. Renvoie
 * `{ statut: 'rattaches' | 'aucun' | 'refuses' | 'deconnecte' | 'indisponible', bilan? }`.
 */
export async function rattacherAnciensProgres(profil) {
  const ancien = anciensProgresDeLAppareil();
  if (!ancien) return { statut: 'aucun' };
  let rep;
  try {
    rep = await fetch(`${import.meta.env.BASE_URL}api/profils/${encodeURIComponent(profil)}/rattachement`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify(ancien),
    });
  } catch {
    return { statut: 'indisponible' };
  }
  let corps = null;
  try {
    corps = await rep.json();
  } catch {
    // corps illisible
  }
  if (rep.status === 401) {
    sessionPerdue();
    return { statut: 'deconnecte' };
  }
  if (rep.ok) {
    oublierAncienProfil();
    return { statut: 'rattaches', bilan: corps?.bilan ?? null };
  }
  if (rep.status === 404 || rep.status === 409) {
    oublierAncienProfil();
    return { statut: 'aucun' };
  }
  if (rep.status === 400 || (rep.status === 403 && corps?.code === 'preuve-refusee')) {
    oublierAncienProfil();
    return { statut: 'refuses' };
  }
  return { statut: 'indisponible' }; // 403 profil hors du compte, 429, 5xx : rien d'effacé, proposé à nouveau
}
