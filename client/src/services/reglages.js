import { choixSynchronisation, operationsActivesValides } from '../logique/reglages.js';
import { CLE_CLE_PARENT, echecTransitoire, ecrire, lire, obtenirCleParent, requeteProfil } from './progression.js';

// Réglages du mode parent (opérations proposées à l'enfant, sons autorisés), par profil anonyme.
// Gardés dans le navigateur `{ operationsActives, sons, version, enAttente }` et sauvegardés sur le serveur.
// - `sons` : false = le parent coupe tous les sons de l'espace enfant (défaut : autorisés, story #232).
// - `version` : compteur du serveur (pas d'horloge) ; une version serveur plus grande l'emporte.
// - `enAttente` : changement local pas encore accepté par le serveur ; renvoyé à la synchronisation suivante.
// - Lecture et modification sont signées par la clé du profil (secret aléatoire du navigateur, en-tête
//   `X-Cle-Parent`, `requeteProfil`) : le serveur refuse toute autre clé que celle qui a protégé le profil.

export const CLE_REGLAGES = 'maths-en-jouant.reglages';
export { CLE_CLE_PARENT, obtenirCleParent };

const versionValide = (v) => (Number.isInteger(v) && v >= 0 ? v : 0);
const memeListe = (a, b) => a.length === b.length && a.every((x, i) => x === b[i]);
const memesReglages = (a, b) => memeListe(a.operationsActives, b.operationsActives) && a.sons === b.sons;
const sonsValides = (sons) => sons !== false;

function reglagesStockes() {
  try {
    const brut = JSON.parse(lire(CLE_REGLAGES) ?? 'null');
    if (!brut || typeof brut !== 'object') return null;
    // ancien format { operationsActives, le } : jamais confirmé par une version serveur, on le renvoie
    const ancien = brut.version === undefined && typeof brut.le === 'string';
    return {
      operationsActives: operationsActivesValides(brut.operationsActives),
      sons: sonsValides(brut.sons),
      version: versionValide(brut.version),
      enAttente: brut.enAttente === true || ancien,
    };
  } catch {
    return null;
  }
}

// Abonnés prévenus à chaque changement local (bouton son de l'enfant : réglage « Sons » du parent).
const abonnes = new Set();
export function abonnerReglages(fonction) {
  abonnes.add(fonction);
  return () => abonnes.delete(fonction);
}

function stocker(reglages) {
  ecrire(CLE_REGLAGES, JSON.stringify(reglages));
  for (const fonction of [...abonnes]) fonction();
}

// Réglages locaux complets (défauts : toutes les opérations, sons autorisés).
const reglagesLocaux = () => reglagesStockes() ?? { operationsActives: operationsActivesValides(null), sons: true, version: 0 };

// Opérations actives (toutes par défaut).
export function operationsActivesLocales() {
  return reglagesLocaux().operationsActives;
}

// Sons autorisés par le parent (oui par défaut).
export function sonsAutorisesLocaux() {
  return reglagesLocaux().sons;
}

// Envoie la liste au serveur. Acceptée : version du serveur retenue. Refusée (4xx) : n'est plus renvoyée,
// le serveur fera foi. Réseau, serveur indisponible, 408 ou 429 : reste en attente. 403 (profil approprié
// par une autre clé) : nouveau profil créé par `requeteProfil`, le changement reste en attente pour lui.
async function envoyer({ operationsActives, sons }) {
  let rep;
  try {
    rep = await requeteProfil('reglages', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ operationsActives, sons }),
    });
  } catch {
    return; // hors ligne
  }
  if (echecTransitoire(rep.status) || rep.status === 403) return;
  const courant = reglagesStockes();
  // un autre changement a été fait entre-temps : il reste en attente
  if (courant && !memesReglages(courant, { operationsActives, sons })) return;
  if (rep.ok) {
    let corps = {};
    try {
      corps = (await rep.json()) ?? {};
    } catch {
      corps = {};
    }
    stocker({ operationsActives, sons, version: versionValide(corps.version), enAttente: false });
  } else {
    stocker({ operationsActives, sons, version: 0, enAttente: false });
  }
}

// Renvoie le changement en attente s'il y en a un (renvoi automatique) ; promesse partagée.
let renvoiEnCours = null;
export const reglagesEnAttente = () => reglagesStockes()?.enAttente === true;
export function envoyerReglagesEnAttente() {
  if (!renvoiEnCours) {
    renvoiEnCours = (reglagesEnAttente() ? envoyer(reglagesStockes()) : Promise.resolve()).finally(() => {
      renvoiEnCours = null;
    });
  }
  return renvoiEnCours;
}

// Synchronise avec le serveur (envoi du changement en attente, puis lecture). Hors ligne : réglages locaux.
export async function synchroniserReglages() {
  try {
    await envoyerReglagesEnAttente();
    const rep = await requeteProfil('reglages', { headers: { Accept: 'application/json' } });
    if (rep.ok) {
      const serveur = (await rep.json()) ?? {};
      const local = reglagesStockes();
      const choix = choixSynchronisation(local, versionValide(serveur.version));
      if (choix === 'serveur' && Array.isArray(serveur.operationsActives)) {
        stocker({
          operationsActives: operationsActivesValides(serveur.operationsActives),
          sons: sonsValides(serveur.sons),
          version: versionValide(serveur.version),
          enAttente: false,
        });
      } else if (choix === 'envoyer' && !local.enAttente) {
        await envoyer(local); // sauvegarde serveur en retard
      }
    }
  } catch {
    // hors ligne : on garde les réglages locaux
  }
  return operationsActivesLocales();
}

// Enregistre un changement (localement tout de suite, en attente, puis sur le serveur).
async function enregistrer(changement) {
  const reglages = { ...reglagesLocaux(), ...changement, enAttente: true };
  stocker(reglages);
  await envoyer(reglages);
}

// Enregistre les opérations actives. Renvoie la liste retenue.
export async function enregistrerOperationsActives(liste) {
  const operationsActives = operationsActivesValides(liste);
  await enregistrer({ operationsActives });
  return operationsActives;
}

// Enregistre le réglage « Sons » du parent (avec les autres réglages). Renvoie la valeur retenue.
export async function enregistrerSons(sons) {
  const valeur = sons === true;
  await enregistrer({ sons: valeur });
  return valeur;
}
