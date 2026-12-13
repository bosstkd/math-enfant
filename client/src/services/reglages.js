import { operationsActivesValides } from '../logique/reglages.js';
import { BASE_API_PROFILS, ecrire, lire, obtenirProfil } from './progression.js';

// Réglages du mode parent (opérations proposées à l'enfant), par profil anonyme.
// Gardés dans le navigateur (`{ operationsActives, le }`) et sauvegardés sur le serveur ;
// à la synchronisation, les réglages les plus récents (`le`) l'emportent.

export const CLE_REGLAGES = 'maths-en-jouant.reglages';

const urlReglages = () => `${BASE_API_PROFILS}/${obtenirProfil()}/reglages`;
const dateValide = (le) => (typeof le === 'string' && !Number.isNaN(Date.parse(le)) ? le : null);

function reglagesStockes() {
  try {
    const brut = JSON.parse(lire(CLE_REGLAGES) ?? 'null');
    if (!brut || typeof brut !== 'object') return null;
    return { operationsActives: operationsActivesValides(brut.operationsActives), le: dateValide(brut.le) };
  } catch {
    return null;
  }
}

// Opérations actives (toutes par défaut).
export function operationsActivesLocales() {
  return reglagesStockes()?.operationsActives ?? operationsActivesValides(null);
}

// Récupère les réglages du serveur ; garde les plus récents. Hors ligne : réglages locaux.
export async function synchroniserReglages() {
  try {
    const rep = await fetch(urlReglages(), { headers: { Accept: 'application/json' } });
    if (rep.ok) {
      const serveur = (await rep.json()) ?? {};
      const le = dateValide(serveur.le);
      const local = reglagesStockes();
      if (le && Array.isArray(serveur.operationsActives) && (!local?.le || Date.parse(le) > Date.parse(local.le))) {
        ecrire(CLE_REGLAGES, JSON.stringify({ operationsActives: operationsActivesValides(serveur.operationsActives), le }));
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
  ecrire(CLE_REGLAGES, JSON.stringify({ operationsActives, le: new Date().toISOString() }));
  try {
    await fetch(urlReglages(), {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ operationsActives }),
    });
  } catch {
    // hors ligne : le réglage local s'applique ; il sera renvoyé au prochain changement
  }
  return operationsActives;
}
