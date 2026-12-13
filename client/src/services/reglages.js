import { choixSynchronisation, operationsActivesValides } from '../logique/reglages.js';
import { BASE_API_PROFILS, echecTransitoire, ecrire, lire, obtenirProfil } from './progression.js';

// Réglages du mode parent (opérations proposées à l'enfant), par profil anonyme.
// Gardés dans le navigateur `{ operationsActives, version, enAttente }` et sauvegardés sur le serveur.
// - `version` : compteur du serveur (pas d'horloge) ; une version serveur plus grande l'emporte.
// - `enAttente` : changement local pas encore accepté par le serveur ; renvoyé à la synchronisation suivante.
// - Chaque modification est signée par la clé parent (secret aléatoire du navigateur, en-tête `X-Cle-Parent`) :
//   le serveur refuse toute autre clé que celle qui a protégé le profil.

export const CLE_REGLAGES = 'maths-en-jouant.reglages';
export const CLE_CLE_PARENT = 'maths-en-jouant.cle-parent';

const FORMAT_CLE = /^[0-9a-f]{64}$/;
const urlReglages = () => `${BASE_API_PROFILS}/${obtenirProfil()}/reglages`;
const versionValide = (v) => (Number.isInteger(v) && v >= 0 ? v : 0);
const memeListe = (a, b) => a.length === b.length && a.every((x, i) => x === b[i]);

// Clé parent du navigateur (64 caractères hexadécimaux) ; créée au premier appel puis réutilisée.
export function obtenirCleParent() {
  const existante = lire(CLE_CLE_PARENT);
  if (existante && FORMAT_CLE.test(existante)) return existante;
  const octets = new Uint8Array(32);
  globalThis.crypto.getRandomValues(octets);
  const cle = [...octets].map((o) => o.toString(16).padStart(2, '0')).join('');
  ecrire(CLE_CLE_PARENT, cle);
  return cle;
}

function reglagesStockes() {
  try {
    const brut = JSON.parse(lire(CLE_REGLAGES) ?? 'null');
    if (!brut || typeof brut !== 'object') return null;
    // ancien format { operationsActives, le } : jamais confirmé par une version serveur, on le renvoie
    const ancien = brut.version === undefined && typeof brut.le === 'string';
    return {
      operationsActives: operationsActivesValides(brut.operationsActives),
      version: versionValide(brut.version),
      enAttente: brut.enAttente === true || ancien,
    };
  } catch {
    return null;
  }
}

const stocker = (reglages) => ecrire(CLE_REGLAGES, JSON.stringify(reglages));

// Opérations actives (toutes par défaut).
export function operationsActivesLocales() {
  return reglagesStockes()?.operationsActives ?? operationsActivesValides(null);
}

// Envoie la liste au serveur. Acceptée : version du serveur retenue. Refusée (4xx) : n'est plus renvoyée,
// le serveur fera foi. Réseau, serveur indisponible, 408 ou 429 : reste en attente.
async function envoyer(operationsActives) {
  let rep;
  try {
    rep = await fetch(urlReglages(), {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', 'X-Cle-Parent': obtenirCleParent() },
      body: JSON.stringify({ operationsActives }),
    });
  } catch {
    return; // hors ligne
  }
  if (echecTransitoire(rep.status)) return;
  const courant = reglagesStockes();
  // un autre changement a été fait entre-temps : il reste en attente
  if (courant && !memeListe(courant.operationsActives, operationsActives)) return;
  if (rep.ok) {
    let corps = {};
    try {
      corps = (await rep.json()) ?? {};
    } catch {
      corps = {};
    }
    stocker({ operationsActives, version: versionValide(corps.version), enAttente: false });
  } else {
    stocker({ operationsActives, version: 0, enAttente: false });
  }
}

// Renvoie le changement en attente s'il y en a un (renvoi automatique) ; promesse partagée.
let renvoiEnCours = null;
export const reglagesEnAttente = () => reglagesStockes()?.enAttente === true;
export function envoyerReglagesEnAttente() {
  if (!renvoiEnCours) {
    renvoiEnCours = (reglagesEnAttente() ? envoyer(reglagesStockes().operationsActives) : Promise.resolve()).finally(() => {
      renvoiEnCours = null;
    });
  }
  return renvoiEnCours;
}

// Synchronise avec le serveur (envoi du changement en attente, puis lecture). Hors ligne : réglages locaux.
export async function synchroniserReglages() {
  try {
    await envoyerReglagesEnAttente();
    const rep = await fetch(urlReglages(), { headers: { Accept: 'application/json' } });
    if (rep.ok) {
      const serveur = (await rep.json()) ?? {};
      const local = reglagesStockes();
      const choix = choixSynchronisation(local, versionValide(serveur.version));
      if (choix === 'serveur' && Array.isArray(serveur.operationsActives)) {
        stocker({
          operationsActives: operationsActivesValides(serveur.operationsActives),
          version: versionValide(serveur.version),
          enAttente: false,
        });
      } else if (choix === 'envoyer' && !local.enAttente) {
        await envoyer(local.operationsActives); // sauvegarde serveur en retard
      }
    }
  } catch {
    // hors ligne : on garde les réglages locaux
  }
  return operationsActivesLocales();
}

// Enregistre les opérations actives (localement tout de suite, puis sur le serveur). Renvoie la liste retenue.
export async function enregistrerOperationsActives(liste) {
  const operationsActives = operationsActivesValides(liste);
  stocker({ operationsActives, version: reglagesStockes()?.version ?? 0, enAttente: true });
  await envoyer(operationsActives);
  return operationsActives;
}
