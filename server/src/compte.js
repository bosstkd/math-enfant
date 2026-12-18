// Compte parent (story #255) : comptes, sessions et tentatives de connexion, sans aucun service tiers.
// - Collection `comptes` : { email (minuscules, index unique), hash (bcrypt, coût COUT_BCRYPT), creeLe }.
//   Le mot de passe n'est jamais stocké ni journalisé : seul son hachage bcrypt l'est.
// - Collection `sessions` : { _id = empreinte SHA-256 de l'identifiant aléatoire de session, compteId, email, expire }.
//   Index TTL `expire` (expireAfterSeconds 0, MongoDB 4.4) : MongoDB supprime la session à son expiration (30 jours) ;
//   l'API vérifie aussi `expire` à chaque lecture (le nettoyage TTL passe toutes les minutes). Le cookie ne porte que
//   l'identifiant signé (HMAC-SHA256 avec SESSION_SECRET) : la base ne contient pas de quoi rejouer une session.
// - Collection `tentatives` : { _id = empreinte de « e-mail|adresse IP », echecs, expire }. Index TTL `expire` :
//   compteur effacé 15 minutes après le premier échec ; il survit à un redémarrage de l'API (gardé par MongoDB).
// - Collection `reinitialisations` (story #282) : { _id = empreinte SHA-256 du jeton du lien envoyé par e-mail,
//   compteId, email, creeLe, expire }. Index TTL `expire` (30 minutes) ; un seul lien valable par compte (une nouvelle
//   demande efface les précédents) ; lien consommé une seule fois (`consommerReinitialisation` le supprime).
import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { readFileSync } from 'node:fs';

export const COUT_BCRYPT = 12;
export const DUREE_SESSION_MS = 30 * 24 * 60 * 60 * 1000;
export const FENETRE_TENTATIVES_MS = 15 * 60 * 1000;
export const ECHECS_MAX = 5;
export const NOM_COOKIE = 'lmej_session';
export const SECRET_SESSION_MIN = 32;

export const COLLECTION_COMPTES = 'comptes';
export const COLLECTION_SESSIONS = 'sessions';
export const COLLECTION_TENTATIVES = 'tentatives';
export const COLLECTION_REINITIALISATIONS = 'reinitialisations';

// Réinitialisation du mot de passe par e-mail (story #282).
export const DUREE_LIEN_MS = 30 * 60 * 1000; // lien valable 30 minutes
export const DELAI_ENTRE_DEMANDES_MS = 60 * 1000; // au plus un e-mail par minute et par compte

// Messages : identiques pour un e-mail inconnu et un mauvais mot de passe ; création neutre (existence jamais confirmée).
export const MESSAGE_IDENTIFIANTS = 'E-mail ou mot de passe incorrect';
export const MESSAGE_COMPTE =
  'Si cette adresse n’avait pas encore de compte, il vient d’être créé : connectez-vous avec cet e-mail et ce mot de passe.';
export const MESSAGE_TROP_DE_TENTATIVES = 'Trop de tentatives : réessayez plus tard';
export const MESSAGE_SESSION = 'Connexion au compte parent requise';
// Demande de lien : neutre, que l'adresse ait un compte ou non (existence jamais confirmée).
export const MESSAGE_REINITIALISATION =
  'Si un compte existe pour cette adresse, un e-mail vient de lui être envoyé avec un lien valable 30 minutes.';
export const MESSAGE_LIEN_INVALIDE = 'Lien invalide ou expiré : demandez un nouveau lien.';
export const MESSAGE_MOT_DE_PASSE_CHANGE = 'Mot de passe changé : connectez-vous avec le nouveau mot de passe.';

const DOUBLON = 11000;

export const empreinte = (texte) => createHash('sha256').update(texte).digest('hex');

/** Clé du compteur de tentatives : empreinte du couple e-mail normalisé + adresse IP (l'e-mail n'est pas stocké en clair). */
export const cleTentatives = (email, ip) => empreinte(`${email}|${ip}`);

