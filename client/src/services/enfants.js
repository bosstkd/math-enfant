// Profils d'enfants du compte parent (story #256) : liste, création, modification, suppression (API /api/profils).
// Aucun texte ici (les messages sont dans components/MesEnfants.jsx, espace parent). Session = cookie httpOnly.
// Story #258 : la première liste lue pour le compte connecté rattache les données locales sans profil au premier
// profil (migrationAppareil.js) ; un profil supprimé emporte ses données locales.
import { detacherProfil, rattacherProfils, sessionPerdue } from './compteAppareil.js';
import { effacerDonneesProfil, migrerDonneesAppareil } from './migrationAppareil.js';

const BASE_API = `${import.meta.env.BASE_URL}api/profils`;

const json = (methode, corps) => ({
  method: methode,
  headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
  body: JSON.stringify(corps),
});

// Réponse, ou statut 0 si le serveur est injoignable.
async function appeler(adresse, init) {
  try {
    return await fetch(adresse, init);
  } catch {
    return { status: 0, ok: false, json: async () => null };
  }
}

async function corps(rep) {
  try {
    return (await rep.json()) ?? null;
  } catch {
    return null;
  }
}

const profilLisible = (p) =>
  p !== null && typeof p === 'object' && typeof p.id === 'string' && typeof p.surnom === 'string' && typeof p.avatarId === 'string';

/** `{ statut, profils? }` : profils du compte connecté (200), sinon statut seul (401, 0 hors connexion…). */
export async function listerProfils() {
  const rep = await appeler(BASE_API, { headers: { Accept: 'application/json' } });
  if (rep.status === 401) sessionPerdue();
  if (!rep.ok) return { statut: rep.status };
  const lu = await corps(rep);
  if (!Array.isArray(lu?.profils) || !lu.profils.every(profilLisible)) return { statut: 0 };
  migrerDonneesAppareil(lu.profils);
  rattacherProfils(lu.profils.map((p) => p.id)); // profils du compte connecté (files d'envoi, story #259)
  return { statut: rep.status, profils: lu.profils };
}

/** `{ statut, profil? }` (201 = créé). */
export async function creerProfil(surnom, avatarId) {
  const rep = await appeler(BASE_API, json('POST', { surnom, avatarId }));
  const profil = rep.ok ? await corps(rep) : null;
  if (!profilLisible(profil)) return { statut: rep.ok ? 0 : rep.status };
  rattacherProfils([profil.id]);
  migrerDonneesAppareil([profil]); // premier profil du compte : sans effet si la migration est déjà faite
  return { statut: rep.status, profil };
}

/** `{ statut, profil? }` : nouveau surnom et/ou avatar (200). */
export async function modifierProfil(id, champs) {
  const rep = await appeler(`${BASE_API}/${encodeURIComponent(id)}`, json('PATCH', champs));
  const profil = rep.ok ? await corps(rep) : null;
  return profilLisible(profil) ? { statut: rep.status, profil } : { statut: rep.ok ? 0 : rep.status };
}

/** `{ statut }` : 204 = profil et toutes ses données effacés. */
export async function supprimerProfil(id) {
  const rep = await appeler(`${BASE_API}/${encodeURIComponent(id)}`, { method: 'DELETE' });
  if (rep.status === 204 || rep.status === 404) {
    effacerDonneesProfil(id);
    detacherProfil(id);
  }
  return { statut: rep.status };
}
