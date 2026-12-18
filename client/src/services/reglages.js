import { choixSynchronisation, operationsActivesValides } from '../logique/reglages.js';
import { compteDuProfil, envoiPermis, suiteEnvoi } from './compteAppareil.js';
import { cleDuProfil, ecrire, lire, profilJoue, requeteProfil } from './progression.js';

// Réglages du mode parent (opérations proposées à l'enfant, sons autorisés), PAR PROFIL D'ENFANT (story #258) :
// l'espace enfant lit ceux du profil actif ; le mode parent modifie ceux du profil choisi dans son tableau.
// Gardés dans le navigateur `{ operationsActives, sons, version, enAttente }` et sauvegardés sur le serveur.
// - `sons` : false = le parent coupe tous les sons de l'espace enfant (défaut : autorisés, story #232).
// - `version` : compteur du serveur (pas d'horloge) ; une version serveur plus grande l'emporte.
// - `enAttente` : changement local pas encore accepté par le serveur ; renvoyé à la synchronisation suivante.
// - Lecture et modification : session du compte parent, profil de ce compte (sinon 403, géré par le serveur).
// - Sans profil (null) : réglages de l'appareil, jamais envoyés (rattachés au premier profil à la connexion).

export const CLE_REGLAGES = 'maths-en-jouant.reglages';

const versionValide = (v) => (Number.isInteger(v) && v >= 0 ? v : 0);
const memeListe = (a, b) => a.length === b.length && a.every((x, i) => x === b[i]);
const memesReglages = (a, b) => memeListe(a.operationsActives, b.operationsActives) && a.sons === b.sons;
const sonsValides = (sons) => sons !== false;

function reglagesStockes(profil) {
  try {
    const brut = JSON.parse(lire(cleDuProfil(CLE_REGLAGES, profil)) ?? 'null');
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

function stocker(profil, reglages) {
  ecrire(cleDuProfil(CLE_REGLAGES, profil), JSON.stringify(reglages));
  for (const fonction of [...abonnes]) fonction();
}

// Réglages locaux complets (défauts : toutes les opérations, sons autorisés).
const reglagesLocaux = (profil) =>
  reglagesStockes(profil) ?? { operationsActives: operationsActivesValides(null), sons: true, version: 0 };

// Opérations actives (toutes par défaut).
export function operationsActivesLocales(profil = profilJoue()) {
  return reglagesLocaux(profil).operationsActives;
}

// Sons autorisés par le parent (oui par défaut).
export function sonsAutorisesLocaux(profil = profilJoue()) {
  return reglagesLocaux(profil).sons;
}

// Envoie la liste au serveur. Acceptée : version du serveur retenue. Refusée (4xx, 403 profil supprimé ou d'un
// autre compte compris) : n'est plus renvoyée, le serveur fera foi. Réseau, serveur indisponible, 401 (parent pas
// connecté), 408 ou 429 : reste en attente. Sans profil : jamais envoyée. Story #259 : jamais envoyée sous un autre
// compte que celui du profil ; 403/404 sous le bon compte (profil supprimé) → abandonnée.
async function envoyer(profil, { operationsActives, sons }) {
  if (!profil) return;
  const compte = compteDuProfil(profil);
  if (!envoiPermis(compte)) return;
  let rep;
  try {
    rep = await requeteProfil(profil, 'reglages', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ operationsActives, sons }),
    });
  } catch {
    return; // hors ligne
  }
  if ((await suiteEnvoi(rep.status, compte, profil)) === 'garder') return;
  const courant = reglagesStockes(profil);
  // un autre changement a été fait entre-temps : il reste en attente
  if (courant && !memesReglages(courant, { operationsActives, sons })) return;
  if (rep.ok) {
    let corps = {};
    try {
      corps = (await rep.json()) ?? {};
    } catch {
      corps = {};
    }
    stocker(profil, { operationsActives, sons, version: versionValide(corps.version), enAttente: false });
  } else {
    stocker(profil, { operationsActives, sons, version: 0, enAttente: false });
  }
}

// Renvoie le changement en attente s'il y en a un (renvoi automatique) ; promesse partagée.
const renvoisEnCours = new Map(); // profil → promesse
export const reglagesEnAttente = (profil = profilJoue()) => reglagesStockes(profil)?.enAttente === true;
export function envoyerReglagesEnAttente(profil = profilJoue()) {
  if (!profil) return Promise.resolve();
  if (!renvoisEnCours.has(profil)) {
    renvoisEnCours.set(
      profil,
      (reglagesEnAttente(profil) ? envoyer(profil, reglagesStockes(profil)) : Promise.resolve()).finally(() =>
        renvoisEnCours.delete(profil),
      ),
    );
  }
  return renvoisEnCours.get(profil);
}

// Synchronise avec le serveur (envoi du changement en attente, puis lecture). Hors ligne ou sans profil :
// réglages locaux. Renvoie les opérations actives du profil.
export async function synchroniserReglages(profil = profilJoue()) {
  if (!profil) return operationsActivesLocales(null);
  try {
    await envoyerReglagesEnAttente(profil);
    const rep = await requeteProfil(profil, 'reglages', { headers: { Accept: 'application/json' } });
    if (rep.ok) {
      const serveur = (await rep.json()) ?? {};
      const local = reglagesStockes(profil);
      const choix = choixSynchronisation(local, versionValide(serveur.version));
      if (choix === 'serveur' && Array.isArray(serveur.operationsActives)) {
        stocker(profil, {
          operationsActives: operationsActivesValides(serveur.operationsActives),
          sons: sonsValides(serveur.sons),
          version: versionValide(serveur.version),
          enAttente: false,
        });
      } else if (choix === 'envoyer' && !local.enAttente) {
        await envoyer(profil, local); // sauvegarde serveur en retard
      }
    }
  } catch {
    // hors ligne : on garde les réglages locaux
  }
  return operationsActivesLocales(profil);
}

// Enregistre un changement (localement tout de suite, en attente, puis sur le serveur).
async function enregistrer(profil, changement) {
  const reglages = { ...reglagesLocaux(profil), ...changement, enAttente: true };
  stocker(profil, reglages);
  await envoyer(profil, reglages);
}

// Enregistre les opérations actives du profil (choisi par le parent). Renvoie la liste retenue.
export async function enregistrerOperationsActives(liste, profil = profilJoue()) {
  const operationsActives = operationsActivesValides(liste);
  await enregistrer(profil, { operationsActives });
  return operationsActives;
}

// Enregistre le réglage « Sons » du parent pour le profil (avec les autres réglages). Renvoie la valeur retenue.
export async function enregistrerSons(sons, profil = profilJoue()) {
  const valeur = sons === true;
  await enregistrer(profil, { sons: valeur });
  return valeur;
}