// --- Secret de session (variable SESSION_SECRET) ---

/**
 * Secret de session : SESSION_SECRET, sinon contenu du fichier SESSION_SECRET_FILE (Docker Compose : généré au premier
 * démarrage par l'image mongo/ dans le volume nommé secrets-mongo). Renvoie `{ secret }` ou `{ erreur }` (l'API refuse
 * alors de démarrer) : absent, fichier illisible ou trop court (< SECRET_SESSION_MIN caractères).
 */
export function secretSession(env, lireFichier = (chemin) => readFileSync(chemin, 'utf8')) {
  const lireSecretFichier = () => {
    if (!env.SESSION_SECRET_FILE) return '';
    try {
      return String(lireFichier(env.SESSION_SECRET_FILE)).trim();
    } catch {
      return '';
    }
  };
  let secret = env.SESSION_SECRET ?? '';
  let source = 'SESSION_SECRET';
  // Valeur fictive de .env.example (publique) : sous Compose, le secret généré dans le volume la remplace.
  if (!secret || (estFictif(secret) && lireSecretFichier())) {
    secret = lireSecretFichier();
    source = `SESSION_SECRET_FILE (${env.SESSION_SECRET_FILE})`;
  }
  if (!secret) return { erreur: 'SESSION_SECRET absente : l’API refuse de démarrer sans secret de session (voir .env.example).' };
  if (secret.length < SECRET_SESSION_MIN) {
    return { erreur: `${source} trop courte : au moins ${SECRET_SESSION_MIN} caractères aléatoires attendus.` };
  }
  // valeur d'exemple de .env.example (publique) sans fichier généré : acceptée, mais signalée au démarrage
  if (estFictif(secret)) return { secret, avertissement: `${source} est la valeur fictive de .env.example : la remplacer par un secret aléatoire.` };
  return { secret };
}

/** Valeur d'exemple de .env.example (« exemple-fictif-… ») : publique, jamais un vrai secret. */
export const estFictif = (secret) => /fictif/i.test(secret);

// --- Cookie de session ---

const signature = (secret, id) => createHmac('sha256', secret).update(id).digest('base64url');

/** Nouvel identifiant de session : `{ id, valeur }` (valeur du cookie = identifiant + signature). */
export function nouvelleSession(secret) {
  const id = randomBytes(32).toString('base64url');
  return { id, valeur: `${id}.${signature(secret, id)}` };
}

/** Identifiant de session lu dans la valeur du cookie si sa signature est juste, sinon null. */
export function idSession(secret, valeur) {
  if (typeof valeur !== 'string') return null;
  const [id, signe, ...reste] = valeur.split('.');
  if (!id || !signe || reste.length) return null;
  const attendu = Buffer.from(signature(secret, id));
  const recu = Buffer.from(signe);
  return attendu.length === recu.length && timingSafeEqual(attendu, recu) ? id : null;
}

/** Jeton aléatoire (256 bits) d'un lien de réinitialisation ; seule son empreinte est enregistrée. */
export const nouveauJeton = () => randomBytes(32).toString('base64url');
/** Forme d'un jeton reçu (43 caractères base64url) : tout autre texte est refusé sans lire la base. */
export const jetonValide = (jeton) => typeof jeton === 'string' && /^[A-Za-z0-9_-]{43}$/.test(jeton);

/** Valeur d'un cookie dans l'en-tête Cookie (sans dépendance). */
export function lireCookie(entete, nom) {
  if (typeof entete !== 'string') return undefined;
  for (const morceau of entete.split(';')) {
    const i = morceau.indexOf('=');
    if (i > 0 && morceau.slice(0, i).trim() === nom) return morceau.slice(i + 1).trim();
  }
  return undefined;
}

/** En-tête Set-Cookie : httpOnly, SameSite=Strict, 30 jours, Secure dès que la requête est en HTTPS. */
export function enteteCookie(valeur, { secure, maxAgeS = DUREE_SESSION_MS / 1000 }) {
  const attributs = [`${NOM_COOKIE}=${valeur}`, 'Path=/', `Max-Age=${maxAgeS}`, 'HttpOnly', 'SameSite=Strict'];
  if (secure) attributs.push('Secure');
  return attributs.join('; ');
}

