import { OPERATIONS } from '../data/operations.js';
import { NIVEAU_MIN, niveauValide } from '../logique/progression.js';

// Progression de l'enfant, par profil anonyme et par opération.
// - Le profil est un identifiant aléatoire (UUID) gardé dans le navigateur : aucun nom, aucune donnée personnelle.
// - Les niveaux sont gardés localement (affichage immédiat, fonctionne sans réseau) et envoyés à l'API.
// - Un niveau ne descend jamais : on garde toujours le plus haut connu.

export const CLE_PROFIL = 'maths-en-jouant.profil';
export const CLE_NIVEAUX = 'maths-en-jouant.niveaux';

// Chemin relatif au préfixe de l'application (BASE_HREF), jamais d'URL absolue.
const BASE_API = `${import.meta.env.BASE_URL}api`;

const memoire = new Map(); // repli si le stockage du navigateur est indisponible
function stockage() {
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null;
  }
}
function lire(cle) {
  try {
    const s = stockage();
    return s ? s.getItem(cle) : (memoire.get(cle) ?? null);
  } catch {
    return memoire.get(cle) ?? null;
  }
}
function ecrire(cle, valeur) {
  memoire.set(cle, valeur);
  try {
    stockage()?.setItem(cle, valeur);
  } catch {
    // stockage plein ou interdit : la mémoire suffit pour la session
  }
}

const FORMAT_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

function nouvelUuid() {
  if (globalThis.crypto?.randomUUID) return globalThis.crypto.randomUUID();
  const octets = new Uint8Array(16);
  globalThis.crypto.getRandomValues(octets);
  octets[6] = (octets[6] & 0x0f) | 0x40;
  octets[8] = (octets[8] & 0x3f) | 0x80;
  const h = [...octets].map((o) => o.toString(16).padStart(2, '0')).join('');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

// Identifiant du profil anonyme ; créé au premier appel puis réutilisé.
export function obtenirProfil() {
  const existant = lire(CLE_PROFIL);
  if (existant && FORMAT_UUID.test(existant)) return existant;
  const id = nouvelUuid();
  ecrire(CLE_PROFIL, id);
  return id;
}

export function niveauxLocaux() {
  let brut = {};
  try {
    brut = JSON.parse(lire(CLE_NIVEAUX) ?? '{}') ?? {};
  } catch {
    brut = {};
  }
  return Object.fromEntries(OPERATIONS.map((op) => [op.id, niveauValide(brut[op.id] ?? NIVEAU_MIN)]));
}

export function niveauLocal(operation) {
  return niveauxLocaux()[operation] ?? NIVEAU_MIN;
}

// Garde le plus haut des deux niveaux (jamais de rétrogradation). Renvoie le niveau retenu.
function retenirLocal(operation, niveau) {
  const niveaux = niveauxLocaux();
  const retenu = Math.max(niveaux[operation] ?? NIVEAU_MIN, niveauValide(niveau));
  ecrire(CLE_NIVEAUX, JSON.stringify({ ...niveaux, [operation]: retenu }));
  return retenu;
}

const urlProgression = (profil) => `${BASE_API}/profils/${profil}/progression`;

// Récupère les niveaux enregistrés sur le serveur et les fusionne avec ceux du navigateur.
// En cas d'échec réseau, renvoie simplement les niveaux locaux.
export async function synchroniserNiveaux() {
  try {
    const rep = await fetch(urlProgression(obtenirProfil()), { headers: { Accept: 'application/json' } });
    if (!rep.ok) return niveauxLocaux();
    const { niveaux = {} } = await rep.json();
    for (const op of OPERATIONS) if (niveaux[op.id] != null) retenirLocal(op.id, niveaux[op.id]);
  } catch {
    // hors ligne ou API indisponible : on continue avec les niveaux locaux
  }
  return niveauxLocaux();
}

// Enregistre le niveau atteint (localement tout de suite, puis sur le serveur).
export async function enregistrerNiveau(operation, niveau) {
  const retenu = retenirLocal(operation, niveau);
  try {
    await fetch(`${urlProgression(obtenirProfil())}/${operation}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ niveau: retenu }),
    });
  } catch {
    // sera renvoyé à la prochaine fin de série (le serveur garde le maximum)
  }
  return retenu;
}
