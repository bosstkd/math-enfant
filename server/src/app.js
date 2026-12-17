import bcrypt from 'bcryptjs';
import express from 'express';
import { randomBytes } from 'node:crypto';
import { emailValide, normaliserEmail, verdictMotDePasse } from '../../partage/compte.js';
import {
  COUT_BCRYPT, DUREE_SESSION_MS, ECHECS_MAX, FENETRE_TENTATIVES_MS, MESSAGE_COMPTE, MESSAGE_IDENTIFIANTS, MESSAGE_SESSION,
  MESSAGE_TROP_DE_TENTATIVES, NOM_COOKIE, cleTentatives, empreinte, enteteCookie, idSession, lireCookie, nouvelleSession,
} from './compte.js';
import { PROFILS_MAX, avatarValide, normaliserSurnom, surnomValide } from '../../partage/enfants.js';
import { profilDepuisCle } from '../../partage/profil.js';
import { attributionValide, autocollantValide } from './album.js';
import { LIMITES, creerLimiteurPartage } from './limiteur.js';
import { niveauValide, notionValide, profilValide, serieValide } from './progression.js';
import { ENTETE_CLE_PARENT, cleParentValide, empreinteCle, operationsActivesValides, sonsValide } from './reglages.js';

// Crée l'application Express.
// - `etatBase` renvoie true si MongoDB est joignable.
// - `obtenirDepot` renvoie le dépôt de progression (ou null si la base n'est pas encore connectée).
// - `limites` / `horloge` : limites de requêtes (défaut LIMITES de limiteur.js), injectables pour les tests.
// - `instances` : nombre d'instances de l'API (INSTANCES_API) ; divise la limite du comptage de secours (sans base).
// - `secretSession` : secret de signature des cookies de session (SESSION_SECRET, exigé par index.js ; aléatoire par
//   défaut pour les tests) ; `coutHachage` : coût bcrypt (COUT_BCRYPT = 12 ; abaissé seulement dans les tests).
export function creerApp({
  etatBase = async () => false,
  obtenirDepot = () => null,
  limites = LIMITES,
  horloge = Date.now,
  instances = 1,
  secretSession = randomBytes(32).toString('hex'),
  coutHachage = COUT_BCRYPT,
} = {}) {
  const app = express();
  app.disable('x-powered-by');
  // Adresse du client : derrière nginx (réseau Compose) et d'éventuels relais du réseau privé, l'IP retenue est
  // la première adresse publique de X-Forwarded-For (jamais une adresse fournie par un client public).
  app.set('trust proxy', 'loopback, linklocal, uniquelocal');

  // Limites de requêtes sur toutes les routes de profil (ouvertes ou protégées par la clé) : par IP, par profil,
  // et pour les écritures (séries, autocollants) par profil. Dépassement → 429 + Retry-After (le client garde
  // l'envoi en file et réessaie plus tard). Compteurs tenus par le dépôt (MongoDB) : communs à toutes les instances
  // de l'API et conservés à leur redémarrage ; en mémoire tant que la base n'est pas connectée.
  const limiteurs = Object.fromEntries(
    Object.entries(limites).map(([nom, l]) => [nom, creerLimiteurPartage({ nom, ...l, horloge, obtenirCompteur: obtenirDepot, instances })]),
  );
  app.use(['/api/profils', '/api/compte', '/api/session'], async (req, res, next) => {
    const [, profilId, ressource] = req.path.split('/');
    const cles = [['ip', req.ip ?? '']];
    if (profilValide(profilId)) {
      cles.push(['profil', profilId]);
      if (req.method === 'PUT' && (ressource === 'progression' || ressource === 'album')) cles.push([ressource, profilId]);
    }
    for (const [nom, cle] of cles) {
      const verdict = (await limiteurs[nom]?.accepter(cle)) ?? { accepte: true };
      if (!verdict.accepte) {
        res.set('Retry-After', String(verdict.attente));
        return res.status(429).json({ erreur: 'Trop de requêtes : réessayez plus tard' });
      }
    }
    next();
  });

  app.use(express.json({ limit: '10kb' }));

  app.get('/api/sante', async (_req, res) => {
    let base = false;
    try {
      base = await etatBase();
    } catch {
      base = false;
    }
    res.json({ statut: 'ok', base: base ? 'connectee' : 'indisponible' });
  });

  // --- Compte parent (story #255) : seules routes ouvertes avec la santé ---
  // Hachage factice (même coût) comparé quand l'e-mail est inconnu : même durée de réponse qu'un mauvais mot de passe.
  let hachageFactice;
  const factice = () => (hachageFactice ??= bcrypt.hash(randomBytes(16).toString('hex'), coutHachage));
  const depotDisponible = (res) => {
    const depot = obtenirDepot();
    if (!depot) res.status(503).json({ erreur: 'Base de données indisponible' });
    return depot;
  };

  // Création : réponse identique que l'e-mail soit nouveau ou déjà utilisé (aucune confirmation de son existence).
  app.post('/api/compte', async (req, res, next) => {
    const { email, motDePasse } = req.body ?? {};
    if (!emailValide(email)) return res.status(400).json({ erreur: 'Adresse e-mail invalide' });
    const verdict = verdictMotDePasse(motDePasse);
    if (verdict === 'court') return res.status(400).json({ erreur: 'Mot de passe trop court : au moins 8 caractères' });
    if (verdict === 'long') return res.status(400).json({ erreur: 'Mot de passe trop long : au plus 72 octets' });
    const depot = depotDisponible(res);
    if (!depot) return;
    try {
      // haché dans tous les cas (même durée de réponse) ; seul le hachage est enregistré, jamais le mot de passe
      const hash = await bcrypt.hash(motDePasse, coutHachage);
      await depot.creerCompte(normaliserEmail(email), hash);
      res.status(200).json({ message: MESSAGE_COMPTE });
    } catch (err) {
      next(err);
    }
  });

  // Connexion : cookie de session httpOnly, SameSite=Strict, 30 jours, Secure en HTTPS. Après ECHECS_MAX échecs en
  // 15 minutes pour un même couple e-mail + adresse IP, toute tentative reçoit 429 (compteur dans MongoDB).
  app.post('/api/session', async (req, res, next) => {
    const { email, motDePasse } = req.body ?? {};
    if (typeof email !== 'string' || typeof motDePasse !== 'string') {
      return res.status(400).json({ erreur: 'E-mail et mot de passe requis' });
    }
    const depot = depotDisponible(res);
    if (!depot) return;
    try {
      const adresse = normaliserEmail(email);
      const cle = cleTentatives(adresse, req.ip ?? '');
      const maintenant = horloge();
      const tentatives = await depot.lireTentatives(cle);
      if (tentatives && tentatives.expire > maintenant && tentatives.echecs >= ECHECS_MAX) {
        res.set('Retry-After', String(Math.max(1, Math.ceil((tentatives.expire - maintenant) / 1000))));
        return res.status(429).json({ erreur: MESSAGE_TROP_DE_TENTATIVES });
      }
      const compte = emailValide(adresse) ? await depot.lireCompte(adresse) : null;
      const juste = await bcrypt.compare(motDePasse, compte?.hash ?? (await factice()));
      if (!compte || !juste) {
        await depot.noterEchec(cle, new Date(maintenant), new Date(maintenant + FENETRE_TENTATIVES_MS));
        return res.status(401).json({ erreur: MESSAGE_IDENTIFIANTS });
      }
      await depot.effacerTentatives(cle);
      const session = nouvelleSession(secretSession);
      await depot.creerSession(empreinte(session.id), compte.id, compte.email, new Date(maintenant + DUREE_SESSION_MS));
      res.set('Set-Cookie', enteteCookie(session.valeur, { secure: req.secure }));
      res.json({ email: compte.email });
    } catch (err) {
      next(err);
    }
  });

  // Toutes les autres routes de l'API exigent une session valide (cookie signé, session présente et non expirée).
  app.use('/api', async (req, res, next) => {
    const id = idSession(secretSession, lireCookie(req.get('cookie'), NOM_COOKIE));
    if (!id) return res.status(401).json({ erreur: MESSAGE_SESSION });
    const depot = depotDisponible(res);
    if (!depot) return;
    try {
      const cle = empreinte(id);
      const session = await depot.lireSession(cle);
      if (!session) return res.status(401).json({ erreur: MESSAGE_SESSION });
      if (!(session.expire > horloge())) {
        await depot.supprimerSession(cle);
        return res.status(401).json({ erreur: MESSAGE_SESSION });
      }
      req.session = { cle, compteId: session.compteId, email: session.email };
      next();
    } catch (err) {
      next(err);
    }
  });

  app.get('/api/session', (req, res) => res.json({ email: req.session.email }));

  // Déconnexion : session supprimée côté serveur (l'ancien cookie reçoit ensuite 401) et cookie effacé.
  app.delete('/api/session', async (req, res, next) => {
    const depot = depotDisponible(res);
    if (!depot) return;
    try {
      await depot.supprimerSession(req.session.cle);
      res.set('Set-Cookie', enteteCookie('', { secure: req.secure, maxAgeS: 0 }));
      res.status(204).end();
    } catch (err) {
      next(err);
    }
  });

  // --- Profils d'enfants du compte (story #256) : surnom + avatar seulement, PROFILS_MAX par compte ---
  // Un profil n'est visible et modifiable que par son compte : profil d'un autre compte → 403, inexistant → 404.
  const MESSAGE_SURNOM = 'Surnom invalide : de 1 à 20 caractères';
  const MESSAGE_AVATAR = 'Avatar inconnu';

  app.get('/api/profils', async (req, res, next) => {
    const depot = depotDisponible(res);
    if (!depot) return;
    try {
      res.json({ profils: await depot.listerProfils(req.session.compteId), max: PROFILS_MAX });
    } catch (err) {
      next(err);
    }
  });

  app.post('/api/profils', async (req, res, next) => {
    const { surnom, avatarId } = req.body ?? {};
    if (!surnomValide(surnom)) return res.status(400).json({ erreur: MESSAGE_SURNOM });
    if (!avatarValide(avatarId)) return res.status(400).json({ erreur: MESSAGE_AVATAR });
    const depot = depotDisponible(res);
    if (!depot) return;
    try {
      const profil = await depot.creerProfil(req.session.compteId, normaliserSurnom(surnom), avatarId);
      if (!profil) return res.status(400).json({ erreur: `Nombre maximal de profils atteint (${PROFILS_MAX})` });
      res.status(201).json(profil);
    } catch (err) {
      next(err);
    }
  });

  // Profil du compte de la session : renvoie le dépôt, ou null après avoir répondu (400 / 404 / 403 / 503).
  async function profilDuCompte(req, res, profilId) {
    const depot = depotOu(res, profilId);
    if (!depot) return null;
    const profil = await depot.lireProfil(profilId);
    if (!profil) {
      res.status(404).json({ erreur: 'Profil introuvable' });
      return null;
    }
    if (profil.compteId !== req.session.compteId) {
      res.status(403).json({ erreur: 'Ce profil appartient à un autre compte' });
      return null;
    }
    return depot;
  }

  app.patch('/api/profils/:profilId', async (req, res, next) => {
    const { surnom, avatarId } = req.body ?? {};
    if (surnom === undefined && avatarId === undefined) {
      return res.status(400).json({ erreur: 'Rien à modifier (surnom ou avatarId attendu)' });
    }
    if (surnom !== undefined && !surnomValide(surnom)) return res.status(400).json({ erreur: MESSAGE_SURNOM });
    if (avatarId !== undefined && !avatarValide(avatarId)) return res.status(400).json({ erreur: MESSAGE_AVATAR });
    try {
      const depot = await profilDuCompte(req, res, req.params.profilId);
      if (!depot) return;
      const champs = {};
      if (surnom !== undefined) champs.surnom = normaliserSurnom(surnom);
      if (avatarId !== undefined) champs.avatarId = avatarId;
      const profil = await depot.modifierProfil(req.params.profilId, req.session.compteId, champs);
      if (!profil) return res.status(404).json({ erreur: 'Profil introuvable' });
      res.json(profil);
    } catch (err) {
      next(err);
    }
  });

  // Suppression : le profil et toutes ses données (progression, niveaux, séries, album, réglages) sont effacés.
  app.delete('/api/profils/:profilId', async (req, res, next) => {
    try {
      const depot = await profilDuCompte(req, res, req.params.profilId);
      if (!depot) return;
      await depot.supprimerProfil(req.params.profilId, req.session.compteId);
      res.status(204).end();
    } catch (err) {
      next(err);
    }
  });

  // Vérifie l'identifiant de profil et la disponibilité du dépôt.
  function depotOu(res, profilId) {
    if (!profilValide(profilId)) {
      res.status(400).json({ erreur: 'Identifiant de profil invalide' });
      return null;
    }
    const depot = obtenirDepot();
    if (!depot) {
      res.status(503).json({ erreur: 'Base de données indisponible' });
      return null;
    }
    return depot;
  }

  // Données d'un profil d'enfant (story #256) : jamais lues ni écrites par un autre compte que le sien (403).
  async function compteAccepte(req, res, depot, profilId) {
    const profil = await depot.lireProfil(profilId);
    if (profil && profil.compteId !== req.session.compteId) {
      res.status(403).json({ erreur: 'Ce profil appartient à un autre compte' });
      return false;
    }
    return true;
  }

  // Clé du profil (en-tête X-Cle-Parent, secret aléatoire du navigateur) : exigée pour la progression et les
  // réglages. Un profil encore libre n'est réservé que par la clé dont il est dérivé (identifiant =
  // profilDepuisCle(clé), partage/profil.js) : connaître l'UUID ne suffit pas pour se l'approprier. Une fois
  // réservé, toute autre clé est refusée (403). Renvoie true si la requête peut continuer.
  async function cleAcceptee(req, res, depot, profilId) {
    if (!(await compteAccepte(req, res, depot, profilId))) return false;
    const cle = req.get(ENTETE_CLE_PARENT);
    if (!cleParentValide(cle)) {
      res.status(401).json({ erreur: 'Clé du profil manquante ou invalide' });
      return false;
    }
    if (!(await depot.verifierCle(profilId, empreinteCle(cle), profilDepuisCle(cle) === profilId))) {
      res.status(403).json({ erreur: 'Clé refusée pour ce profil' });
      return false;
    }
    return true;
  }

  app.get('/api/profils/:profilId/progression', async (req, res, next) => {
    const { profilId } = req.params;
    const depot = depotOu(res, profilId);
    if (!depot) return;
    try {
      if (!(await cleAcceptee(req, res, depot, profilId))) return;
      res.json({ profilId, ...(await depot.lire(profilId)) });
    } catch (err) {
      next(err);
    }
  });

  app.put('/api/profils/:profilId/progression/:operation', async (req, res, next) => {
    const { profilId, operation } = req.params;
    if (!notionValide(operation)) return res.status(400).json({ erreur: 'Opération inconnue' });
    const niveau = req.body?.niveau;
    if (!niveauValide(niveau)) return res.status(400).json({ erreur: 'Niveau invalide (entier de 1 à 3)' });
    const serie = req.body?.serie;
    if (serie !== undefined && !serieValide(serie)) {
      return res
        .status(400)
        .json({ erreur: 'Série invalide ({ niveau: 1 à 3, bonnes: 0 à 5, id?: UUID, numero?: entier ≥ 1, le?: date ISO, cumul? })' });
    }
    const depot = depotOu(res, profilId);
    if (!depot) return;
    try {
      if (!(await cleAcceptee(req, res, depot, profilId))) return;
      res.json({ profilId, operation, niveau: await depot.enregistrer(profilId, operation, niveau, serie) });
    } catch (err) {
      next(err);
    }
  });

  // Réglages du mode parent : opérations proposées à l'enfant et sons autorisés.
  app.get('/api/profils/:profilId/reglages', async (req, res, next) => {
    const { profilId } = req.params;
    const depot = depotOu(res, profilId);
    if (!depot) return;
    try {
      if (!(await cleAcceptee(req, res, depot, profilId))) return;
      res.json({ profilId, ...(await depot.lireReglages(profilId)) });
    } catch (err) {
      next(err);
    }
  });

  app.put('/api/profils/:profilId/reglages', async (req, res, next) => {
    const { profilId } = req.params;
    const actives = req.body?.operationsActives;
    if (!operationsActivesValides(actives)) {
      return res.status(400).json({ erreur: 'Opérations actives invalides (au moins une opération connue, sans doublon)' });
    }
    const sons = req.body?.sons;
    if (!sonsValide(sons)) return res.status(400).json({ erreur: 'Réglage des sons invalide (vrai ou faux)' });
    const depot = depotOu(res, profilId);
    if (!depot) return;
    try {
      if (!(await cleAcceptee(req, res, depot, profilId))) return;
      const reglages = await depot.enregistrerReglages(profilId, actives, empreinteCle(req.get(ENTETE_CLE_PARENT)), sons);
      if (!reglages) return res.status(403).json({ erreur: 'Clé parent refusée pour ce profil' });
      res.json({ profilId, ...reglages });
    } catch (err) {
      next(err);
    }
  });

  // Album d'autocollants (espace enfant) : lecture, et ajout d'un autocollant gagné en fin de série.
  app.get('/api/profils/:profilId/album', async (req, res, next) => {
    const { profilId } = req.params;
    const depot = depotOu(res, profilId);
    if (!depot) return;
    try {
      if (!(await compteAccepte(req, res, depot, profilId))) return;
      res.json({ profilId, ...(await depot.lireAlbum(profilId)) });
    } catch (err) {
      next(err);
    }
  });

  app.put('/api/profils/:profilId/album/:autocollant', async (req, res, next) => {
    const { profilId, autocollant } = req.params;
    if (!autocollantValide(autocollant)) return res.status(400).json({ erreur: 'Autocollant inconnu' });
    const id = req.body?.id;
    if (!attributionValide(id)) return res.status(400).json({ erreur: "Identifiant d'attribution invalide (UUID)" });
    const depot = depotOu(res, profilId);
    if (!depot) return;
    try {
      if (!(await compteAccepte(req, res, depot, profilId))) return;
      res.json({ profilId, ...(await depot.ajouterAutocollant(profilId, autocollant, id)) });
    } catch (err) {
      next(err);
    }
  });

  app.use('/api', (_req, res) => res.status(404).json({ erreur: 'Ressource introuvable' }));

  // Erreurs : JSON invalide (400) ou erreur interne (500), sans détail technique.
  app.use((err, _req, res, _next) => {
    if (err.type === 'entity.parse.failed') return res.status(400).json({ erreur: 'Corps JSON invalide' });
    console.error(err);
    res.status(500).json({ erreur: 'Erreur interne' });
  });

  return app;
}
