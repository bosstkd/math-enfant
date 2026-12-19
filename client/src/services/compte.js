// Compte parent (story #255) : état de la session, création du compte, connexion, déconnexion.
// Le cookie de session (httpOnly) est posé et lu par le navigateur seul : ce module ne le voit jamais.
// Aucun texte ici (les messages sont dans components/CompteParent.jsx, espace parent).
import { oublierCompte, reconnexionNecessaire, retenirCompte, sessionPerdue } from './compteAppareil.js';
import { oublierJoueurs } from './joueurs.js';
import { relancerEnvois } from './renvoi.js';

const BASE_API = `${import.meta.env.BASE_URL}api`;

const poster = (chemin, corps) =>
  fetch(`${BASE_API}/${chemin}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify(corps),
  });

// Statut HTTP, ou 0 si le serveur est injoignable (hors connexion).
async function statutDe(requete) {
  try {
    return await requete();
  } catch {
    return { status: 0, ok: false };
  }
}

/**
 * `{ etat: 'connecte', email, compteId? }`, `{ etat: 'deconnecte', reconnexion }` (401 ; `reconnexion` vrai si la
 * session d'un compte connu sur l'appareil a expiré) ou `{ etat: 'indisponible' }` (réseau, serveur).
 * Session lue : son compte devient le compte de l'appareil (compteAppareil.js), les envois en attente repartent.
 */
export async function lireSession() {
  const rep = await statutDe(() => fetch(`${BASE_API}/session`, { headers: { Accept: 'application/json' } }));
  if (rep.status === 401) {
    sessionPerdue();
    return { etat: 'deconnecte', reconnexion: reconnexionNecessaire() };
  }
  if (!rep.ok) return { etat: 'indisponible' };
  try {
    const { email, compteId } = (await rep.json()) ?? {};
    if (typeof email !== 'string') return { etat: 'indisponible' };
    if (typeof compteId === 'string' && compteId !== '') {
      retenirCompte(compteId);
      return { etat: 'connecte', email, compteId };
    }
    return { etat: 'connecte', email };
  } catch {
    return { etat: 'indisponible' };
  }
}

/** Création du compte : `{ statut }` (200 = réponse neutre, que l'adresse soit nouvelle ou non). */
export async function creerCompte(email, motDePasse) {
  const rep = await statutDe(() => poster('compte', { email, motDePasse }));
  return { statut: rep.status };
}

/** Connexion : `{ statut, email? }` ; réussie → les envois en attente (401 jusque-là) repartent aussitôt. */
export async function seConnecter(email, motDePasse) {
  const rep = await statutDe(() => poster('session', { email, motDePasse }));
  if (!rep.ok) return { statut: rep.status };
  let corps = {};
  try {
    corps = (await rep.json()) ?? {};
  } catch {
    corps = {};
  }
  // Compte de la session : ses files en attente (401 jusque-là) repartent ; celles d'un autre compte attendent.
  if (typeof corps.compteId === 'string') retenirCompte(corps.compteId);
  relancerEnvois().catch(() => {});
  return { statut: rep.status, email: typeof corps.email === 'string' ? corps.email : email };
}

/** Mot de passe oublié (story #282) : lien envoyé par e-mail ; `{ statut }` (200 = réponse neutre). */
export async function demanderReinitialisation(email) {
  const rep = await statutDe(() => poster('compte/reinitialisation', { email }));
  return { statut: rep.status };
}

/** Nouveau mot de passe avec le jeton du lien reçu : `{ statut }` (200 changé, 400 lien invalide/expiré). */
export async function changerMotDePasse(jeton, motDePasse) {
  const rep = await statutDe(() => poster('compte/mot-de-passe', { jeton, motDePasse }));
  return { statut: rep.status };
}

/** Déconnexion : session invalidée côté serveur ; `{ statut }` (204 attendu). */
export async function seDeconnecter() {
  const rep = await statutDe(() => fetch(`${BASE_API}/session`, { method: 'DELETE' }));
  // Profils du compte oubliés sur l'appareil : l'espace enfant repasse par la connexion du parent (story #257).
  // Séries en attente gardées avec leur compte : elles partiront au retour de ce compte (story #259).
  // 401 : session déjà fermée ; la déconnexion demandée par le parent vaut quand même (story #320).
  if (rep.ok || rep.status === 401) {
    oublierJoueurs();
    oublierCompte();
  }
  return { statut: rep.status };
}
