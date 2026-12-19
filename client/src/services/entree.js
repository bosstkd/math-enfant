// Entrée dans l'espace enfant (story #257) : session du parent (GET /api/session) puis profils du compte
// (GET /api/profils) → décision `etatEntree` (logique/joueurs.js). Aucun texte ici.
import { avatarsDEmblee, etatEntree, joueurDansListe, joueursValides } from '../logique/joueurs.js';
import { compteConnu, deconnexionVolontaire, reconnexionNecessaire } from './compteAppareil.js';
import { lireSession } from './compte.js';
import { listerProfils } from './enfants.js';
import { joueurActif, joueursMemorises, memoriserJoueurs, oublierJoueurActif, oublierJoueurs } from './joueurs.js';

/** `{ etat: 'connexion' | 'choixJoueur' | 'entreeLibre', profils }`. */
export async function chargerEntree() {
  const { etat: session, reconnexion = false } = await lireSession();
  let liste = null;
  let refus = false;
  if (session === 'connecte') {
    const r = await listerProfils();
    liste = r.profils ? joueursValides(r.profils) : null;
    refus = r.statut === 401;
  }
  const decision = etatEntree({
    session,
    reconnexion,
    liste,
    refus,
    memorises: joueursMemorises(),
    deconnexion: deconnexionVolontaire(),
  });
  // Session refusée : les profils de l'ancien compte sont oubliés (sans compte, on joue sur les données de l'appareil).
  if (decision.etat === 'connexion' || session === 'deconnecte') oublierJoueurs();
  if (liste) {
    memoriserJoueurs(liste);
    if (!joueurDansListe(joueurActif(), liste)) oublierJoueurActif();
  }
  return decision;
}

/** Lancement : l'écran des avatars s'ouvre d'emblée, d'après ce que l'appareil sait déjà (story #268). */
export const avatarsAuLancement = () =>
  avatarsDEmblee({ memorises: joueursMemorises(), compte: compteConnu(), reconnexion: reconnexionNecessaire() });