// --- Dépôts ---

/** Partie « comptes, sessions, tentatives » du dépôt MongoDB. */
export function depotComptesMongo(db) {
  const comptes = db.collection(COLLECTION_COMPTES);
  const sessions = db.collection(COLLECTION_SESSIONS);
  const tentatives = db.collection(COLLECTION_TENTATIVES);
  const reinitialisations = db.collection(COLLECTION_REINITIALISATIONS);
  return {
    async initialiserComptes() {
      await comptes.createIndex({ email: 1 }, { unique: true });
      await sessions.createIndex({ expire: 1 }, { expireAfterSeconds: 0 });
      await sessions.createIndex({ compteId: 1 });
      await tentatives.createIndex({ expire: 1 }, { expireAfterSeconds: 0 });
      await reinitialisations.createIndex({ expire: 1 }, { expireAfterSeconds: 0 });
      await reinitialisations.createIndex({ compteId: 1 });
    },
    /** Crée le compte ; false si l'e-mail existe déjà (index unique). */
    async creerCompte(email, hash) {
      try {
        await comptes.insertOne({ email, hash, creeLe: new Date() });
        return true;
      } catch (err) {
        if (err?.code === DOUBLON) return false;
        throw err;
      }
    },
    async lireCompte(email) {
      const document = await comptes.findOne({ email });
      return document ? { id: String(document._id), email: document.email, hash: document.hash } : null;
    },
    async creerSession(cle, compteId, email, expire) {
      await sessions.insertOne({ _id: cle, compteId, email, expire });
    },
    async lireSession(cle) {
      const document = await sessions.findOne({ _id: cle });
      return document ? { compteId: document.compteId, email: document.email, expire: document.expire } : null;
    },
    async supprimerSession(cle) {
      await sessions.deleteOne({ _id: cle });
    },
    /** Toutes les sessions du compte (mot de passe changé) : chaque appareil devra se reconnecter. */
    async supprimerSessionsDuCompte(compteId) {
      await sessions.deleteMany({ compteId });
    },
    async changerMotDePasse(email, hash) {
      await comptes.updateOne({ email }, { $set: { hash } });
    },
    /** Date de la dernière demande de lien encore enregistrée pour ce compte, ou null. */
    async derniereReinitialisation(compteId) {
      const [document] = await reinitialisations.find({ compteId }).sort({ creeLe: -1 }).limit(1).toArray();
      return document ? document.creeLe : null;
    },
    /** Nouveau lien : les liens précédents du compte sont effacés (un seul valable). */
    async creerReinitialisation(cle, compteId, email, creeLe, expire) {
      await reinitialisations.deleteMany({ compteId });
      await reinitialisations.insertOne({ _id: cle, compteId, email, creeLe, expire });
    },
    /** Lien consommé (supprimé en une requête atomique : un seul usage) ; renvoie `{ compteId, email, expire }` ou null. */
    async consommerReinitialisation(cle) {
      const document = await reinitialisations.findOneAndDelete({ _id: cle });
      return document ? { compteId: document.compteId, email: document.email, expire: document.expire } : null;
    },
    async lireTentatives(cle) {
      const document = await tentatives.findOne({ _id: cle });
      return document ? { echecs: document.echecs, expire: document.expire } : null;
    },
    // +1 échec, en une seule requête atomique : compteur échu (expire ≤ maintenant) ou absent → repart à 1 avec une
    // nouvelle fenêtre de 15 minutes (`fin`) ; sinon +1 dans la fenêtre en cours. Renvoie le nombre d'échecs.
    async noterEchec(cle, maintenant, fin) {
      const echu = { $lte: [{ $ifNull: ['$expire', null] }, { $literal: maintenant }] };
      const etape = {
        $set: {
          echecs: { $cond: [echu, 1, { $add: [{ $ifNull: ['$echecs', 0] }, 1] }] },
          expire: { $cond: [echu, { $literal: fin }, '$expire'] },
        },
      };
      try {
        return (await tentatives.findOneAndUpdate({ _id: cle }, [etape], { upsert: true, returnDocument: 'after' })).echecs;
      } catch (err) {
        // deux échecs simultanés créent le même compteur : l'un est refusé par l'index _id, il recompte
        if (err?.code !== DOUBLON) throw err;
        return (await tentatives.findOneAndUpdate({ _id: cle }, [etape], { returnDocument: 'after' })).echecs;
      }
    },
    async effacerTentatives(cle) {
      await tentatives.deleteOne({ _id: cle });
    },
    /** Identifiant du premier compte créé sur l'installation (migration, story #258), ou null. */
    async premierCompteId() {
      const [document] = await comptes.find({}, { projection: { _id: 1 } }).sort({ creeLe: 1, _id: 1 }).limit(1).toArray();
      return document ? String(document._id) : null;
    },
  };
}

