// Compte parent (story #255) : état de la session, création du compte, connexion, déconnexion.
// Le cookie de session (httpOnly) est posé et lu par le navigateur seul : ce module ne le voit jamais.
// Aucun texte ici (les messages sont dans components/CompteParent.jsx, espace parent).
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

/** `{ etat: 'connecte', email }`, `{ etat: 'deconnecte' }` (401) ou `{ etat: 'indisponible' }` (réseau, serveur). */
export async function lireSession() {
  const rep = await statutDe(() => fetch(`${BASE_API}/session`, { headers: { Accept: 'application/json' } }));
  if (rep.status === 401) return { etat: 'deconnecte' };
  if (!rep.ok) return { etat: 'indisponible' };
  try {
    const { email } = (await rep.json()) ?? {};
    return typeof email === 'string' ? { etat: 'connecte', email } : { etat: 'indisponible' };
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
  relancerEnvois().catch(() => {});
  return { statut: rep.status, email: typeof corps.email === 'string' ? corps.email : email };
}

/** Déconnexion : session invalidée côté serveur ; `{ statut }` (204 attendu). */
export async function seDeconnecter() {
  const rep = await statutDe(() => fetch(`${BASE_API}/session`, { method: 'DELETE' }));
  // Profils du compte oubliés sur l'appareil : l'espace enfant repasse par la connexion du parent (story #257).
  if (rep.ok) oublierJoueurs();
  return { statut: rep.status };
}
