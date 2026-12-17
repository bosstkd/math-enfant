// Aide des tests : compte parent + session (story #255). Toutes les routes de l'API, sauf santé, création de compte et
// connexion, exigent un cookie de session : les tests de ces routes ouvrent d'abord une session.
import { randomUUID } from 'node:crypto';

// Coût bcrypt abaissé dans les tests (le coût de production, 12, est vérifié une fois dans compte.test.js).
export const COUT_TESTS = 4;
// Mot de passe de test : fictif, construit à l'exécution (aucun mot de passe en littéral dans le dépôt).
export const motDePasseTest = () => `mdp-${randomUUID()}`;

const json = (corps) => ({ method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(corps) });

/** Crée un compte (e-mail aléatoire) et s'y connecte sur l'API `base` (http://hôte:port) ; renvoie l'en-tête Cookie. */
export async function ouvrirSession(base, { email = `parent-${randomUUID()}@exemple.fr`, motDePasse = motDePasseTest() } = {}) {
  const creation = await fetch(`${base}/api/compte`, json({ email, motDePasse }));
  if (creation.status !== 200) throw new Error(`création du compte : ${creation.status}`);
  const connexion = await fetch(`${base}/api/session`, json({ email, motDePasse }));
  if (connexion.status !== 200) throw new Error(`connexion : ${connexion.status}`);
  return connexion.headers.get('set-cookie').split(';')[0];
}

/** fetch qui envoie le cookie de session (s'il y en a un) avec chaque requête. */
export const fetchAvecCookie = (cookie) => (adresse, init = {}) =>
  fetch(adresse, { ...init, headers: { ...(init.headers ?? {}), ...(cookie ? { cookie } : {}) } });

/** Base (http://hôte:port) d'une adresse de l'API. */
export const baseDe = (adresse) => new URL(adresse).origin;

/**
 * Crée `nombre` profils d'enfants pour le compte du `cookie` (story #258 : les données de jeu n'existent que pour un
 * profil d'enfant du compte connecté) ; renvoie leurs identifiants, dans l'ordre de création.
 */
export async function creerProfils(base, cookie, nombre = 2) {
  const ids = [];
  for (let i = 0; i < nombre; i++) {
    const rep = await fetchAvecCookie(cookie)(`${base}/api/profils`, json({ surnom: `Enfant ${i + 1}`, avatarId: 'chat' }));
    if (rep.status !== 201) throw new Error(`création du profil : ${rep.status}`);
    ids.push((await rep.json()).id);
  }
  return ids;
}

/**
 * Démarre l'API de test (coût bcrypt abaissé) et, si elle a un dépôt, ouvre une session et crée deux profils
 * d'enfants de ce compte (`profils`, story #258 ; `options.profils` = autre nombre).
 * Un `obtenirDepot` qui crée un dépôt neuf à chaque appel est figé sur le premier (sinon la session serait perdue).
 * Renvoie { serveur, base, cookie, fetch, profils } : `fetch` envoie le cookie de session à chaque requête.
 */
export async function demarrerApi(creerApp, { profils: nombreProfils = 2, ...options } = {}) {
  let obtenir = options.obtenirDepot;
  if (obtenir) {
    const premier = obtenir();
    if (premier && premier !== obtenir()) obtenir = () => premier;
  }
  const serveur = creerApp({ coutHachage: COUT_TESTS, ...options, ...(obtenir ? { obtenirDepot: obtenir } : {}) }).listen(0);
  await new Promise((r) => serveur.once('listening', r));
  const base = `http://127.0.0.1:${serveur.address().port}`;
  const cookie = obtenir?.()?.creerCompte ? await ouvrirSession(base) : null;
  const profils = cookie && obtenir?.()?.creerProfil ? await creerProfils(base, cookie, nombreProfils) : [];
  return { serveur, base, cookie, fetch: fetchAvecCookie(cookie), profils };
}
