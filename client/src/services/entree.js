// Entrée dans l'espace enfant (story #257) : session du parent (GET /api/session) puis profils du compte
// (GET /api/profils) → décision `etatEntree` (logique/joueurs.js). Aucun texte ici.
import { etatEntree, joueurDansListe, joueursValides } from '../logique/joueurs.js';
import { lireSession } from './compte.js';
import { listerProfils } from './enfants.js';
import { joueurActif, joueursMemorises, memoriserJoueurs, oublierJoueurActif, oublierJoueurs } from './joueurs.js';

/** `{ etat: 'connexion' | 'choixJoueur' | 'entreeLibre', profils }`. */
export async function chargerEntree() {
  const session = (await lireSession()).etat;
  let liste = null;
  let refus = false;
  if (session === 'connecte') {
    const r = await listerProfils();
    liste = r.profils ? joueursValides(r.profils) : null;
    refus = r.statut === 401;
  }
  const decision = etatEntree({ session, liste, refus, memorises: joueursMemorises() });
  if (decision.etat === 'connexion') oublierJoueurs();
  if (liste) {
    memoriserJoueurs(liste);
    if (!joueurDansListe(joueurActif(), liste)) oublierJoueurActif();
  }
  return decision;
}
