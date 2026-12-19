import bcrypt from 'bcryptjs';
import express from 'express';
import { randomBytes } from 'node:crypto';
import { emailValide, normaliserEmail, verdictMotDePasse } from '../../partage/compte.js';
import {
  COUT_BCRYPT, DELAI_ENTRE_DEMANDES_MS, DUREE_LIEN_MS, DUREE_SESSION_MS, ECHECS_MAX, FENETRE_TENTATIVES_MS, MESSAGE_COMPTE,
  MESSAGE_IDENTIFIANTS, MESSAGE_LIEN_INVALIDE, MESSAGE_MOT_DE_PASSE_CHANGE, MESSAGE_REINITIALISATION, MESSAGE_SESSION,
  MESSAGE_TROP_DE_TENTATIVES, NOM_COOKIE, cleTentatives, empreinte, enteteCookie, idSession, jetonValide, lireCookie,
  nouveauJeton, nouvelleSession,
} from './compte.js';
import { SUJET_REINITIALISATION, URL_APPLICATION_DEFAUT, lienReinitialisation, texteReinitialisation } from './courrier.js';
import { PROFILS_MAX, avatarValide, normaliserSurnom, surnomValide } from '../../partage/enfants.js';
import { attributionValide, autocollantValide } from './album.js';
import { LIMITES, creerLimiteurPartage } from './limiteur.js';
import { niveauValide, notionValide, profilValide, serieValide } from './progression.js';
import { operationsActivesValides, sonsValide } from './reglages.js';

// Crée l'application Express.
// - `etatBase` renvoie true si MongoDB est joignable.
// - `obtenirDepot` renvoie le dépôt de progression (ou null si la base n'est pas encore connectée).
// - `limites` / `horloge` : limites de requêtes (défaut LIMITES de limiteur.js), injectables pour les tests.
// - `instances` : nombre d'instances de l'API (INSTANCES_API) ; divise la limite du comptage de secours (sans base).
// - `secretSession` : secret de signature des cookies de session (SESSION_SECRET, exigé par index.js ; aléatoire par
//   défaut pour les tests) ; `coutHachage` : coût bcrypt (COUT_BCRYPT = 12 ; abaissé seulement dans les tests).
// - `courrier` : envoi des e-mails (courrier.js, `creerCourrier(process.env)` dans index.js ; par défaut aucun envoi) ;
//   `urlApplication` : adresse publique de l'interface, base des liens envoyés (URL_APPLICATION).
// Réponses du rattachement des anciens progrès (story #298) autres que 200, par état de rattacherAncienProfil.
export const REPONSES_RATTACHEMENT = Object.freeze({
  invalide: [400, 'Ancien profil ou clé illisible'],
  'preuve-refusee': [403, 'Cette clé ne correspond pas à cet ancien profil'],
  'aucune-donnee': [404, 'Aucun ancien progrès à rattacher'],
  'profil-actuel': [409, 'Ce profil est déjà un profil d’enfant'],
});

const SANS_COURRIER = Object.freeze({ mode: 'aucun', envoyer: async () => {} });