/** Même dépôt en mémoire (tests, démarrage sans base). */
export function depotComptesMemoire() {
  const comptes = new Map(); // email → { id, email, hash }
  const sessions = new Map(); // empreinte → { compteId, email, expire }
  const tentatives = new Map(); // clé → { echecs, expire }
  const reinitialisations = new Map(); // empreinte → { compteId, email, creeLe, expire }
  let suivant = 0;
  return {
    async initialiserComptes() {},
    async creerCompte(email, hash) {
      if (comptes.has(email)) return false;
      comptes.set(email, { id: String((suivant += 1)), email, hash });
      return true;
    },
    async lireCompte(email) {
      return comptes.get(email) ?? null;
    },
    async creerSession(cle, compteId, email, expire) {
      sessions.set(cle, { compteId, email, expire });
    },
    async lireSession(cle) {
      return sessions.get(cle) ?? null;
    },
    async supprimerSession(cle) {
      sessions.delete(cle);
    },
    async supprimerSessionsDuCompte(compteId) {
      for (const [cle, session] of sessions) if (session.compteId === compteId) sessions.delete(cle);
    },
    async changerMotDePasse(email, hash) {
      const compte = comptes.get(email);
      if (compte) comptes.set(email, { ...compte, hash });
    },
    async derniereReinitialisation(compteId) {
      const dates = [...reinitialisations.values()].filter((r) => r.compteId === compteId).map((r) => r.creeLe);
      return dates.length ? new Date(Math.max(...dates.map(Number))) : null;
    },
    async creerReinitialisation(cle, compteId, email, creeLe, expire) {
      for (const [c, r] of reinitialisations) if (r.compteId === compteId) reinitialisations.delete(c);
      reinitialisations.set(cle, { compteId, email, creeLe, expire });
    },
    async consommerReinitialisation(cle) {
      const lien = reinitialisations.get(cle) ?? null;
      reinitialisations.delete(cle);
      return lien;
    },
    async lireTentatives(cle) {
      return tentatives.get(cle) ?? null;
    },
    async noterEchec(cle, maintenant, fin) {
      const actuel = tentatives.get(cle);
      const suivantEtat = !actuel || actuel.expire <= maintenant ? { echecs: 1, expire: fin } : { echecs: actuel.echecs + 1, expire: actuel.expire };
      tentatives.set(cle, suivantEtat);
      return suivantEtat.echecs;
    },
    async effacerTentatives(cle) {
      tentatives.delete(cle);
    },
    async premierCompteId() {
      const [premier] = comptes.values();
      return premier?.id ?? null;
    },
    /** Tests : contenu brut (aucun mot de passe en clair attendu). */
    contenuComptes() {
      return {
        comptes: [...comptes.values()],
        sessions: [...sessions.entries()],
        tentatives: [...tentatives.entries()],
        reinitialisations: [...reinitialisations.entries()],
      };
    },
  };
}