export function creerApp({
  etatBase = async () => false,
  obtenirDepot = () => null,
  limites = LIMITES,
  horloge = Date.now,
  instances = 1,
  secretSession = randomBytes(32).toString('hex'),
  coutHachage = COUT_BCRYPT,
  courrier = SANS_COURRIER,
  urlApplication = URL_APPLICATION_DEFAUT,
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
      res.json({ email: compte.email, compteId: String(compte.id) });
    } catch (err) {
      next(err);
    }
  });

  // --- Mot de passe oublié (story #282) : lien à usage unique envoyé par e-mail, valable 30 minutes ---
  // Demande : réponse identique que l'adresse ait un compte ou non ; l'e-mail part sans être attendu (même durée de
  // réponse). Au plus un e-mail par minute et par compte ; une nouvelle demande annule le lien précédent.
  app.post('/api/compte/reinitialisation', async (req, res, next) => {
    const { email } = req.body ?? {};
    if (!emailValide(email)) return res.status(400).json({ erreur: 'Adresse e-mail invalide' });
    const depot = depotDisponible(res);
    if (!depot) return;
    try {
      const adresse = normaliserEmail(email);
      const compte = await depot.lireCompte(adresse);
      const maintenant = horloge();
      const derniere = compte ? await depot.derniereReinitialisation(compte.id) : null;
      if (compte && !(derniere && maintenant - new Date(derniere).getTime() < DELAI_ENTRE_DEMANDES_MS)) {
        const jeton = nouveauJeton();
        await depot.creerReinitialisation(empreinte(jeton), compte.id, compte.email, new Date(maintenant), new Date(maintenant + DUREE_LIEN_MS));
        const texte = texteReinitialisation(lienReinitialisation(urlApplication, jeton));
        Promise.resolve()
          .then(() => courrier.envoyer({ a: compte.email, sujet: SUJET_REINITIALISATION, texte }))
          .catch((err) => console.error('Envoi de l’e-mail de réinitialisation impossible :', err?.message ?? err));
      }
      res.status(200).json({ message: MESSAGE_REINITIALISATION });
    } catch (err) {
      next(err);
    }
  });

  // Nouveau mot de passe : lien valable et jamais utilisé (consommé même si expiré), mêmes règles qu'à la création.
  // Toutes les sessions du compte sont fermées (chaque appareil se reconnecte avec le nouveau mot de passe).
  app.post('/api/compte/mot-de-passe', async (req, res, next) => {
    const { jeton, motDePasse } = req.body ?? {};
    const verdict = verdictMotDePasse(motDePasse);
    if (verdict === 'court') return res.status(400).json({ erreur: 'Mot de passe trop court : au moins 8 caractères' });
    if (verdict === 'long') return res.status(400).json({ erreur: 'Mot de passe trop long : au plus 72 octets' });
    if (!jetonValide(jeton)) return res.status(400).json({ erreur: MESSAGE_LIEN_INVALIDE });
    const depot = depotDisponible(res);
    if (!depot) return;
    try {
      const lien = await depot.consommerReinitialisation(empreinte(jeton));
      if (!lien || !(new Date(lien.expire).getTime() > horloge())) return res.status(400).json({ erreur: MESSAGE_LIEN_INVALIDE });
      await depot.changerMotDePasse(lien.email, await bcrypt.hash(motDePasse, coutHachage));
      await depot.supprimerSessionsDuCompte(lien.compteId);
      res.status(200).json({ message: MESSAGE_MOT_DE_PASSE_CHANGE });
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

  // `compteId` : identifiant opaque du compte, gardé par le navigateur avec chaque série en attente (story #259) pour
  // ne jamais l'envoyer sous un autre compte connecté sur le même appareil.
  app.get('/api/session', (req, res) => res.json({ email: req.session.email, compteId: String(req.session.compteId) }));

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
  const MESSAGE_PROFIL_REFUSE = 'Ce profil n’appartient pas à votre compte';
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
      // 409 (pas 400) : la demande est valide, c'est l'état du compte qui la refuse ; l'écran affiche la limite (story #266).
      if (!profil) return res.status(409).json({ erreur: `Nombre maximal de profils atteint (${PROFILS_MAX})`, code: 'limite-profils' });
      await migrerSansBloquer(depot);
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

  // Migration des données d'avant les profils d'enfants (migration.js, story #258) : tentée après chaque création de
  // profil tant qu'elle n'est pas faite (le premier profil du premier compte la déclenche) ; sans effet ensuite.
  // Un échec n'empêche pas la création du profil (relancée à la création suivante, au démarrage ou par migrer.js).
  async function migrerSansBloquer(depot) {
    try {
      await depot.migrerDonneesSansProfil?.();
    } catch (err) {
      console.error('Migration des données sans profil impossible pour l’instant :', err?.message ?? err);
    }
  }

  // Contrôle d'appartenance (story #258), appliqué à TOUTES les routes de données d'un profil (progression, réglages,
  // album) : le profil doit être un profil d'enfant du compte connecté. Profil d'un autre compte, ou inconnu → 403
  // (aucune donnée lue ni écrite). Identifiant illisible → 400 ; base indisponible → 503.
  // Le dépôt vérifié est passé à la route dans `req.depot`.
  async function profilDuCompteConnecte(req, res, next) {
    const { profilId } = req.params;
    const depot = depotOu(res, profilId);
    if (!depot) return;
    try {
      const profil = await depot.lireProfil(profilId);
      if (!profil || profil.compteId !== req.session.compteId) {
        return res.status(403).json({ erreur: MESSAGE_PROFIL_REFUSE });
      }
      req.depot = depot;
      next();
    } catch (err) {
      next(err);
    }
  }

  app.get('/api/profils/:profilId/progression', profilDuCompteConnecte, async (req, res, next) => {
    const { profilId } = req.params;
    try {
      res.json({ profilId, ...(await req.depot.lire(profilId)) });
    } catch (err) {
      next(err);
    }
  });

  app.put('/api/profils/:profilId/progression/:operation', profilDuCompteConnecte, async (req, res, next) => {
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
    try {
      res.json({ profilId, operation, niveau: await req.depot.enregistrer(profilId, operation, niveau, serie) });
    } catch (err) {
      next(err);
    }
  });

  // Réglages du mode parent : opérations proposées à l'enfant et sons autorisés.
  app.get('/api/profils/:profilId/reglages', profilDuCompteConnecte, async (req, res, next) => {
    const { profilId } = req.params;
    try {
      res.json({ profilId, ...(await req.depot.lireReglages(profilId)) });
    } catch (err) {
      next(err);
    }
  });

  app.put('/api/profils/:profilId/reglages', profilDuCompteConnecte, async (req, res, next) => {
    const { profilId } = req.params;
    const actives = req.body?.operationsActives;
    if (!operationsActivesValides(actives)) {
      return res.status(400).json({ erreur: 'Opérations actives invalides (au moins une opération connue, sans doublon)' });
    }
    const sons = req.body?.sons;
    if (!sonsValide(sons)) return res.status(400).json({ erreur: 'Réglage des sons invalide (vrai ou faux)' });
    try {
      res.json({ profilId, ...(await req.depot.enregistrerReglages(profilId, actives, sons)) });
    } catch (err) {
      next(err);
    }
  });

  // Album d'autocollants (espace enfant) : lecture, et ajout d'un autocollant gagné en fin de série.
  app.get('/api/profils/:profilId/album', profilDuCompteConnecte, async (req, res, next) => {
    const { profilId } = req.params;
    try {
      res.json({ profilId, ...(await req.depot.lireAlbum(profilId)) });
    } catch (err) {
      next(err);
    }
  });

  app.put('/api/profils/:profilId/album/:autocollant', profilDuCompteConnecte, async (req, res, next) => {
    const { profilId, autocollant } = req.params;
    if (!autocollantValide(autocollant)) return res.status(400).json({ erreur: 'Autocollant inconnu' });
    const id = req.body?.id;
    if (!attributionValide(id)) return res.status(400).json({ erreur: "Identifiant d'attribution invalide (UUID)" });
    try {
      res.json({ profilId, ...(await req.depot.ajouterAutocollant(profilId, autocollant, id)) });
    } catch (err) {
      next(err);
    }
  });

  // Anciens progrès d'un appareil (story #298, rattachement.js) : l'ancien profil anonyme dont l'appareil garde la
  // clé est fusionné dans ce profil d'enfant du compte. 400 demande illisible ; 403 clé qui ne prouve pas l'ancien
  // profil ; 404 rien à rattacher ; 409 identifiant d'un profil d'enfant actuel ; 200 `{ profilId, bilan }`.
  app.post('/api/profils/:profilId/rattachement', profilDuCompteConnecte, async (req, res, next) => {
    const { profilId } = req.params;
    const { ancienProfil, cle } = req.body ?? {};
    try {
      const r = await req.depot.rattacherAncienProfil({ cible: profilId, ancien: ancienProfil, cle });
      if (r.etat === 'fait') return res.json({ profilId, bilan: r.bilan });
      const [statut, erreur] = REPONSES_RATTACHEMENT[r.etat];
      res.status(statut).json({ erreur, code: r.etat });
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
